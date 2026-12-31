#!/bin/bash
# Installs the dashboard in a Debian container with systemd and runs the tests. Needs Docker and Python 3.
#   tests/run.sh [TOOL...]     Set BASE for a different system, for example BASE=ubuntu:24.04
set -euo pipefail
cd "$(dirname "$0")/.."; NAME=pi-dashboard-test-$$
docker build -q --build-arg BASE="${BASE:-debian:13-slim}" -t pi-dashboard-test tests >/dev/null
trap 'docker rm -fv $NAME >/dev/null' EXIT
docker run -d --name $NAME --privileged --cgroupns private --tmpfs /run --tmpfs /tmp -v /var/lib/docker -v /var/lib/containerd -v "$PWD:/src:ro" -p 127.0.0.1::80 pi-dashboard-test >/dev/null
for _ in $(seq 30); do docker exec $NAME test -S /run/systemd/private && break; sleep 1; done
OUT=$(docker exec -e PI_DASHBOARD_SOURCE=/src $NAME bash /src/install.sh)
CODE=$(sed -n 's/^Setup code: //p' <<<"$OUT")
for f in "" app.js scene.js style.css; do curl -fsS -o /dev/null "http://$(docker port $NAME 80 | head -1)/$f"; done; echo "ok   the files of the page"
python3 tests/api_test.py "http://$(docker port $NAME 80 | head -1)" "$CODE" "$@"
