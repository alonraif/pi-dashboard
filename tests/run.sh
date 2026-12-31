#!/bin/bash
# Installs the dashboard in a Debian container with systemd and runs the tests. Needs Docker and Python 3.
#   tests/run.sh [TOOL...]
set -euo pipefail
cd "$(dirname "$0")/.."
docker build -q -t pi-dashboard-test tests >/dev/null
trap 'docker rm -fv pi-dashboard-test >/dev/null' EXIT
docker run -d --name pi-dashboard-test --privileged --cgroupns private --tmpfs /run --tmpfs /tmp -v /var/lib/docker -v /var/lib/containerd -v "$PWD:/src:ro" -p 127.0.0.1::80 pi-dashboard-test >/dev/null
for _ in $(seq 30); do docker exec pi-dashboard-test test -S /run/systemd/private && break; sleep 1; done
OUT=$(docker exec -e PI_DASHBOARD_SOURCE=/src pi-dashboard-test bash /src/install.sh)
CODE=$(sed -n 's/^Setup code: //p' <<<"$OUT")
python3 tests/api_test.py "http://$(docker port pi-dashboard-test 80 | head -1)" "$CODE" "$@"
