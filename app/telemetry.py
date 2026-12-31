"""Reads the state and the live data of the tools and of the Pi. It changes nothing."""
import http.client, json, os, re, socket, sqlite3, subprocess, threading, time
from collections import Counter, deque
from datetime import datetime, timezone
from common import BOX, MODEL
from dnsprobe import dns

TICK = os.sysconf("SC_CLK_TCK")
CG = "/sys/fs/cgroup"
DATA = "/var/lib/pi-dashboard/data"


class Busy(Exception):
    """The Pi did not give the data in time, for example because of a slow memory card. This says nothing about the tool."""


def read(path, default=""):
    try:
        with open(path) as f: return f.read()
    except (OSError, UnicodeDecodeError): return default


def number(s):
    try: return int(s)
    except ValueError: return None


def uptime(): return float(read("/proc/uptime", "0").split()[0])


def memory(cgroup):
    """Memory in use, without the file cache that the system can take back."""
    total = number(read(cgroup + "/memory.current"))
    if total is None: return None
    m = re.search(r"^inactive_file (\d+)", read(cgroup + "/memory.stat"), re.M)
    return max(0, total - int(m[1])) if m else total


def service(name):
    """State of a systemd service, from its cgroup. This is faster than systemctl."""
    path = "%s/system.slice/%s.service" % (CG, name)
    pids = read(path + "/cgroup.procs").split()
    if not pids: return {"running": False}
    out = {"running": True, "pid": pids[0], "mem": memory(path)}
    try: out["up"] = int(uptime() - int(read("/proc/%s/stat" % pids[0]).rsplit(")", 1)[1].split()[19]) / TICK)
    except (IndexError, ValueError): pass
    return out


class DockerConnection(http.client.HTTPConnection):
    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.settimeout(3); self.sock.connect("/run/docker.sock")


DOCKER_LATE = 0      # After a request without an answer, do not ask again before this time.


def docker(path):
    """The answer of Docker, or None if Docker does not have this object."""
    global DOCKER_LATE
    if time.monotonic() < DOCKER_LATE: raise Busy("Docker did not answer a moment ago")
    c = DockerConnection("localhost")
    try:
        c.request("GET", path); r = c.getresponse(); body = r.read()
        if r.status not in (200, 404): raise Busy("Docker gave the status %d" % r.status)
        return json.loads(body) if r.status == 200 else None
    except (FileNotFoundError, ConnectionRefusedError): return None      # Docker is stopped.
    except (OSError, ValueError, http.client.HTTPException) as e:
        DOCKER_LATE = time.monotonic() + 3
        raise Busy("Docker: %s" % type(e).__name__)
    finally: c.close()


def container(name):
    """State of a Docker container, or None if there is no container with this name."""
    if not os.path.exists("/run/docker.sock"): return None
    d = docker("/containers/%s/json" % name)
    if not d: return None
    s, cid = d["State"], d["Id"]
    out = {"running": bool(s["Running"]) and not s.get("Restarting"), "labels": d["Config"].get("Labels") or {}, "image": d["Image"],
           "mounts": {m["Destination"]: m["Source"] for m in d.get("Mounts", [])}, "id": cid}
    if out["running"]:
        for p in ("%s/system.slice/docker-%s.scope" % (CG, cid), "%s/docker/%s" % (CG, cid)):
            if os.path.isdir(p): out["mem"] = memory(p); break
        try: out["up"] = int(time.time() - datetime.fromisoformat(s["StartedAt"][:19] + "+00:00").timestamp())
        except ValueError: pass
    return out


def rows(path, sql, args=()):
    """Read from the SQLite database of a tool. The result is None if the tool did not create the table yet."""
    if not os.path.exists(path): return None
    try:
        db = sqlite3.connect("file:%s?mode=ro" % path.replace("%", "%25").replace("?", "%3f"), uri=True, timeout=1)
        try: return db.execute(sql, args).fetchall()
        finally: db.close()
    except sqlite3.Error as e:      # On a slow memory card, the tool can lock its database for some seconds.
        if "no such" in str(e): return None
        raise Busy("SQLite: %s" % e)


def no_data(c): return ["warn", "Starting" if c.get("up", 0) < 900 else "Data not available"]


def when(s):
    try: return int(datetime.fromisoformat(str(s)[:19]).replace(tzinfo=timezone.utc).timestamp())
    except ValueError: return None


