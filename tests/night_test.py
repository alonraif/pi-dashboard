"""Tests the plan of the automatic updates, without a computer or a network."""
import os, sys, tempfile, threading, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app"))
import telemetry, updates

T = tempfile.mkdtemp(); updates.FILE, updates.RESULT = T + "/u", T + "/r"; updates.time.sleep = lambda s: None
cfg = {"auto_tools": False, "auto_dashboard": False}; updates.load_config = lambda: dict(cfg)
telemetry.READERS = {t: (lambda t=t: {"running": t != "speedtest", "version": "1"}) for t in updates.ORDER}
done = []
class Job:
    lock = threading.Lock(); last = None
    def running(self): return False
    def start(self, tool, action, values, confirmed, auto): done.append(tool); self.last = {"state": "failed" if tool == "kuma" else "done", "error": None, "same": tool == "netalertx"}
u = updates.Updates(Job(), threading.Lock()); u.s["next"] = time.time() + 9999; u.s["minute"] = 0
def check(name, a, b):
    print("ok  " if a == b else "BAD ", name, "" if a == b else "%s, not %s" % (a, b)); a == b or sys.exit(1)
def night(day=None):
    done.clear()
    if day: u.s["night_day"] = "x"
    u.tick(); return list(done)
u.check = lambda: u.s.update(latest="99.0.0"); u.install = lambda auto: done.append("dashboard")
updates.NIGHT = (0, 24); telemetry.PROBE.net_ms = 9
check("the options are off", night(), [])
cfg["auto_tools"] = True; telemetry.PROBE.net_ms = None; check("no internet", night(), []); telemetry.PROBE.net_ms = 9
check("the tools, one at a time", night(1), ["kuma", "netalertx", "adguard", "twingate"])
check("only once in a night", night(), [])
check("a tool without a new version is not in the list", sorted(u.s["tools"]), ["adguard", "kuma", "twingate"])
cfg["auto_dashboard"] = True; check("a failed tool waits, and the dashboard is last", night(1), ["netalertx", "adguard", "twingate", "dashboard"])
u.s["failed"] = "99.0.0"; cfg["auto_tools"] = False; check("a failed version of the dashboard is not installed again", night(1), [])
u.s.pop("failed"); h = time.localtime().tm_hour; updates.NIGHT = ((h + 2) % 24, (h + 3) % 24); check("not in the day", night(1), [])
