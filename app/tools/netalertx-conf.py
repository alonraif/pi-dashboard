"""Set the password and the scan settings in the NetAlertX configuration file."""
import hashlib, ipaddress, json, os, re, subprocess, sys

path = sys.argv[1]
with open(path) as f: lines = f.read().splitlines()


def interface(net):
    """The network interface that has a direct connection to this network."""
    host = str(ipaddress.ip_network(net)[1])
    r = subprocess.run(["ip", "-j", "route", "get", host], capture_output=True, text=True)
    route = json.loads(r.stdout or "[]")
    if not route or route[0].get("gateway"):
        print("@@error This computer has no direct connection to %s." % net); sys.exit(1)
    if route[0]["dev"] == "lo":
        a = json.loads(subprocess.run(["ip", "-j", "addr"], capture_output=True, text=True).stdout)
        return next(i["ifname"] for i in a if any(x.get("local") == host for x in i["addr_info"]))
    return route[0]["dev"]


new = {}
try: zone = os.path.realpath("/etc/localtime").split("/zoneinfo/")[1]
except IndexError: zone = "Etc/UTC"
new["TIMEZONE"] = repr(zone)
if os.environ.get("V_PASSWORD"):
    new["SETPWD_enable_password"] = "True"
    new["SETPWD_password"] = repr(hashlib.sha256(os.environ["V_PASSWORD"].encode()).hexdigest())
on = os.environ["V_SCAN"] == "on"
new["ARPSCAN_RUN"] = repr("schedule" if on else "disabled")
if on: new["SCAN_SUBNETS"] = repr(["%s --interface=%s" % (n, interface(n)) for n in os.environ["V_SUBNETS"].split(",")])
lines = [l for l in lines if re.split(r"\s*=", l, maxsplit=1)[0] not in new] + ["%s=%s" % i for i in new.items()]
with open(path, "w") as f: f.write("\n".join(lines) + "\n")
