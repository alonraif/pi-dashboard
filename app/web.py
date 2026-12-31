"""The web server of the dashboard. It runs as a user without permissions and asks the agent for all data and actions."""
import hashlib, hmac, http.cookies, ipaddress, json, os, re, secrets, socket, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from common import MAX_REQUEST, WEB_STATE, ask_agent, load_config, write_atomic

STATIC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
AUTH, CODE = WEB_STATE + "/auth.json", WEB_STATE + "/setup-code"
FILES = {"/": ("index.html", "text/html; charset=utf-8"), "/app.js": ("app.js", "text/javascript; charset=utf-8"), "/scene.js": ("scene.js", "text/javascript; charset=utf-8"),
         "/style.css": ("style.css", "text/css; charset=utf-8")}
SESSION_SECONDS = 7 * 86400


def scrypt(password, salt): return hashlib.scrypt(password.encode(), salt=salt, n=2 ** 14, r=8, p=1).hex()


class Auth:
    """One password. Sessions are only in memory, so a restart ends them."""
    def __init__(self): self.sessions = {}; self.lock = threading.Lock(); self.failed = {}; self.hashing = threading.Semaphore(2)

    def load(self):
        try:
            with open(AUTH) as f: return json.load(f)
        except (OSError, ValueError): return None

    def code(self):
        try:
            with open(CODE) as f: return f.read().strip()
        except OSError: return ""

    def needs_setup(self): return bool(self.code()) or not self.load()

    def wait(self, client):
        """Seconds until this client can try again. The time increases after each error."""
        n, t = self.failed.get(client, (0, 0))
        return max(0, int(t + min(900, 2 ** max(0, n - 4)) - time.time())) if n >= 5 else 0

    def result(self, client, ok):
        with self.lock:
            if ok: self.failed.pop(client, None)
            else:
                if len(self.failed) > 2000: self.failed.clear()
                self.failed[client] = (self.failed.get(client, (0, 0))[0] + 1, time.time())

    def set_password(self, password):
        if not 10 <= len(password) <= 200: raise ValueError("Use at least 10 characters.")
        salt = secrets.token_bytes(16)
        write_atomic(AUTH, json.dumps({"salt": salt.hex(), "hash": scrypt(password, salt)}))
        try: os.unlink(CODE)
        except FileNotFoundError: pass
        with self.lock: self.sessions.clear()

    def check(self, password):
        a = self.load()
        with self.hashing: return bool(a) and hmac.compare_digest(scrypt(password[:200], bytes.fromhex(a["salt"])), a["hash"])

    def open(self):
        token = secrets.token_urlsafe(32); now = time.time()
        with self.lock:
            for k in [k for k, t in self.sessions.items() if t < now]: del self.sessions[k]
            self.sessions[hashlib.sha256(token.encode()).hexdigest()] = now + SESSION_SECONDS
        return token

    def valid(self, token): return bool(token) and self.sessions.get(hashlib.sha256(token.encode()).hexdigest(), 0) > time.time()
    def close(self, token): self.sessions.pop(hashlib.sha256(token.encode()).hexdigest(), None)
AUTHS = Auth()


