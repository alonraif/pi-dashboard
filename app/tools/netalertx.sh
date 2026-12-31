#!/bin/bash
. "$(dirname "$0")/lib.sh"
IMAGE=ghcr.io/netalertx/netalertx:latest
NAME=netalertx
CONF=$DATA/netalertx/config/app.conf

pull() { step "Download the latest NetAlertX"; pull_image $IMAGE; }

run() {
  step "Start NetAlertX"
  # The options come from the compose file of NetAlertX: a read-only container with few permissions.
  start_container $NAME --network host --read-only --cap-drop ALL --cap-add NET_ADMIN --cap-add NET_RAW \
    --cap-add NET_BIND_SERVICE --cap-add CHOWN --cap-add SETUID --cap-add SETGID \
    --tmpfs /tmp:mode=1700,uid=0,gid=0,rw,noexec,nosuid,nodev -v $DATA/netalertx:/data \
    -v /etc/localtime:/etc/localtime:ro --memory 512m --pids-limit 512 $IMAGE
  wait_http http://127.0.0.1:20211/index.php 600 || container_failed $NAME "NetAlertX does not start."
}

settings() {
  step "Save the settings"
  if [ ! -e $CONF ]; then
    install -d -m 0700 -o 20211 -g 20211 $DATA/netalertx $DATA/netalertx/config $DATA/netalertx/db
    docker run --rm --network none --entrypoint cat $IMAGE /app/back/app.conf > $CONF
  fi
  python3 -I "$APP/tools/netalertx-conf.py" $CONF
  chown 20211:20211 $CONF; chmod 0600 $CONF
}

case $1 in
  install) need_docker; pull; docker rm -f $NAME >/dev/null 2>&1 || true; keep_old $DATA/netalertx; settings; run ;;
  configure) docker stop $NAME >/dev/null; settings; run ;;
  update) need_docker; update_container $NAME $DATA/netalertx ;;
esac
