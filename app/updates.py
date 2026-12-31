"""Updates of the dashboard from its releases on GitHub, and automatic updates of the tools at night.

The check sends no data about this computer. It reads the number of the latest release.
"""
import json, os, random, re, subprocess, sys, threading, time, urllib.request
import catalog, telemetry
from common import VERSION, load_config, save_config, write_atomic

REPO = "alonraif/pi-dashboard"
API = os.environ.get("PI_DASHBOARD_API", "https://api.github.com/repos/%s/releases/latest" % REPO)      # The tests use a local server.
FILE = "/var/lib/pi-dashboard/updates.json"
RESULT = "/var/lib/pi-dashboard/update-result.json"      # selfupdate.sh writes it.
UNIT = "pi-dashboard-update"
HERE = os.path.dirname(os.path.abspath(__file__))
DAY, NIGHT = 86400, (3, 5)      # Automatic updates start between 3 and 5 o'clock, local time.
ORDER = ("kuma", "speedtest", "netalertx", "adguard", "twingate")      # The DNS server and the remote access are last, one after the other.
HOLD = 7 * DAY      # After a failed automatic update, leave the tool alone for this time.


def load(path):
    try:
        with open(path) as f: d = json.load(f)
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError): return {}


def number(v):
    """(1, 2, 3) for "v1.2.3", or None. Only this form is accepted, because the version goes into a web address."""
    m = re.fullmatch(r"v?(\d{1,4})\.(\d{1,4})\.(\d{1,4})", str(v))
    return tuple(map(int, m.groups())) if m else None


