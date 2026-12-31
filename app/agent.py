"""The root part of the dashboard. It answers only to root and to the web server, on a local socket.

It never runs a command from a request. A request names a tool and an action of catalog.py, and the agent runs the script for it.
"""
import json, os, pwd, re, signal, socket, socketserver, struct, subprocess, sys, threading, time
import catalog, firewall, telemetry, updates
from common import AGENT_SOCKET, BOX, MAX_REQUEST, VERSION, WEB_USER, load_config, save_config, write_atomic

STATE = "/var/lib/pi-dashboard"
BUSY = "/run/pi-dashboard/busy"
HERE = os.path.dirname(os.path.abspath(__file__))
JOB_TIMEOUT = 60 * 60
CONFIG_LOCK = threading.Lock()


def load(path, default):
    try:
        with open(path) as f: return json.load(f)
    except (OSError, ValueError): return default


class Meta:
    """The settings of each tool that are not secret, and the result of its last installation."""
    def path(self, tool): return "%s/tools/%s.json" % (STATE, tool)
    def get(self, tool): return load(self.path(tool), {"values": {}})
    def put(self, tool, data): write_atomic(self.path(tool), json.dumps(data))
META = Meta()


def port_used(port):
    with socket.socket() as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try: s.bind(("0.0.0.0", port)); return False
        except OSError: return True


class Storage:
    """The write speed of the storage. On a slow memory card, a large download can stop the other tools for some time."""
    SLOW = 5.0; speed = None; at = 0
    def measure(self):
        """Write 8 MB at most, for 6 seconds at most. Returns megabytes for each second."""
        if self.speed and time.monotonic() - self.at < 6 * 3600: return self.speed
        path = STATE + "/speed-test"; block = os.urandom(256 * 1024); done = 0
        try:
            with open(path, "wb", buffering=0) as f:
                begin = time.monotonic()
                while done < 32 and time.monotonic() - begin < 6: f.write(block); os.fdatasync(f.fileno()); done += 1
                self.speed = round(done * len(block) / 1e6 / max(0.001, time.monotonic() - begin), 1); self.at = time.monotonic()
        finally:
            try: os.unlink(path)
            except OSError: pass
        return self.speed
STORAGE = Storage()


class NeedsConfirmation(ValueError): pass


def actions(tool, data, meta):
    """The actions that are possible now."""
    if meta.get("incomplete") or not data: return ["install"]
    if tool == "twingate": return ["configure", "update"]
    if tool == "adguard":
        ours = "pid" not in data or os.path.realpath("/proc/%s/exe" % data["pid"]).startswith("/opt/AdGuardHome/")
        return ["configure", "update"] if ours else ["configure"]
    return ["configure", "update"] if (data.get("labels") or {}).get("pi-dashboard") else []


