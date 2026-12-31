"""Values that the agent, the web server and the command line share. Standard library only."""
import json, os, socket

VERSION = "1.0.0"
CONFIG = "/etc/pi-dashboard/config.json"
AGENT_SOCKET = "/run/pi-dashboard/agent.sock"
WEB_STATE = "/var/lib/pi-dashboard-web"
WEB_USER = "pi-dashboard"
DEFAULTS = {"port": 80, "allowed": "auto"}
MAX_REQUEST = 64 * 1024


def load_config():
    out = dict(DEFAULTS)
    try:
        with open(CONFIG) as f: out.update(json.load(f))
    except FileNotFoundError: pass
    return out


def save_config(cfg):
    os.makedirs(os.path.dirname(CONFIG), exist_ok=True)
    write_atomic(CONFIG, json.dumps(cfg, indent=2) + "\n", 0o644)


def write_atomic(path, text, mode=0o600):
    tmp = "%s.new.%d" % (path, os.getpid())
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, mode)
    with os.fdopen(fd, "w") as f:
        os.fchmod(f.fileno(), mode); f.write(text)
    os.replace(tmp, path)


def ask_agent(request, timeout=30):
    """Send one request to the root agent and return its answer."""
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as s:
        s.settimeout(timeout); s.connect(AGENT_SOCKET)
        s.sendall(json.dumps(request).encode() + b"\n")
        with s.makefile("rb") as f: line = f.readline()
    if not line: raise OSError("The agent gave no answer.")
    return json.loads(line)