class Updates:
    def __init__(self, job, config_lock):
        self.job, self.config_lock, self.lock = job, config_lock, threading.RLock()
        self.s = load(FILE); self.asked = 0
        self.s.setdefault("next", time.time() + random.randint(60, 600)); self.s.setdefault("minute", random.randint(0, 89))
        self.s.setdefault("tools", {}); self.save()

    def save(self): write_atomic(FILE, json.dumps(self.s))

    def newer(self): return bool(number(self.s.get("latest"))) and number(self.s["latest"]) > number(VERSION)

    def check(self):
        """Read the latest release. A failure is not a fault of a tool, so the page shows it only in the update section."""
        try:
            q = urllib.request.Request(API, headers={"User-Agent": "pi-dashboard", "Accept": "application/vnd.github+json"})
            with urllib.request.urlopen(q, timeout=12) as r: d = json.loads(r.read(1 << 20))
            if not number(d.get("tag_name")): raise ValueError
            out = {"latest": ".".join(map(str, number(d["tag_name"]))), "checked": int(time.time()), "check_error": None}
        except (OSError, ValueError, AttributeError): out = {"check_error": "The last check did not work. The dashboard tries again later.", "tried": int(time.time())}
        with self.lock:
            self.s.update(out); self.s["next"] = time.time() + (random.randint(3600, 3 * 3600) if out["check_error"] else DAY + random.randint(-3600, 3600)); self.save()

    def run(self):
        """The state of the last update of the dashboard."""
        with self.lock:
            r = self.s.get("run")
            if r and r["state"] == "running":
                done = load(RESULT)
                if done.get("started") == r["started"]:
                    r.update(state=done["state"], error=done.get("error"), ended=done["ended"])
                    if r["state"] == "failed": self.s["failed"] = r["to"]
                    self.save()
                elif time.time() - r["started"] > 15 and subprocess.run(["systemctl", "is-active", "-q", UNIT]).returncode:
                    r.update(state="failed", error="The update stopped before it was complete.", ended=int(time.time())); self.save()
            return r

    def running(self):
        r = self.run(); return bool(r and r["state"] == "running")

    def install(self, auto=False):
        with self.lock:
            if self.running(): raise ValueError("The update is in progress.")
            if not self.newer(): raise ValueError("The dashboard has the latest version.")
            with self.job.lock:
                if self.job.running(): raise ValueError("Another task is running. Wait until it is complete.")
                self.s["run"] = {"state": "running", "from": VERSION, "to": self.s["latest"], "auto": auto, "started": int(time.time()), "ended": None, "error": None}; self.save()
            r = self.s["run"]      # The update restarts the agent, so it runs as its own service.
            env = ["--setenv=%s=%s" % (k, os.environ[k]) for k in ("PI_DASHBOARD_ARCHIVE",) if k in os.environ]
            p = subprocess.run(["systemd-run", "--quiet", "--collect", "--unit=" + UNIT, *env, "/bin/bash", HERE + "/selfupdate.sh", VERSION, r["to"], str(r["started"])],
                               capture_output=True, text=True)
            if p.returncode:
                r.update(state="failed", error="The update did not start.", ended=int(time.time())); self.save(); raise ValueError(r["error"])

    def settings(self, dashboard, tools):
        if not isinstance(dashboard, bool) or not isinstance(tools, bool): raise ValueError("The request is not valid.")
        with self.config_lock:
            cfg = load_config(); cfg.update(auto_dashboard=dashboard, auto_tools=tools); save_config(cfg)

    def view(self):
        cfg, r = load_config(), self.run()
        return {"current": VERSION, "latest": self.s.get("latest"), "available": self.newer(), "checked": self.s.get("checked"), "error": self.s.get("check_error"),
                "changes": "https://github.com/%s/releases" % REPO, "run": r, "auto_dashboard": bool(cfg.get("auto_dashboard")), "auto_tools": bool(cfg.get("auto_tools")),
                "night": self.s.get("night"), "tools": self.s["tools"]}

    def update_tool(self, tool):
        """Update one tool and wait for the end. The script stops early if there is no new version."""
        def version():
            try: return (telemetry.READERS[tool]() or {}).get("version")
            except Exception: return None
        old = version(); self.job.start(tool, "update", {}, confirmed=True, auto=True); mine = self.job.last
        while self.job.last is mine and mine["state"] == "running": time.sleep(2)
        if mine.get("same"): return
        self.s["tools"][tool] = {"at": int(time.time()), "state": mine["state"], "error": mine["error"], "from": old, "to": version()}; self.save()

    def night_run(self, cfg):
        if telemetry.PROBE.net_ms is None: return      # Without internet, each update fails. Try again in the next night.
        for _ in range(60):      # Wait for a task that a person started.
            if not self.job.running(): break
            time.sleep(30)
        if cfg.get("auto_tools"):
            for tool in ORDER:
                last = self.s["tools"].get(tool, {})
                if last.get("state") == "failed" and time.time() - last["at"] < HOLD: continue
                try:
                    if (telemetry.READERS[tool]() or {}).get("running"): self.update_tool(tool)
                except (ValueError, telemetry.Busy) as e: print("night", tool, e, file=sys.stderr)      # For example: the tool is from another program.
                time.sleep(20)
        if cfg.get("auto_dashboard"):
            self.check()
            if self.newer() and self.s.get("failed") != self.s["latest"]:
                try: self.install(auto=True)
                except ValueError as e: print("night dashboard", e, file=sys.stderr)

    def tick(self):
        if time.time() >= self.s["next"]: self.check()
        cfg, t = load_config(), time.localtime(); today = time.strftime("%Y-%m-%d", t)
        if (cfg.get("auto_tools") or cfg.get("auto_dashboard")) and NIGHT[0] <= t.tm_hour < NIGHT[1] and (t.tm_hour - NIGHT[0]) * 60 + t.tm_min >= self.s["minute"] \
                and self.s.get("night_day") != today and not self.running():
            self.s.update(night_day=today, night=int(time.time())); self.save(); self.night_run(cfg)

    def loop(self):
        while True:
            time.sleep(20)
            try: self.tick()
            except Exception as e: print("updates", type(e).__name__, e, file=sys.stderr)
