#!/bin/bash
# Tests the updates of the dashboard and of the tools in a Debian container, with a local server in place of GitHub. Needs Docker.
#   tests/update_test.sh     Set BASE for a different system, for example BASE=ubuntu:24.04
set -euo pipefail
cd "$(dirname "$0")/.."; NAME=pi-dashboard-update-$$
docker build -q --build-arg BASE="${BASE:-debian:13-slim}" -t pi-dashboard-test tests >/dev/null
trap 'docker rm -fv $NAME >/dev/null' EXIT
docker run -d --name $NAME --privileged --cgroupns private --tmpfs /run --tmpfs /tmp -v /var/lib/docker -v /var/lib/containerd -v "$PWD:/src:ro" pi-dashboard-test >/dev/null
for _ in $(seq 30); do docker exec $NAME test -S /run/systemd/private && break; sleep 1; done
docker exec -i $NAME bash -s <<'IN'
set -euo pipefail
NOW=$(sed -n 's/^VERSION = "\(.*\)"/\1/p' /src/app/common.py)
ask() { PYTHONPATH=/opt/pi-dashboard/app python3 -B -c 'import json, sys; from common import ask_agent; print(json.dumps(ask_agent(json.loads(sys.argv[1]), 60)))' "$1"; }
get() { python3 -c 'import json, sys; d = json.load(sys.stdin); print(eval(sys.argv[1]))' "$1"; }
check() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "BAD  $1: $2, not $3"; journalctl -u pi-dashboard-update -u pi-dashboard-agent -n 40 --no-pager; exit 1; fi; }
publish() { echo "{\"tag_name\": \"v$1\"}" > /srv/fake/latest; }
make() {  # make VERSION [broken]
  rm -rf /srv/build; mkdir -p /srv/build; cp -r /src "/srv/build/pi-dashboard-$1"
  sed -i "s/^VERSION = .*/VERSION = \"$1\"/" "/srv/build/pi-dashboard-$1/app/common.py"
  [ -z "${2:-}" ] || echo 'raise SystemExit("broken")' > "/srv/build/pi-dashboard-$1/app/web.py"
  tar -czf "/srv/fake/v$1" -C /srv/build "pi-dashboard-$1"
}
wait_update() { for _ in $(seq 120); do sleep 2; s=$(ask '{"op":"status"}' 2>/dev/null | get 'd["updates"]["run"]["state"]' 2>/dev/null || true); [ "$s" = running ] || [ -z "$s" ] || return 0; done; }

mkdir -p /srv/fake /etc/systemd/system/pi-dashboard-agent.service.d
printf '[Service]\nEnvironment=PI_DASHBOARD_API=http://127.0.0.1:9000/latest PI_DASHBOARD_ARCHIVE=http://127.0.0.1:9000/v\n' > /etc/systemd/system/pi-dashboard-agent.service.d/test.conf
PI_DASHBOARD_SOURCE=/src bash /src/install.sh >/dev/null
systemd-run -q --unit=fake python3 -m http.server 9000 --bind 127.0.0.1 --directory /srv/fake
sleep 2

check "no release: the check fails" "$(ask '{"op":"check"}' | get 'bool(d["updates"]["error"]), d["updates"]["available"]')" "(True, False)"
publish "$NOW"; check "the same version" "$(ask '{"op":"check"}' | get 'd["updates"]["error"], d["updates"]["available"]')" "(None, False)"
check "no update without a new version" "$(ask '{"op":"update"}' | get '"error" in d')" True
echo '{"tag_name": "v9.9.9; id"}' > /srv/fake/latest; check "a bad version is refused" "$(ask '{"op":"check"}' | get 'bool(d["updates"]["error"]), d["updates"]["available"]')" "(True, False)"
check "the options accept only yes or no" "$(ask '{"op":"automatic","dashboard":"x","tools":true}' | get '"error" in d')" True
check "the options" "$(ask '{"op":"automatic","dashboard":true,"tools":false}' | get 'd["updates"]["auto_dashboard"], d["updates"]["auto_tools"]')" "(True, False)"