class Probe:
    """Network tests. They run in the background, not for each page view."""
    dns_ok = blocks = dns_ms = net_ms = router_ms = None
    def __init__(self): self.net = deque(maxlen=180)      # One result for each minute: [time, delay or null].

    @staticmethod
    def delay(address, port, wait):
        """The time in ms until the computer at this address answers. A refused connection is also an answer."""
        t = time.monotonic()
        try: socket.create_connection((address, port), wait).close()
        except ConnectionRefusedError: pass
        except OSError: return None
        return round((time.monotonic() - t) * 1000, 1)

    def run(self):
        self.net_ms = next((v for a in ("9.9.9.9", "1.1.1.1") if (v := self.delay(a, 443, 4)) is not None), None)
        self.net.append([int(time.time()), self.net_ms])
        g = gateway(); self.router_ms = next((v for p in (80, 53, 443) if (v := self.delay(g, p, 1)) is not None), None) if g else None

    def view(self):
        """The router can hide from this test. If the internet works, the router works too."""
        return {"ms": self.net_ms, "tested": bool(self.net), "router": self.router_ms, "samples": list(self.net)}

    def run_dns(self):
        address, self.dns_ms = dns("example.com")
        self.blocks = dns("doubleclick.net")[0] == "0.0.0.0"
        self.dns_ok = bool(address) and address != "0.0.0.0"
PROBE = Probe()


def gateway():
    try: return json.loads(subprocess.run(["ip", "-j", "-4", "route", "show", "default"], capture_output=True, text=True, timeout=5).stdout)[0].get("gateway", "")
    except (OSError, ValueError, IndexError, subprocess.SubprocessError): return ""


