"""Limits the web pages and the DNS server of the Pi to the allowed networks. All other traffic, for example SSH, is not changed.

The rules run before the port rules of Docker, so Docker cannot open these ports to other networks.
"""
import ipaddress, json, subprocess
from catalog import TOOLS
from common import load_config

TABLE = "pi_dashboard"
VIRTUAL = ("docker", "br-", "veth", "virbr", "lxc", "cni")


def connected():
    """The networks that the Pi has a direct connection to, without the internal networks of Docker."""
    out = []
    try: links = json.loads(subprocess.run(["ip", "-j", "addr"], capture_output=True, text=True, timeout=10).stdout or "[]")
    except (OSError, ValueError, subprocess.SubprocessError): return out
    for link in links:
        if link["ifname"] == "lo" or link["ifname"].startswith(VIRTUAL): continue
        for a in link.get("addr_info", []):
            if a.get("prefixlen") is None or not a.get("local"): continue
            net = ipaddress.ip_network("%s/%d" % (a["local"], a["prefixlen"]), strict=False)
            if net.num_addresses > 1 and str(net) not in out: out.append(str(net))
    return out


def parse(value):
    """Returns "auto" or a list of networks. Raises ValueError."""
    if value == "auto": return value
    if not isinstance(value, list) or not 1 <= len(value) <= 16: raise ValueError("Write 1 to 16 networks.")
    out = []
    for v in value:
        try: net = ipaddress.ip_network(str(v).strip(), strict=False)
        except ValueError: raise ValueError("%s is not a network. Write networks such as 10.0.0.0/24." % str(v)[:60])
        out.append(str(net))
    return sorted(set(out))


def allowed(cfg): return connected() if cfg["allowed"] == "auto" else cfg["allowed"]


def permits(value, client):
    """True if a client can still open the dashboard with this setting."""
    try: ip = ipaddress.ip_address(client.split("%")[0])
    except ValueError: return False
    if getattr(ip, "ipv4_mapped", None): ip = ip.ipv4_mapped
    if ip.is_loopback: return True
    nets = connected() if value == "auto" else value
    return any(ip in ipaddress.ip_network(n) for n in nets if ipaddress.ip_network(n).version == ip.version)


def ruleset(cfg):
    ports = sorted({cfg["port"]} | {p for t in TOOLS.values() for p in t.get("ports", [])})
    nets = [ipaddress.ip_network(n) for n in allowed(cfg)]
    accept = ""
    for version, word in ((4, "ip"), (6, "ip6")):
        n = [str(x) for x in ipaddress.collapse_addresses(x for x in nets if x.version == version)]
        if n: accept += "\t\t%s saddr { %s } accept\n" % (word, ", ".join(n))
    return ("table inet %s\ndelete table inet %s\ntable inet %s {\n\tchain prerouting {\n"
            "\t\ttype filter hook prerouting priority -300; policy accept;\n"
            "\t\tiif lo accept\n\t\tiifname { \"docker0\", \"br-*\" } accept\n%s"
            "\t\tfib daddr type local meta l4proto { tcp, udp } th dport { %s } drop\n\t}\n}\n") % (
                TABLE, TABLE, TABLE, accept, ", ".join(map(str, ports)))


def apply(cfg=None):
    rules = ruleset(cfg or load_config())
    r = subprocess.run(["nft", "-f", "-"], input=rules, text=True, capture_output=True, timeout=20)
    if r.returncode: raise RuntimeError("The firewall rules were refused: " + r.stderr.strip()[:300])
    return rules


if __name__ == "__main__": apply()
