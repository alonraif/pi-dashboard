#!/bin/bash
. "$(dirname "$0")/lib.sh"
IMAGE=lscr.io/linuxserver/speedtest-tracker:latest
NAME=speedtest-tracker
ENVF=$DATA/speedtest.env

pull() { step "Download the latest Speedtest Tracker"; pull_image $IMAGE; }

# run [docker run options]: ADMIN_PASSWORD is only given for the first start, when the program creates its user.
run() {
  install -d -m 0700 $DATA/speedtest
  start_container $NAME -p 8765:80 -v $DATA/speedtest:/config --env-file $ENVF --memory 400m "$@" $IMAGE
  wait_http http://127.0.0.1:8765/api/healthcheck 600 || container_failed $NAME "Speedtest Tracker does not start."
}

settings() {
  local ZONE; ZONE=$(realpath /etc/localtime 2>/dev/null | sed -n 's#.*/zoneinfo/##p'); ZONE=${ZONE:-Etc/UTC}
  local key; key=$([ ! -e $ENVF ] || sed -n 's/^APP_KEY=//p' $ENVF)
  (umask 077; cat > $ENVF.new <<EOF
PUID=1000
PGID=1000
TZ=$ZONE
DISPLAY_TIMEZONE=$ZONE
DB_CONNECTION=sqlite
APP_KEY=${key:-base64:$(head -c 32 /dev/urandom | base64)}
SPEEDTEST_SCHEDULE=$V_SCHEDULE
PRUNE_RESULTS_OLDER_THAN=365
EOF
  )
  mv $ENVF.new $ENVF
}

# php_task [docker exec options]
php_task() { docker exec -i -u abc "$@" $NAME php < "$APP/tools/speedtest.php"; }

case $1 in
  install)
    need_docker; pull; docker rm -f $NAME >/dev/null 2>&1 || true; keep_old $DATA/speedtest; settings
    export ADMIN_NAME=Admin ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD=$V_PASSWORD
    step "Start Speedtest Tracker and create the account"
    run -e ADMIN_NAME -e ADMIN_EMAIL -e ADMIN_PASSWORD
    unset ADMIN_PASSWORD
    step "Start Speedtest Tracker again, without the password in its settings"
    run   # Start again without the password in the container settings.
    step "Start the first speed test"
    php_task ||
      echo "The first test did not start. The schedule starts the next test." ;;
  configure)
    settings; step "Start Speedtest Tracker again"; run
    if [ -n "${V_PASSWORD:-}" ]; then step "Set the new password"; php_task -e V_PASSWORD || fail "The password was not changed."; fi ;;
  update) need_docker; pull; step "Start the new version"; run ;;
esac
