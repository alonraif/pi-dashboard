"""The command "pi-dashboard". Run it with sudo."""
import getpass, os, pwd, secrets, subprocess, sys, time
import catalog, firewall
from common import VERSION, WEB_STATE, WEB_USER, ask_agent, load_config, write_atomic

HELP = """Use: sudo pi-dashboard COMMAND

  status                   Show the tools and their state
  reset-password           Show a new setup code, to set a new dashboard password
  install TOOL             Install a tool from the terminal
  configure TOOL           Change the settings of a tool
  update-tool TOOL         Install the latest version of a tool
  allow auto               Allow the networks that this computer is connected to
  allow NETWORK...         Allow only these networks, for example 10.0.0.0/24
  update                   Install the latest version of the dashboard
  uninstall                Remove the dashboard. The tools and their data stay.

Tools: """ + ", ".join(catalog.TOOLS)


def ask(q):
    try: out = ask_agent(q)
    except OSError: sys.exit("The install service does not answer. Read its log with: sudo journalctl -u pi-dashboard-agent")
    if "error" in out and not out.get("confirm"): sys.exit("\n".join([out["error"]] + ["  %s: %s" % i for i in out.get("fields", {}).items()]))
    return out


def new_code():
    code = "".join(secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(8))
    path = WEB_STATE + "/setup-code"; user = pwd.getpwnam(WEB_USER)
    os.makedirs(WEB_STATE, mode=0o700, exist_ok=True); os.chown(WEB_STATE, user.pw_uid, user.pw_gid)
    write_atomic(path, code[:4] + "-" + code[4:] + "\n"); os.chown(path, user.pw_uid, user.pw_gid)
    return code[:4] + "-" + code[4:]


def show_code():
    port = load_config()["port"]; end = "/" if port == 80 else ":%d/" % port
    print("\nOpen the dashboard in a browser on the same network:")
    for net in firewall.connected():
        if ":" in net: continue
        for a in local_addresses():
            if firewall.ipaddress.ip_address(a) in firewall.ipaddress.ip_network(net): print("  http://%s%s" % (a, end))
    print("\nSetup code: %s\nThe page asks for this code when you set the password.\n" % new_code())


def local_addresses():
    out = subprocess.run(["hostname", "-I"], capture_output=True, text=True).stdout.split()
    return [a for a in out if ":" not in a]


def run_tool(action, tool):
    if tool not in catalog.TOOLS: sys.exit("Unknown tool. The tools are: " + ", ".join(catalog.TOOLS))
    values = {}
    if action != "update":
        now = ask({"op": "status"})["tools"][tool]
        if now["note"]: print(now["note"])
        for f in now["fields"]:
            old = now["values"].get(f["id"]) or f.get("default", "")
            if f["type"] == "select":
                print("%s:" % f["label"]); [print("  %d. %s" % (i + 1, c[1])) for i, c in enumerate(f["choices"])]
                n = input("Number [%s]: " % next(c[1] for c in f["choices"] if c[0] == old))
                values[f["id"]] = f["choices"][int(n) - 1][0] if n.isdigit() and 0 < int(n) <= len(f["choices"]) else old
            elif f["type"] == "password":
                values[f["id"]] = getpass.getpass("%s (hidden%s): " % (f["label"], "" if action == "install" else ", empty to keep it"))
            else: values[f["id"]] = input("%s%s: " % (f["label"], " [%s]" % old if old else "")) or old
    q = {"op": "start", "tool": tool, "action": action, "values": values}
    out = ask(q)
    if out.get("confirm"):
        print(out["error"])
        if input("Type yes to continue: ") != "yes": return
        q["confirmed"] = True; ask(q)
    shown = 0
    while True:
        job = ask({"op": "job"})["job"]
        for s in job["steps"][shown:]: print("- " + s, flush=True)
        shown = len(job["steps"])
        if job["state"] != "running": break
        time.sleep(1)
    if job["state"] == "failed": sys.exit("\n".join(job["log"][-15:] + ["", job["error"]]))
    print("Complete.")


def main(args):
    if not args or args[0] in ("-h", "--help", "help"): return print(HELP)
    if args[0] == "version": return print(VERSION)
    if os.geteuid(): sys.exit("Run this command with sudo.")
    cmd, rest = args[0], args[1:]
    if cmd == "status":
        for t in ask({"op": "status"})["tools"].values():
            print("%-20s %-9s %s" % (t["name"], t.get("version") or "", t["state"][1] if t["installed"] else "Not installed"))
    elif cmd == "reset-password": show_code()
    elif cmd in ("install", "configure", "update-tool") and len(rest) == 1: run_tool(cmd.replace("update-tool", "update"), rest[0])
    elif cmd == "allow" and rest: print("Allowed networks: %s" % ask({"op": "network", "allowed": "auto" if rest == ["auto"] else rest})["allowed"])
    elif cmd == "update": os.execv("/bin/bash", ["bash", "/opt/pi-dashboard/install.sh"])
    elif cmd == "uninstall":
        print("This removes the dashboard and its network rules. The tools stay, and other networks can then open their pages.")
        if input("Type yes to continue: ") != "yes": return
        os.execv("/bin/bash", ["bash", "/opt/pi-dashboard/install.sh", "--uninstall"])
    else: sys.exit(HELP)


if __name__ == "__main__":
    try: main(sys.argv[1:])
    except (KeyboardInterrupt, EOFError): sys.exit("\nStopped.")