class QueryLog:
    """Reads the new lines of the AdGuard Home query log and counts them for each hour."""
    def __init__(self): self.hours = {}; self.minutes = {}; self.ino = None; self.pos = 0; self.rules = 0; self.rules_key = None; self.lock = threading.Lock()

    def _feed(self, path, pos, limit=40 << 20):
        size = os.path.getsize(path)
        with open(path, "rb") as f:
            if size - pos > limit: pos = size - limit; f.seek(pos); pos += len(f.readline())
            f.seek(pos); oldest = time.time() - 25 * 3600
            for line in f:
                if not line.endswith(b"\n"): break
                pos += len(line)
                try:
                    d = json.loads(line)
                    if d.get("IP") in ("127.0.0.1", "::1"): continue      # Tests of this dashboard.
                    t = datetime.fromisoformat(re.sub(r"(\.\d{6})\d+", r"\1", d["T"])).timestamp()
                    if t < oldest: continue
                    h = self.hours.setdefault(int(t // 3600), [0, 0, Counter(), set()]); h[0] += 1; m = self.minutes.setdefault(int(t // 60), [0, 0]); m[0] += 1
                    if len(h[3]) < 1000: h[3].add(str(d.get("IP"))[:45])
                    if (d.get("Result") or {}).get("IsFiltered"): h[1] += 1; m[1] += 1; h[2][str(d["QH"])[:253]] += 1
                except (ValueError, KeyError, TypeError): continue
        return pos

    def update(self, folder):
        path = folder + "/querylog.json"
        try:
            st = os.stat(path)
            if st.st_ino != self.ino or st.st_size < self.pos:
                old = path + ".1"
                if self.ino is None and os.path.exists(old) and os.path.getmtime(old) > time.time() - 86400: self._feed(old, 0)
                self.ino, self.pos = st.st_ino, 0
            self.pos = self._feed(path, self.pos)
        except OSError: pass
        now = int(time.time() // 3600)
        for h in [h for h in self.hours if h < now - 23]: del self.hours[h]
        for m in [m for m in self.minutes if m <= time.time() // 60 - 60]: del self.minutes[m]
        for h in self.hours.values():
            if len(h[2]) > 4000: h[2] = Counter(dict(h[2].most_common(1000)))
        try:
            files = [e for e in os.scandir(folder + "/filters") if e.name.endswith(".txt")]
            key = [(e.name, e.stat().st_mtime) for e in files]
            if key != self.rules_key:
                n = 0
                for e in files:
                    with open(e.path, "rb") as f: n += sum(1 for l in f if l.strip() and l[:1] not in b"!#")
                self.rules, self.rules_key = n, key
        except OSError: pass

    def view(self, folder):
        with self.lock:
            self.update(folder)
            now = int(time.time() // 3600); top = Counter()
            for h in self.hours.values(): top.update(h[2])
            ips = set().union(*(h[3] for h in self.hours.values())); v4 = {i for i in ips if ":" not in i}      # One device can have many IPv6 addresses.
            r = [[h * 3600] + self.hours.get(h, [0, 0])[:2] for h in range(now - 23, now + 1)]
            return {"hours": r, "total": sum(x[1] for x in r), "blocked": sum(x[2] for x in r), "devices": len(v4 or ips),
                    "last_hour": [sum(m[i] for m in self.minutes.values()) for i in (0, 1)], "top": top.most_common(6), "rules": self.rules}
LOG = QueryLog()


class Versions:
    """The version of each tool. A command runs again only when the program changes."""
    def __init__(self): self.cache = {}
    def get(self, key, fn):
        if key not in self.cache:
            if len(self.cache) > 50: self.cache.clear()
            try: self.cache[key] = fn()
            except (OSError, subprocess.SubprocessError, IndexError): self.cache[key] = None
        return self.cache[key]
VERSIONS = Versions()


def output(*cmd): return subprocess.run(cmd, capture_output=True, text=True, timeout=15).stdout


def image_version(c):
    v = c["labels"].get("org.opencontainers.image.version") or c["labels"].get("build_version")
    return re.sub(r"^v|-ls\d+$", "", v)[:20] if v else None


# Each function returns None if the tool is not installed. Else: running, state [level, text], facts, and data for the page.

def twingate():
    if not os.path.exists("/usr/bin/twingate-connector"): return None
    u = service("twingate-connector"); state = None
    u["version"] = VERSIONS.get(("tw", os.stat("/usr/bin/twingate-connector").st_mtime),
                                lambda: output("dpkg-query", "-W", "-f=${Version}", "twingate-connector").strip()[:20])
    if u["running"]:
        try:
            r = subprocess.run(["journalctl", "-u", "twingate-connector", "-g", "^State:", "-n1", "-o", "json", "--output-fields=MESSAGE",
                                "--since", "@%d" % (time.time() - u.get("up", 604800) - 5)], capture_output=True, text=True, timeout=8)
            state = json.loads(r.stdout.splitlines()[-1])["MESSAGE"].split(":", 1)[1].strip()
        except (OSError, subprocess.SubprocessError, ValueError, IndexError, KeyError): pass
        u["state"] = ["good", "Online"] if state == "Online" else ["warn", "Running, state unknown"] if not state else \
            ["bad", "Signing in" if state == "Authentication" else state[:40]]
    return u


def adguard():
    u = service("adguardhome")
    folder = "/opt/AdGuardHome"
    if u["running"]:
        try: folder = os.path.dirname(os.readlink("/proc/%s/exe" % u["pid"]).removesuffix(" (deleted)"))
        except OSError: pass
    elif not os.path.exists(folder + "/AdGuardHome.yaml") and not os.path.exists("/etc/systemd/system/adguardhome.service"): return None
    exe = folder + "/AdGuardHome"
    if os.path.exists(exe):
        u["version"] = VERSIONS.get(("ag", os.stat(exe).st_mtime), lambda: re.search(r"v([\d.]+)", output(exe, "--version")) [1])
    if u["running"]:
        p = PROBE
        u["state"] = ["warn", "First test is running"] if p.dns_ok is None else ["bad", "No DNS answer"] if not p.dns_ok else \
            ["bad", "Does not block ads"] if not p.blocks else ["good", "Blocking ads"]
        u["dns_ms"] = p.dns_ms
        u["dns"] = LOG.view(folder + "/data")
    return u


def kuma():
    c = container("uptime-kuma")
    if c: path = c["mounts"].get("/app/data", DATA + "/kuma") + "/kuma.db"
    else:
        c = service("uptime-kuma")
        if not c["running"]: return None
        # DietPi sets the folder and the port in the service file. The program changes its command line, so that has no use here.
        given = dict(re.findall(r"--(data-dir|port)=(\S+)", read("/etc/systemd/system/uptime-kuma.service")))
        try: path = os.path.join(os.readlink("/proc/%s/cwd" % c["pid"]), given.get("data-dir", "data"), "kuma.db")
        except OSError: path = ""
        c["port"] = number(given.get("port", "")) or 3001
    if not c["running"]: return c
    if "image" in c:
        c["version"] = VERSIONS.get(c["image"], lambda: re.search(r'"version": "([\d.]+)', output("docker", "exec", "uptime-kuma", "cat", "package.json"))[1])
    r = rows(path, "select m.name, m.active, h.status, h.ping, h.time from monitor m left join heartbeat h on h.id = "
                   "(select max(id) from heartbeat where monitor_id = m.id) order by m.id limit 200")
    checks = [{"name": str(n)[:80], "status": "paused" if not a else {0: "down", 1: "up", 2: "pending", 3: "paused"}.get(s, "pending"), "ms": p}
              for n, a, s, p, _ in r or []]
    down = [x for x in checks if x["status"] == "down"]
    users = rows(path, "select count(*) from user")
    c["checks"] = sorted(checks, key=lambda x: x["status"] != "down")[:12]
    c["counts"] = {"up": sum(x["status"] == "up" for x in checks), "down": len(down), "all": len(checks)}
    c["state"] = no_data(c) if r is None else ["warn", "Open it and create the user"] if users == [(0,)] else \
        ["bad", "1 check is down" if len(down) == 1 else "%d checks are down" % len(down)] if down \
        else ["good", "All checks are up"] if checks else ["good", "Running, no checks"]
    return c


def speedtest():
    c = container("speedtest-tracker")
    if not c or not c["running"]: return c
    c["version"] = image_version(c)
    r = rows(c["mounts"].get("/config", DATA + "/speedtest") + "/database.sqlite",
             "select created_at, status, ping, download, upload from results order by id desc limit 40")
    done = [x for x in r or [] if x[1] == "completed" and x[3] and x[4]]
    # The database has bytes for each second. The page shows megabits for each second.
    c["results"] = [[when(t), round(d * 8 / 1e6, 1), round(u * 8 / 1e6, 1), p and round(p, 1)] for t, _, p, d, u in reversed(done)]
    last = r[0][1] if r else None
    c["state"] = no_data(c) if r is None else ["good", "Waiting for the first test"] if not r else \
        ["bad", "The last test failed"] if last == "failed" else ["good", "Running"] if last in ("completed", "skipped") else ["good", "Test is running"]
    return c


def netalertx():
    c = container("netalertx")
    if not c or not c["running"]: return c
    c["version"] = image_version(c)
    base = c["mounts"].get("/data", DATA + "/netalertx")
    r = rows(base + "/db/app.db", "select devName, devVendor, devLastIP, devFirstConnection, devPresentLastScan, devIsNew from Devices "
                                  "where devIsArchived = 0 and lower(devMac) != 'internet' order by devFirstConnection desc limit 2000")
    off = re.search(r"^ARPSCAN_RUN\s*=\s*['\"]disabled", read(base + "/config/app.conf"), re.M)
    if r is not None:
        c["counts"] = {"all": len(r), "online": sum(bool(x[4]) for x in r), "new": sum(bool(x[5]) for x in r)}
        c["devices"] = [{"name": str(n or "")[:60], "vendor": str(v or "")[:60], "ip": str(ip or "")[:45], "online": bool(o), "new": bool(w)}
                        for n, v, ip, _, o, w in r[:8]]
        c["wall"] = [[str(n or "")[:60] or str(v or "")[:60], str(ip or "")[:45], int(bool(o)), int(bool(w))] for n, v, ip, _, o, w in sorted(r, key=lambda x: (not x[4], not x[5]))[:150]]
    c["scan"] = not off
    c["state"] = no_data(c) if r is None else ["warn", "Scans are off"] if off else ["good", "Scanning"]
    return c


READERS = {"twingate": twingate, "adguard": adguard, "kuma": kuma, "speedtest": speedtest, "netalertx": netalertx}


class Cpu:
    last = None; pct = 0.0
    def update(self):
        v = list(map(int, read("/proc/stat").split("\n")[0].split()[1:9])); idle = v[3] + v[4]; tot = sum(v)
        if self.last and tot > self.last[1]: self.pct = round(100 * (1 - (idle - self.last[0]) / (tot - self.last[1])), 1)
        self.last = (idle, tot)
CPU = Cpu()


def temperature():
    zones = [(read("/sys/class/thermal/thermal_zone%d/type" % z), number(read("/sys/class/thermal/thermal_zone%d/temp" % z))) for z in range(10)]
    zones = [z for z in zones if z[1]]
    best = next((z for z in zones if "cpu" in z[0].lower() or z[0].startswith("x86_pkg")), zones[0] if zones else None)
    return best and best[1] / 1000


def system():
    m = {l.split(":")[0]: int(l.split()[1]) * 1024 for l in read("/proc/meminfo").splitlines()}
    d = os.statvfs("/"); address = None
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s: s.connect(("9.9.9.9", 53)); address = s.getsockname()[0]
    except OSError: pass
    return {"cpu": CPU.pct, "temp": temperature(), "mem": m["MemTotal"] - m["MemAvailable"], "memTotal": m["MemTotal"],
            "disk": (d.f_blocks - d.f_bfree) * d.f_frsize, "diskTotal": d.f_blocks * d.f_frsize, "up": int(uptime()),
            "addr": address, "host": socket.gethostname(), "net": PROBE.view(),
            "model": MODEL, "box": BOX}