make 9.0.0; publish 9.0.0; ask '{"op":"check"}' >/dev/null
echo secret > /var/lib/pi-dashboard-web/auth.json; cp /etc/pi-dashboard/config.json /root/before
ask '{"op":"update"}' >/dev/null
check "no tool task during the update" "$(ask '{"op":"start","tool":"kuma","action":"install","values":{}}' 2>/dev/null | get '"error" in d')" True
wait_update
check "a good update" "$(ask '{"op":"status"}' | get 'd["version"], d["updates"]["run"]["state"]')" "('9.0.0', 'done')"
check "the settings and the password stay" "$(cmp /root/before /etc/pi-dashboard/config.json && cat /var/lib/pi-dashboard-web/auth.json)" secret

make 9.0.1 broken; publish 9.0.1; ask '{"op":"check"}' >/dev/null; ask '{"op":"update"}' >/dev/null; wait_update
check "a broken update returns to the old version" "$(ask '{"op":"status"}' | get 'd["version"], d["updates"]["run"]["state"], d["updates"]["run"]["error"]')" "('9.0.0', 'failed', 'Version 9.0.1 did not start. Version 9.0.0 runs again.')"
check "the page answers" "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1/api/session)" 200
publish 9.0.2; ask '{"op":"check"}' >/dev/null; ask '{"op":"update"}' >/dev/null; wait_update
check "a failed download" "$(ask '{"op":"status"}' | get 'd["version"], d["updates"]["run"]["error"]')" "('9.0.0', 'The download did not work. Nothing was changed.')"

# Tools
job() { ask "$1" | get 'd.get("error")'; for _ in $(seq 300); do sleep 2; [ "$(ask '{"op":"job"}' | get 'd["job"]["state"]')" = running ] || break; done; }
job '{"op":"start","tool":"kuma","action":"install","values":{"password":"test-Only-1234"}}' >/dev/null
job '{"op":"start","tool":"adguard","action":"install","values":{"password":"test-Only-1234"}}' >/dev/null
export APP=/opt/pi-dashboard/app
OUT=$(AUTO=1 bash $APP/tools/kuma.sh update 2>&1); check "Uptime Kuma: no new version, no change" "$(grep -c '^@@same' <<<"$OUT")" 1
OUT=$(AUTO=1 bash $APP/tools/adguard.sh update 2>&1); check "AdGuard Home: no new version, no change" "$(grep -c '^@@same' <<<"$OUT")" 1
echo keep > /var/lib/pi-dashboard/data/kuma/marker
cp $APP/tools/kuma.sh /root/kuma.sh      # A new image that stops immediately.
sed -i 's#^pull() .*#pull() { printf "FROM $IMAGE\\nCMD [\\"false\\"]\\n" | docker build -q -t broken - >/dev/null; IMAGE=broken; }#; s#120#20#g; s#600#20#g' $APP/tools/kuma.sh
OUT=$(bash $APP/tools/kuma.sh update 2>&1 || true)
check "Uptime Kuma: a broken version returns to the old version" "$(grep -c '^@@error The new version does not start. The old version runs again' <<<"$OUT")" 1
check "Uptime Kuma: the page answers and the data stay" "$(curl -sL -o /dev/null -w '%{http_code}' http://127.0.0.1:3001/) $(cat /var/lib/pi-dashboard/data/kuma/marker)" "200 keep"
cp /root/kuma.sh $APP/tools/kuma.sh
sed -i 's#^    download$#    TMP=$(mktemp -d); mkdir $TMP/AdGuardHome; printf "\#!/bin/sh\\nexit 1\\n" > $TMP/AdGuardHome/AdGuardHome#' $APP/tools/adguard.sh
OUT=$(bash $APP/tools/adguard.sh update 2>&1 || true)
check "AdGuard Home: a broken version returns to the old version" "$(grep -c '^@@error The new version gives no DNS answer. The old version runs again' <<<"$OUT")" 1
check "AdGuard Home answers" "$(python3 -I $APP/dnsprobe.py doubleclick.net | grep -c 0.0.0.0)" 1
IN