class Job:
    """One installation at a time."""
    def __init__(self):
        self.lock = threading.Lock(); self.proc = None
        self.last = load(STATE + "/job.json", None)
        if self.last and self.last["state"] == "running": self.finish("failed", "The %s or the dashboard stopped during this task. Try again." % BOX)
        self.clear_busy()

    def clear_busy(self):
        try: os.unlink(BUSY)
        except FileNotFoundError: pass

    def save(self): write_atomic(STATE + "/job.json", json.dumps(self.last))

    def finish(self, state, error=None):
        self.last.update(state=state, error=error, ended=int(time.time())); self.save()

    def running(self): return bool(self.last and self.last["state"] == "running")

    def start(self, tool, action, values, confirmed=False, auto=False):
        if tool not in catalog.TOOLS or action not in catalog.ACTIONS: raise ValueError("Unknown tool or action.")
        spec = catalog.TOOLS[tool]
        with self.lock:
            if self.running(): raise ValueError("Another task is running. Wait until it is complete.")
            if UPDATES.running(): raise ValueError("The dashboard installs an update now. Try again in some minutes.")
            meta = META.get(tool); saved = meta["values"]
            try: data = telemetry.READERS[tool]()
            except telemetry.Busy: raise ValueError("The %s is busy now. Try again in one minute." % BOX)
            if action not in actions(tool, data, meta): raise ValueError("This action is not possible now. Load the page again.")
            clean = catalog.validate(tool, action, values, saved)
            if action == "update": clean = dict(saved)
            if action == "install" and not meta.get("incomplete"):
                for p in spec.get("needs", []):
                    if p == 53 and "127.0.0.53" in telemetry.read("/etc/resolv.conf"): continue      # The script moves this service.
                    if port_used(p): raise ValueError("Another program uses port %d. Stop that program first." % p)
            if spec.get("docker") and action != "configure" and not confirmed and STORAGE.measure() < STORAGE.SLOW:
                raise NeedsConfirmation("The storage of the %s is slow: it writes %.1f MB each second. This download is several hundred MB. "
                                        "It can take a long time, and the other tools can stop for some minutes. A faster memory card or disk prevents this." % (BOX, STORAGE.speed))
            for f in spec["fields"]:      # An old installation can have no saved value.
                if f["type"] == "select" and f["id"] not in clean: clean[f["id"]] = f["default"]
                if f["type"] == "text" and f.get("default") == "@subnets" and f["id"] not in clean: clean[f["id"]] = default_subnets()
            secret = catalog.secrets_of(tool, clean)
            meta["values"] = {k: v for k, v in clean.items() if k not in secret}
            if action == "install": meta["incomplete"] = True
            META.put(tool, meta)
            self.last = {"tool": tool, "action": action, "state": "running", "steps": [], "log": [], "error": None, "started": int(time.time()), "step_at": int(time.time()), "ended": None, "auto": auto}
            write_atomic(BUSY, tool); self.save()
            threading.Thread(target=self.run, args=(tool, action, clean, list(secret.values())), daemon=True).start()

    def run(self, tool, action, values, secret):
        env = {"PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", "HOME": "/root", "GATEWAY": telemetry.gateway()}
        env.update({"V_" + k.upper(): v for k, v in values.items()})
        job, error, code = self.last, None, 1
        if job["auto"]: env["AUTO"] = "1"      # The script stops early if there is no new version.
        try:
            self.proc = subprocess.Popen(["ionice", "-c3", "nice", "-n10", "/bin/bash", "%s/tools/%s.sh" % (HERE, tool), action], env=env, stdin=subprocess.DEVNULL,
                                         stdout=subprocess.PIPE, stderr=subprocess.STDOUT, start_new_session=True, text=True, errors="replace")
            timer = threading.Timer(JOB_TIMEOUT, lambda: os.killpg(self.proc.pid, signal.SIGKILL)); timer.start()
            for line in self.proc.stdout:
                line = re.sub(r"\x1b\[[0-9;?]*[A-Za-z]|[\x00-\x08\x0b-\x1f]", "", line).rstrip()[:500]
                for s in secret: line = line.replace(s, "[hidden]")
                if line.startswith("@@step "): job["steps"].append(line[7:]); job["step_at"] = int(time.time()); line = "== " + line[7:]
                elif line == "@@same": job["same"] = True; continue
                elif line.startswith("@@error "): error = line[8:]; continue
                if line: job["log"] = job["log"][-299:] + [line]
            code = self.proc.wait(); timer.cancel()
        except Exception as e: error = "The task did not start: %s" % type(e).__name__
        if code == 0:
            meta = META.get(tool); meta.pop("incomplete", None); META.put(tool, meta)
            if tool == "adguard": telemetry.PROBE.run_dns()
        with self.lock:
            self.proc = None
            self.finish("done" if code == 0 else "failed", None if code == 0 else error or "The task stopped with an error. The log shows the details.")
            self.clear_busy()

    def view(self, full=False):
        if not self.last: return None
        return self.last if full else {**self.last, "log": self.last["log"][-1:]}


