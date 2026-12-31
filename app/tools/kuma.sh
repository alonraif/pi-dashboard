#!/bin/bash
. "$(dirname "$0")/lib.sh"
IMAGE=louislam/uptime-kuma:2-slim   # "slim" has no Chromium and no MariaDB, so it is right for a small Pi.
NAME=uptime-kuma

pull() { step "Download the latest Uptime Kuma"; pull_image $IMAGE; }

run() {
  step "Start Uptime Kuma"
  install -d -m 0700 $DATA/kuma
  start_container $NAME -p 3001:3001 -v $DATA/kuma:/app/data -e UPTIME_KUMA_DB_TYPE=sqlite --memory 320m $IMAGE
  wait_http http://127.0.0.1:3001/ 600 || container_failed $NAME "Uptime Kuma does not start."
}

case $1 in
  install)
    need_docker; docker rm -f $NAME >/dev/null 2>&1 || true; keep_old $DATA/kuma; pull; run
    step "Create the user and the first checks"
    docker exec -i -e V_PASSWORD -e GATEWAY $NAME node - < "$APP/tools/kuma-setup.js" || container_failed $NAME "The user was not created." ;;
  configure)
    [ -n "${V_PASSWORD:-}" ] || exit 0
    step "Set the new password"
    docker exec -i -e V_PASSWORD $NAME node - < "$APP/tools/kuma-password.js" || fail "The password was not changed."
    docker restart $NAME >/dev/null
    wait_http http://127.0.0.1:3001/ 600 || container_failed $NAME "Uptime Kuma does not start." ;;
  update) need_docker; update_container $NAME $DATA/kuma ;;
esac
