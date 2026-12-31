"""The tools that the dashboard can install, and the rules for each value that a person can enter.

The agent accepts only the tool ids, the actions and the fields in this file.
"""
import ipaddress, re
from common import BOX


def text(pattern, message):
    rx = re.compile(pattern)
    def check(v, _):
        if not rx.fullmatch(v): raise ValueError(message)
        return v
    return check


def password(v, _):
    if not 10 <= len(v) <= 50 or not re.fullmatch(r"[\x20-\x7e]+", v) or v != v.strip():
        raise ValueError("Use 10 to 50 letters, digits or symbols from an English keyboard, with no space at the start or the end.")
    return v


def network_name(v, _):
    v = re.sub(r"^https?://", "", v.strip()).split("/")[0].removesuffix(".twingate.com")
    if not re.fullmatch(r"[A-Za-z0-9-]{1,63}", v): raise ValueError("Use only the part before .twingate.com.")
    return v


def token(v, _):
    v = re.sub(r"\s", "", v)
    v = re.sub(r"^TWINGATE_(ACCESS|REFRESH)_TOKEN=", "", v).strip("\"'")
    if not re.fullmatch(r"[A-Za-z0-9._~+/=-]{8,8192}", v): raise ValueError("This does not look like a Twingate token.")
    return v


def subnets(v, _):
    out = []
    for part in re.split(r"[\s,]+", v.strip()):
        try: net = ipaddress.ip_network(part, strict=False)
        except ValueError: raise ValueError("Write networks such as 10.0.0.0/24, with a comma between them.")
        if net.version != 4 or net.prefixlen < 16: raise ValueError("Use IPv4 networks of /16 or smaller.")
        out.append(str(net))
    if len(out) > 8: raise ValueError("Use 8 networks at most.")
    return ",".join(out)


def choice(v, field):
    if v not in [c[0] for c in field["choices"]]: raise ValueError("Select one of the options.")
    return v


PASSWORD = {"id": "password", "label": "New password", "type": "password", "check": password,
            "help": "10 to 50 characters. You use it to sign in to this tool."}

TOOLS = {
    "twingate": {
        "name": "Twingate Connector", "about": "Gives you access to your home network when you are away.",
        "source": "Twingate package repository", "home": "https://www.twingate.com/docs/connectors-on-linux", "memory": 20, "port": None,
        "note": "In the Twingate Admin Console, add a Connector to your Remote Network, select Linux, and generate the tokens. "
                "The tokens go to a file that only root can read.",
        "fields": [
            {"id": "network", "label": "Network name", "type": "text", "check": network_name, "help": "The part before .twingate.com"},
            {"id": "access", "label": "Access token", "type": "password", "check": token},
            {"id": "refresh", "label": "Refresh token", "type": "password", "check": token}]},
    "adguard": {
        "name": "AdGuard Home", "about": "Blocks ads and trackers for each device that uses the %s for DNS." % BOX,
        "source": "AdGuard Home releases on GitHub", "home": "https://github.com/AdguardTeam/AdGuardHome", "memory": 80, "port": 8083, "login": "admin",
        "note": "After the installation, set the %s as the DNS server in your router." % BOX,
        "ports": [53, 853, 3000, 8083], "needs": [53, 3000, 8083], "fields": [PASSWORD]},
    "kuma": {
        "name": "Uptime Kuma", "about": "Checks your router, servers and websites, and shows when one stops.",
        "source": "Docker image louislam/uptime-kuma", "home": "https://github.com/louislam/uptime-kuma", "memory": 130, "port": 3001, "login": "admin",
        "note": "The installation adds a check of the internet and a check of your router. You can add more in Uptime Kuma.",
        "ports": [3001, 3002], "needs": [3001], "docker": True, "container": "uptime-kuma", "fields": [PASSWORD]},
    "speedtest": {
        "name": "Speedtest Tracker", "about": "Measures your internet speed on a schedule and keeps the history.",
        "source": "Docker image linuxserver/speedtest-tracker", "home": "https://docs.speedtest-tracker.dev", "memory": 110, "port": 8765,
        "login": "admin@example.com", "note": "Each test uses your full internet connection for about 30 seconds.",
        "ports": [8765], "needs": [8765], "docker": True, "container": "speedtest-tracker",
        "fields": [PASSWORD, {"id": "schedule", "label": "Run a test", "type": "select", "check": choice, "default": "17 */6 * * *",
                              "choices": [["17 */6 * * *", "Every 6 hours"], ["17 */3 * * *", "Every 3 hours"],
                                          ["17 * * * *", "Every hour"], ["17 4 * * *", "Once a day"]]}]},
    "netalertx": {
        "name": "NetAlertX", "about": "Lists the devices on your network and shows new ones.",
        "source": "Docker image netalertx/netalertx", "home": "https://github.com/netalertx/NetAlertX", "memory": 180, "port": 20211,
        "note": "Scan only a network that you own or manage.",
        "ports": [20211, 20212], "needs": [20211, 20212], "docker": True, "container": "netalertx",
        "fields": [PASSWORD,
                   {"id": "subnets", "label": "Networks to scan", "type": "text", "check": subnets, "default": "@subnets",
                    "help": "For example 10.0.0.0/24. The %s must be connected to the network." % BOX},
                   {"id": "scan", "label": "Network scans", "type": "select", "check": choice, "default": "on",
                    "choices": [["on", "On"], ["off", "Off"]]}]},
}
ACTIONS = ("install", "configure", "update")


def validate(tool, action, values, saved):
    """Check the values for one action. An empty value keeps the saved value, except in an installation."""
    if not isinstance(values, dict): raise ValueError("The values are not valid.")
    clean, errors = {}, {}
    if action == "update": return clean
    known = {f["id"]: f for f in TOOLS[tool]["fields"]}
    if set(values) - set(known): raise ValueError("Unknown field.")
    for fid, f in known.items():
        v = values.get(fid)
        if v is None or v == "":
            if action == "install" : errors[fid] = "This value is necessary."
            elif fid in saved: clean[fid] = saved[fid]
            continue
        if not isinstance(v, str) or len(v) > 9000: errors[fid] = "This value is not valid."; continue
        try: clean[fid] = f["check"](v, f)
        except ValueError as e: errors[fid] = str(e)
    if errors: raise FieldErrors(errors)
    return clean


class FieldErrors(ValueError):
    def __init__(self, errors): super().__init__("Correct the marked values."); self.errors = errors


def secrets_of(tool, values):
    return {k: v for k, v in values.items() if any(f["id"] == k and f["type"] == "password" for f in TOOLS[tool]["fields"])}


def public(tool):
    t = TOOLS[tool]
    return {**{k: t.get(k) for k in ("name", "about", "source", "home", "memory", "port", "login", "note")},
            "fields": [{k: v for k, v in f.items() if k != "check"} for f in t["fields"]]}