class Handler(BaseHTTPRequestHandler):
    server_version = "pi-dashboard"; sys_version = ""; protocol_version = "HTTP/1.1"; timeout = 30
    def log_message(self, *_): pass

    def reply(self, code, body, kind="application/json", headers=()):
        if not isinstance(body, bytes): body = json.dumps(body).encode()
        self.send_response(code)
        for k, v in (("Content-Type", kind), ("Content-Length", str(len(body))), ("Cache-Control", "no-store"), ("X-Content-Type-Options", "nosniff"),
                     ("X-Frame-Options", "DENY"), ("Referrer-Policy", "no-referrer"),
                     ("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src data:; "
                                                 "connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'")) + tuple(headers):
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD": self.wfile.write(body)

    def cookie(self):
        try: return http.cookies.SimpleCookie(self.headers.get("Cookie", ""))["session"].value
        except (KeyError, http.cookies.CookieError): return ""

    def client(self): return self.client_address[0]

    def good_host(self):
        """Accept an address, this host name, or a local name. This stops a web site that points its name at the Pi."""
        host = re.sub(r":\d+$", "", self.headers.get("Host", "")).strip("[]").lower().rstrip(".")
        try: ipaddress.ip_address(host); return True
        except ValueError: pass
        return host in ("localhost", socket.gethostname().lower()) or host.endswith((".local", ".lan", ".home", ".internal", ".home.arpa", ".localdomain"))

    def session_headers(self):
        return [("Set-Cookie", "session=%s; Path=/; HttpOnly; SameSite=Strict; Max-Age=%d" % (AUTHS.open(), SESSION_SECONDS))]

    def do_HEAD(self): self.do_GET()

    def do_GET(self):
        path = self.path.split("?")[0]
        if not self.good_host(): return self.reply(421, {"error": "Open the dashboard with the address of its computer."})
        if path in FILES:
            name, kind = FILES[path]
            with open(os.path.join(STATIC, name), "rb") as f: return self.reply(200, f.read(), kind)
        if path == "/api/session": return self.reply(200, {"setup": AUTHS.needs_setup(), "signedIn": AUTHS.valid(self.cookie())})
        if path not in ("/api/status", "/api/job"): return self.reply(404, {"error": "Not found."})
        if not AUTHS.valid(self.cookie()): return self.reply(401, {"error": "Sign in first."})
        self.agent({"op": path[5:]})

    def agent(self, request):
        try: out = ask_agent(request)
        except (OSError, ValueError): return self.reply(503, {"error": "The install service does not answer. Restart it with: sudo systemctl restart pi-dashboard-agent"})
        self.reply(400 if "error" in out else 200, out)

    def do_POST(self):
        size = self.headers.get("Content-Length", "")
        if not size.isdigit() or int(size) > MAX_REQUEST - 1024:
            self.close_connection = True; return self.reply(413, {"error": "The request is too long."})
        raw = self.rfile.read(int(size)); origin = self.headers.get("Origin")
        # A page from another site cannot send this header or this content type without permission.
        if not self.good_host() or self.headers.get("X-Pi-Dashboard") != "1" or self.headers.get("Content-Type") != "application/json" \
                or (origin and origin.split("://")[-1].lower() != self.headers.get("Host", "").lower()):
            return self.reply(403, {"error": "The request was refused."})
        try:
            q = json.loads(raw)
            if not isinstance(q, dict): raise ValueError
        except ValueError: return self.reply(400, {"error": "The request is not valid."})
        path = self.path
        if path in ("/api/setup", "/api/login"): return self.enter(path, q)
        if not AUTHS.valid(self.cookie()): return self.reply(401, {"error": "Sign in first."})
        if path == "/api/logout":
            AUTHS.close(self.cookie()); return self.reply(200, {}, headers=[("Set-Cookie", "session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0")])
        if path == "/api/start": return self.agent({"op": "start", "tool": q.get("tool"), "action": q.get("action"), "values": q.get("values"), "confirmed": q.get("confirmed")})
        if path in ("/api/check", "/api/update"): return self.agent({"op": path[5:]})
        if path == "/api/automatic": return self.agent({"op": "automatic", "dashboard": q.get("dashboard"), "tools": q.get("tools")})
        if path == "/api/network": return self.agent({"op": "network", "allowed": q.get("allowed"), "client": self.client()})
        self.reply(404, {"error": "Not found."})

    def enter(self, path, q):
        me, password = self.client(), q.get("password")
        if not isinstance(password, str): return self.reply(400, {"error": "The request is not valid."})
        if AUTHS.wait(me): return self.reply(429, {"error": "Too many attempts. Wait %d seconds." % AUTHS.wait(me)})
        if path == "/api/setup":
            code = AUTHS.code(); given = re.sub(r"[^A-Z0-9]", "", str(q.get("code", "")).upper())
            ok = bool(code) and hmac.compare_digest(code.replace("-", "").encode(), given.encode()); AUTHS.result(me, ok)
            if not ok: return self.reply(403, {"error": "The setup code is not correct. To get a new code, run: sudo pi-dashboard reset-password", "field": "code"})
            try: AUTHS.set_password(password)
            except ValueError as e: return self.reply(400, {"error": str(e), "field": "password"})
        else:
            ok = not AUTHS.needs_setup() and AUTHS.check(password); AUTHS.result(me, ok)
            if not ok: return self.reply(403, {"error": "The password is not correct.", "field": "password"})
        self.reply(200, {}, headers=self.session_headers())


class Server(ThreadingHTTPServer):
    daemon_threads = True
    def handle_error(self, request, client_address):
        if not isinstance(sys.exc_info()[1], (ConnectionError, TimeoutError)): super().handle_error(request, client_address)


if __name__ == "__main__": Server(("0.0.0.0", load_config()["port"]), Handler).serve_forever()
