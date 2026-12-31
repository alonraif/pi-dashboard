# shellcheck shell=bash disable=SC2034
# Functions that all tool scripts use. The agent runs the scripts as root and gives the values as V_... variables.
set -Eeuo pipefail
umask 022
export DEBIAN_FRONTEND=noninteractive LC_ALL=C.UTF-8
DATA=/var/lib/pi-dashboard/data
APP=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)

step() { echo "@@step $*"; }
fail() { echo "@@error $*"; exit 1; }
trap 'echo "The command on line $LINENO stopped with an error: ${BASH_COMMAND%% *}"' ERR

APT=(apt-get -yq -o DPkg::Lock::Timeout=300 -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold)
fetch() { curl -fsSL --proto '=https' --retry 4 --retry-delay 3 --connect-timeout 20 "$@"; }

# wait_http URL SECONDS: wait until a local web page answers.
wait_http() {
  local end=$((SECONDS + $2))
  until curl -fsS -o /dev/null --max-time 5 "$1" 2>/dev/null; do
    [ $SECONDS -lt $end ] || return 1
    sleep 2
  done
}

need_docker() {
  if ! command -v docker >/dev/null; then
    step "Install Docker"
    local os codename
    os=$(. /etc/os-release; echo "$ID"); codename=$(. /etc/os-release; echo "$VERSION_CODENAME")
    case $os in debian|ubuntu) ;; raspbian) os=debian ;; *) fail "Docker cannot be installed on this system: $os" ;; esac
    install -d -m 0755 /etc/apt/keyrings
    fetch "https://download.docker.com/linux/$os/gpg" -o /etc/apt/keyrings/docker.asc
    chmod 0644 /etc/apt/keyrings/docker.asc
    echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/$os $codename stable" > /etc/apt/sources.list.d/docker.list
    "${APT[@]}" update
    "${APT[@]}" install --no-install-recommends docker-ce docker-ce-cli containerd.io
  fi
  systemctl enable --now docker
  # Give the downloads a low disk priority, so that the other tools stay online. Not all kernels support this.
  for unit in docker containerd; do systemctl set-property --runtime $unit.service IOWeight=10 CPUWeight=20 2>/dev/null || true; done
  docker info >/dev/null || fail "Docker does not start. Read the Docker log with: journalctl -u docker"
}

# pull_image IMAGE: a registry can refuse a request for a short time, so try again.
pull_image() {
  local n
  for n in 5 15 30 60; do
    if docker pull "$1"; then return 0; fi
    echo "The download stopped. The next attempt starts in $n seconds."
    sleep $n
  done
  docker pull "$1" || fail "The download does not work. Examine the internet connection, and try again later."
}

# start_container NAME [docker run options] IMAGE: replace the container. The data stays in its folder.
start_container() {
  local name=$1; shift
  docker rm -f "$name" >/dev/null 2>&1 || true
  docker run -d --name "$name" --restart unless-stopped --label pi-dashboard=1 \
    --log-opt max-size=5m --log-opt max-file=2 "$@" >/dev/null
}

# keep_old FOLDER: move the data of an earlier installation, so that the new one starts empty.
keep_old() { [ ! -e "$1" ] || mv "$1" "$1.old.$(date +%s)"; }

container_failed() {
  docker logs --tail 25 "$1" 2>&1 || true
  fail "$2"
}
