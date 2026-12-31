#!/bin/bash
# Installs a new version of the dashboard, and returns to the old version if the new one does not start.
# The agent starts it as its own service:  selfupdate.sh OLD_VERSION NEW_VERSION START_TIME
# All code is in a function, because the update replaces this file.
main() {
  set -uo pipefail
  umask 077
  OLD=$1 NEW=$2 STARTED=$3
  DEST=/opt/pi-dashboard; STATE=/var/lib/pi-dashboard; KEEP=$STATE/previous; UNITS="pi-dashboard-firewall pi-dashboard-agent pi-dashboard-web"
  [[ $NEW =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || exit 1
  ARCHIVE=${PI_DASHBOARD_ARCHIVE:-https://codeload.github.com/alonraif/pi-dashboard/tar.gz/refs/tags/v}
  TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT

  curl -fsSL --retry 4 --connect-timeout 20 --max-time 600 "$ARCHIVE$NEW" | tar -xz -C "$TMP" --strip-components=1 --no-same-owner \
    && [ -f "$TMP/install.sh" ] && grep -qxF "VERSION = \"$NEW\"" "$TMP/app/common.py" \
    || { result failed "The download did not work. Nothing was changed."; exit 1; }

  rm -rf $KEEP; mkdir -p $KEEP/units
  cp -a $DEST $KEEP/dashboard && cp -a /etc/pi-dashboard/config.json $KEEP/ || { result failed "The copy of the old version did not work. Nothing was changed."; exit 1; }
  for u in $UNITS; do cp -a /etc/systemd/system/$u.service $KEEP/units/; done

  PI_DASHBOARD_SOURCE=$TMP timeout 900 bash "$TMP/install.sh" </dev/null 2>&1 | grep -v "Setup code"
  if healthy "$NEW"; then result done; exit 0; fi

  echo "The new version does not work. Return to version $OLD."
  systemctl stop $UNITS
  rm -rf $DEST; cp -a $KEEP/dashboard $DEST; cp -a $KEEP/config.json /etc/pi-dashboard/config.json
  for u in $UNITS; do cp -a $KEEP/units/$u.service /etc/systemd/system/; done
  systemctl daemon-reload; systemctl reset-failed $UNITS 2>/dev/null; systemctl restart $UNITS
  if healthy "$OLD"; then result failed "Version $NEW did not start. Version $OLD runs again."
  else result failed "Version $NEW did not start, and version $OLD also has a problem."; fi
}

healthy() {  # healthy VERSION: the page answers, and the agent has this version.
  local port n
  port=$(python3 -I -c 'import json; print(json.load(open("/etc/pi-dashboard/config.json"))["port"])')
  for n in $(seq 45); do
    if curl -fsS -o /dev/null --max-time 5 "http://127.0.0.1:$port/api/session" 2>/dev/null && ! systemctl is-active $UNITS | grep -qvx active &&
      [ "$(PYTHONPATH=$DEST/app python3 -B -c 'from common import ask_agent; print(ask_agent({"op": "status"})["version"])' 2>/dev/null)" = "$1" ]; then return 0; fi
    sleep 2
  done
  return 1
}

result() {
  python3 -I -c 'import json, sys, time; print(json.dumps({"state": sys.argv[1], "error": sys.argv[2] or None, "started": int(sys.argv[3]), "ended": int(time.time())}))' \
    "$1" "${2:-}" "$STARTED" > $STATE/update-result.json.new
  mv $STATE/update-result.json.new $STATE/update-result.json
  echo "Update to version $NEW: $1. ${2:-}"
}

main "$@"; exit