class History:
    """One result for each tool and minute, for 24 hours."""
    path = STATE + "/history.json"
    def __init__(self): self.items = [x for x in load(self.path, []) if x[0] > time.time() - 86400 and isinstance(x[1], dict)]
    def add(self, result):
        self.items.append([int(time.time()), result])
        while self.items and self.items[0][0] < time.time() - 86400: self.items.pop(0)
    def save(self): write_atomic(self.path, json.dumps(self.items, separators=(",", ":")))
    def view(self, tool):
        """48 half-hour periods: true, false if there was a problem, or null if there is no data."""
        out = [None] * 48; now = time.time()
        for t, r in self.items:
            if tool in r:
                i = 47 - int((now - t) // 1800)
                if 0 <= i < 48: out[i] = r[tool] if out[i] is None else out[i] and r[tool]
        return out


JOB = HISTORY = UPDATES = None
SNAP = {"at": 0, "data": None}
SNAP_LOCK = threading.Lock()
GOOD = {}      # The last good data of each tool, with its time.
KEEP = 900     # Use this data for a maximum of 15 minutes.


def default_subnets(): return ",".join(n for n in firewall.connected() if ":" not in n and int(n.split("/")[1]) >= 16)[:200]


def read_tool(tid):
    """The data of a tool. If the Pi is too slow to give it, use the last good data and say how old it is."""
    try: d = telemetry.READERS[tid]()
    except Exception as e:
        if not isinstance(e, telemetry.Busy): print("telemetry", tid, type(e).__name__, e, file=sys.stderr)
        at, d = GOOD.get(tid, (0, None))
        if time.monotonic() - at < KEEP and at: return {**d, "age": int(time.monotonic() - at)} if d else d
        return {"running": False, "state": ["warn", "Data not available" if at else "Reading the data"]}
    GOOD[tid] = (time.monotonic(), d)
    return d


def snapshot():
    """The live data. Many open pages use the same answer for 4 seconds."""
    with SNAP_LOCK:
        if SNAP["data"] and time.monotonic() - SNAP["at"] < 4: return SNAP["data"]
        tools = {}
        for tid in catalog.TOOLS:
            d = read_tool(tid)
            meta = META.get(tid); out = catalog.public(tid)
            out.update(installed=bool(d) and not meta.get("incomplete"), actions=actions(tid, d, meta), values=meta["values"])
            for f in out["fields"]:
                if f.get("default") == "@subnets": f["default"] = default_subnets()
            if out["installed"]:
                out.update({k: v for k, v in d.items() if k not in ("labels", "mounts", "pid", "id", "image")})
                out["state"] = d.get("state") or ["bad", "Stopped"]
                out["history"] = HISTORY.view(tid)
            tools[tid] = out
        cfg = load_config()
        SNAP["data"] = {"now": int(time.time()), "version": VERSION, "tools": tools, "system": telemetry.system(),
                        "network": {"allowed": cfg["allowed"], "active": firewall.allowed(cfg)}}
        SNAP["at"] = time.monotonic()
        return SNAP["data"]


def handle(q):
    op = q.get("op")
    if op == "status": return {**snapshot(), "job": JOB.view(), "updates": UPDATES.view()}
    if op == "check": UPDATES.check(); return {"updates": UPDATES.view()}
    if op == "update": UPDATES.install(); return {"updates": UPDATES.view()}
    if op == "automatic": UPDATES.settings(q.get("dashboard"), q.get("tools")); return {"updates": UPDATES.view()}
    if op == "job": return {"job": JOB.view(True)}
    if op == "start":
        JOB.start(q.get("tool"), q.get("action"), q.get("values") or {}, q.get("confirmed") is True); SNAP["at"] = 0
        return {"job": JOB.view()}
    if op == "network":
        value = firewall.parse(q.get("allowed"))
        if q.get("client") and not firewall.permits(value, q["client"]):
            raise ValueError("Your device (%s) is not in these networks, so you would lose the connection. Add its network." % str(q["client"])[:60])
        with CONFIG_LOCK:
            cfg = load_config(); cfg["allowed"] = value
            firewall.apply(cfg); save_config(cfg)
        SNAP["at"] = 0
        return {"allowed": value}
    raise ValueError("Unknown request.")


class Handler(socketserver.StreamRequestHandler):
    timeout = 20
    def handle(self):
        uid = struct.unpack("3i", self.request.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))[1]
        if uid not in (0, self.server.web_uid): return
        try:
            line = self.rfile.readline(MAX_REQUEST + 1)
            if len(line) > MAX_REQUEST: raise ValueError("The request is too long.")
            q = json.loads(line)
            if not isinstance(q, dict): raise ValueError("The request is not valid.")
            out = handle(q)
        except NeedsConfirmation as e: out = {"error": str(e), "confirm": True}
        except catalog.FieldErrors as e: out = {"error": str(e), "fields": e.errors}
        except (ValueError, TypeError) as e: out = {"error": str(e)[:300]}
        except Exception as e:
            print("request", type(e).__name__, e, file=sys.stderr); out = {"error": "The %s could not complete the request." % BOX}
        try: self.wfile.write(json.dumps(out).encode() + b"\n")
        except OSError: pass


class Server(socketserver.ThreadingMixIn, socketserver.UnixStreamServer):
    daemon_threads = True; request_queue_size = 32


def background():
    tick, nets = 0, None
    while True:
        try:
            cfg = load_config(); now = firewall.allowed(cfg)
            if now != nets:      # In automatic mode, the rules follow the Pi to a new network.
                firewall.apply(cfg); nets = now
            telemetry.CPU.update()
            p = telemetry.PROBE
            if (tick % 6 == 0 or not (p.dns_ok and p.blocks)) and telemetry.service("adguardhome")["running"]: p.run_dns()
            if tick % 6 == 0:
                p.run()
                if not JOB.running():
                    HISTORY.add({k: t["state"][0] != "bad" for k, t in snapshot()["tools"].items() if t["installed"]})
            if tick % 180 == 179: HISTORY.save()
        except Exception as e: print("background", type(e).__name__, e, file=sys.stderr)
        tick += 1; time.sleep(10)


def main():
    global JOB, HISTORY, UPDATES
    os.makedirs(STATE + "/tools", mode=0o700, exist_ok=True); os.makedirs(telemetry.DATA, mode=0o700, exist_ok=True)
    os.makedirs(os.path.dirname(BUSY), exist_ok=True)
    JOB, HISTORY = Job(), History()
    UPDATES = updates.Updates(JOB, CONFIG_LOCK)
    try: os.unlink(AGENT_SOCKET)
    except FileNotFoundError: pass
    web = pwd.getpwnam(WEB_USER)
    old = os.umask(0o177); server = Server(AGENT_SOCKET, Handler); os.umask(old)
    os.chown(AGENT_SOCKET, 0, web.pw_gid); os.chmod(AGENT_SOCKET, 0o660); server.web_uid = web.pw_uid
    def stop(*_): HISTORY.save(); os._exit(0)
    signal.signal(signal.SIGTERM, stop); signal.signal(signal.SIGINT, stop)
    telemetry.CPU.update()
    threading.Thread(target=background, daemon=True).start()
    threading.Thread(target=UPDATES.loop, daemon=True).start()
    server.serve_forever()


if __name__ == "__main__": main()
