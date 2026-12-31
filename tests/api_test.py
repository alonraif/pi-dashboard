"""Tests the sign-in, the request rules and the installations against a test Pi.

Use: api_test.py URL SETUP_CODE [TOOL...]     It installs the named tools with test passwords.
"""
import http.client, json, sys, time
from urllib.parse import urlsplit

U = urlsplit(sys.argv[1]); PW = "test-dashboard-pw"; TOOL_PW = "test-tool-pw-123"; cookie = ""


def call(method, path, body=None, headers=None, sign=True):
    c = http.client.HTTPConnection(U.hostname, U.port or 80, timeout=60)
    h = {"Content-Type": "application/json", "X-Pi-Dashboard": "1", **(headers or {})}
    if sign and cookie: h["Cookie"] = cookie
    c.request(method, path, None if body is None else json.dumps(body), h)
    r = c.getresponse(); data = r.read(); c.close()
    try: data = json.loads(data)
    except ValueError: pass
    return r.status, data, r.getheader("Set-Cookie")


def expect(name, got, want):
    print("ok  " if got == want else "FAIL", name, "" if got == want else "got %r, expected %r" % (got, want))
    if got != want: FAILED.append(name)


FAILED = []
expect("status needs a session", call("GET", "/api/status")[0], 401)
expect("start needs a session", call("POST", "/api/start", {"tool": "kuma", "action": "install"})[0], 401)
expect("no file outside the page folder", call("GET", "/../web.py")[0], 404)
if call("GET", "/api/session")[1]["setup"]:
    expect("a wrong setup code", call("POST", "/api/setup", {"code": "AAAA-AAAA", "password": PW})[0], 403)
    expect("a short password", call("POST", "/api/setup", {"code": sys.argv[2], "password": "short"})[0], 400)
    expect("setup", call("POST", "/api/setup", {"code": sys.argv[2].lower(), "password": PW})[0], 200)
    expect("the code works only once", call("POST", "/api/setup", {"code": sys.argv[2], "password": PW})[0], 403)
expect("a wrong password", call("POST", "/api/login", {"password": "wrong"})[0], 403)
s, _, c = call("POST", "/api/login", {"password": PW}); cookie = (c or "").split(";")[0]
expect("sign in", s, 200); expect("a strict cookie", "HttpOnly; SameSite=Strict" in (c or ""), True)
expect("a request without the header", call("POST", "/api/start", {}, {"X-Pi-Dashboard": ""})[0], 403)
expect("a request from another site", call("POST", "/api/start", {}, {"Origin": "http://evil.example"})[0], 403)
expect("an unknown host name", call("GET", "/api/status", headers={"Host": "evil.example"})[0], 421)
for q in ({"tool": "../../x", "action": "install"}, {"tool": "kuma", "action": "x; id"}, {"tool": ["kuma"], "action": "install"},
          {"tool": "kuma", "action": "install", "values": {"password": TOOL_PW, "PATH": "/tmp"}}, {"tool": "kuma", "action": "install", "values": {}},
          {"tool": "netalertx", "action": "install", "values": {"password": TOOL_PW, "subnets": "10.0.0.0/24';id'", "scan": "on"}},
          {"tool": "twingate", "action": "install", "values": {"network": "a\nb", "access": "x" * 20, "refresh": "y" * 20}}):
    expect("refused: %s" % json.dumps(q)[:70], call("POST", "/api/start", q)[0], 400)
if not U.hostname.startswith("127.") or U.port not in (None, 80):      # The computer itself always has access.
    expect("a network without this device", call("POST", "/api/network", {"allowed": ["203.0.113.0/24"]})[0], 400)
expect("status", call("GET", "/api/status")[0], 200)

VALUES = {"adguard": {"password": TOOL_PW}, "kuma": {"password": TOOL_PW}, "speedtest": {"password": TOOL_PW, "schedule": "17 */6 * * *"},
          "netalertx": {"password": TOOL_PW, "scan": "off"},
          "twingate": {"network": "example", "access": "not-a-real-token-a", "refresh": "not-a-real-token-r"}}


def run(tool, action, v, name):
    s, d, _ = call("POST", "/api/start", {"tool": tool, "action": action, "values": v})
    if s != 200: expect(name, d, 200); return
    begin = time.time()
    while (j := call("GET", "/api/job")[1]["job"])["state"] == "running": time.sleep(2)
    expect("%s (%d s)" % (name, time.time() - begin), j["state"], "done")
    expect("no secret in the log", any(x in json.dumps(j) for x in (TOOL_PW, NEW_PW, "not-a-real-token")), False)
    if j["state"] != "done": print(j["error"], "\n" + "\n".join(j["log"])[-2500:])
    t = call("GET", "/api/status")[1]["tools"][tool]; print("    ", t.get("version"), t.get("state"), t.get("mem"), t["actions"], flush=True)


NEW_PW = "second-tool-pw-456"
for tool in sys.argv[3:]:
    v = dict(VALUES[tool]); t = call("GET", "/api/status")[1]["tools"][tool]
    for f in t["fields"]: v.setdefault(f["id"], f.get("default"))
    if "install" in t["actions"]: run(tool, "install", v, tool + " installs")
    if tool != "twingate": run(tool, "configure", {"password": NEW_PW}, tool + " gets a new password")
    run(tool, "update", {}, tool + " updates")
sys.exit(len(FAILED))
