#!/bin/bash
# Installs or updates the Pi dashboard.
#   curl -fsSL https://raw.githubusercontent.com/alonraif/pi-dashboard/main/install.sh | sudo bash
# Options, after "bash -s --":  --port 8080   --allow 10.0.0.0/24   --uninstall
set -euo pipefail

REPO=${PI_DASHBOARD_REPO:-alonraif/pi-dashboard}
REF=${PI_DASHBOARD_REF:-main}
SOURCE=${PI_DASHBOARD_SOURCE:-}      # A local folder with the code, for tests.
DEST=/opt/pi-dashboard
UNITS="pi-dashboard-firewall pi-dashboard-agent pi-dashboard-web"

say() { printf '\033[1m%s\033[0m\n' "$*"; }
die() { printf 'Error: %s\n' "$*" >&2; exit 1; }

port_free() { python3 -c 'import socket,sys; s=socket.socket(); s.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1); s.bind(("0.0.0.0",int(sys.argv[1])))' "$1" 2>/dev/null; }

uninstall() {
  systemctl disable --now pi-dashboard-web pi-dashboard-agent pi-dashboard-firewall 2>/dev/null || true
  for u in $UNITS; do rm -f "/etc/systemd/system/$u.service"; done
  systemctl daemon-reload
  rm -rf $DEST /etc/pi-dashboard /var/lib/pi-dashboard-web /usr/local/bin/pi-dashboard
  userdel pi-dashboard 2>/dev/null || true
  say "The dashboard is removed. The tools and their data in /var/lib/pi-dashboard stay on this computer."
}

main() {
  local port="" allow="" tmp first=yes
  while [ $# -gt 0 ]; do
    case $1 in
      --port) port=${2:-}; shift 2 || die "Write a port number after --port." ;;
      --allow) allow="$allow ${2:-}"; shift 2 || die "Write a network after --allow." ;;
      --uninstall) [ "$(id -u)" = 0 ] || die "Run this with sudo."; uninstall; return ;;
      *) die "Unknown option: $1" ;;
    esac
  done
  [ "$(id -u)" = 0 ] || die "Run this with sudo."
  [ -d /run/systemd/system ] && command -v apt-get >/dev/null || die "This needs a Debian or Ubuntu system with systemd, for example DietPi, Armbian or Raspberry Pi OS."
  case $(dpkg --print-architecture) in arm64|amd64) ;; *) die "This needs a 64-bit system (arm64 or amd64)." ;; esac
  [[ $port =~ ^[0-9]*$ ]] || die "The port is not a number."
  [ ! -e /run/pi-dashboard/busy ] || die "The dashboard installs a tool now. Try again when it is complete."
  [ ! -e /etc/pi-dashboard/config.json ] || first=no

  say "1/4  Install the necessary packages"
  local need=""
  for p in python3 curl ca-certificates nftables iproute2 tar; do dpkg -s $p >/dev/null 2>&1 || need="$need $p"; done
  if [ -n "$need" ]; then
    echo "     This can take some minutes on a slow memory card."
    export DEBIAN_FRONTEND=noninteractive
    apt-get -yq -o DPkg::Lock::Timeout=300 update >/dev/null
    # shellcheck disable=SC2086
    apt-get -yq -o DPkg::Lock::Timeout=300 install --no-install-recommends $need </dev/null >/dev/null
  fi
  python3 -c 'import sys; sys.exit(sys.version_info < (3, 11))' || die "This needs Python 3.11 or later (Debian 12, Ubuntu 24.04 or later)."

  say "2/4  Download the dashboard"
  tmp=$(mktemp -d); trap "rm -rf '$tmp'" EXIT
  if [ -n "$SOURCE" ]; then cp -r "$SOURCE/." "$tmp/"
  else curl -fsSL --proto '=https' --retry 4 "https://codeload.github.com/$REPO/tar.gz/$REF" | tar -xz -C "$tmp" --strip-components=1 --no-same-owner; fi
  [ -f "$tmp/app/agent.py" ] || die "The download is not complete. Try again."

  say "3/4  Install the services"
  id pi-dashboard >/dev/null 2>&1 || useradd --system --home-dir /nonexistent --no-create-home --shell /usr/sbin/nologin pi-dashboard
  if [ $first = yes ]; then
    if [ -z "$port" ]; then
      port=80
      port_free 80 || { port=8080; echo "     Port 80 is in use, so the dashboard uses port 8080."; }
    fi
    port_free "$port" || die "Port $port is in use. Select a different port with --port."
  fi
  PORT=$port ALLOW=$allow PYTHONPATH="$tmp/app" python3 -B - <<'PY'
import os, firewall
from common import load_config, save_config
c = load_config()
if os.environ["PORT"]: c["port"] = int(os.environ["PORT"])
if os.environ["ALLOW"].split(): c["allowed"] = "auto" if os.environ["ALLOW"].split() == ["auto"] else firewall.parse(os.environ["ALLOW"].split())
save_config(c)
PY
  rm -rf $DEST.new; install -d -m 0755 $DEST.new
  cp -r "$tmp/app" "$tmp/install.sh" $DEST.new/
  chown -R root:root $DEST.new; chmod -R u=rwX,go=rX $DEST.new
  rm -rf $DEST.old; [ ! -e $DEST ] || mv $DEST $DEST.old
  mv $DEST.new $DEST; rm -rf $DEST.old
  for u in $UNITS; do install -m 0644 "$tmp/systemd/$u.service" "/etc/systemd/system/$u.service"; done
  printf '#!/bin/sh\nexec /usr/bin/python3 -B /opt/pi-dashboard/app/cli.py "$@"\n' > /usr/local/bin/pi-dashboard
  chmod 0755 /usr/local/bin/pi-dashboard
  systemctl daemon-reload
  systemctl enable -q $UNITS
  systemctl restart $UNITS

  say "4/4  Start the dashboard"
  port=$(python3 -c 'import json; print(json.load(open("/etc/pi-dashboard/config.json"))["port"])')
  for _ in $(seq 30); do
    if curl -fsS -o /dev/null --max-time 3 "http://127.0.0.1:$port/api/session" 2>/dev/null && [ -S /run/pi-dashboard/agent.sock ]; then
      if [ -e /var/lib/pi-dashboard-web/auth.json ]; then say "The dashboard is up to date."; else pi-dashboard reset-password; fi
      return
    fi
    sleep 1
  done
  journalctl -u pi-dashboard-agent -u pi-dashboard-web -n 20 --no-pager || true
  die "The dashboard does not start. The lines above show the cause."
}

# All code is in functions, so a download that stops in the middle does nothing.
main "$@"
