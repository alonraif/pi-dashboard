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

# same_version: an automatic update stops here if there is no new version.
same_version() { step "This is the latest version"; echo "@@same"; exit 0; }

# attempt COMMAND: run it in a subshell and put its result in CODE, so that this script can return to the old version.
attempt() { set +e; (set -e; "$@"); CODE=$?; set -e; }

# update_container NAME FOLDER: uses the functions "pull" and "run" of the tool.
update_container() {
  local name=$1 dir=$2 old new previous=pi-dashboard-previous/$1:latest
  old=$(docker inspect -f '{{.Image}}' "$name")
  pull
  new=$(docker image inspect -f '{{.Id}}' "$IMAGE")
  if [ -n "${AUTO:-}" ] && [ "$old" = "$new" ]; then same_version; fi
  [ "$(df --output=avail -k "$dir" | tail -1)" -gt "$(($(du -sk "$dir" | cut -f1) + 200000))" ] || fail "There is not sufficient free storage for a copy of the data. Nothing was changed."
  step "Save a copy of the data"
  docker tag "$old" "$previous"
  docker stop -t 30 "$name" >/dev/null
  rm -rf "$dir.previous"; cp -a "$dir" "$dir.previous"
  step "Start the new version"
  attempt run
  if [ $CODE != 0 ]; then
    step "Return to the old version"
    docker rm -f "$name" >/dev/null 2>&1 || true
    rm -rf "$dir"; mv "$dir.previous" "$dir"
    IMAGE=$previous
    attempt run
    [ $CODE = 0 ] || fail "The new version does not start, and the old version also has a problem."
    fail "The new version does not start. The old version runs again with your data."
  fi
  rm -rf "$dir.previous"
  docker image rm "$previous" >/dev/null 2>&1 || true
  [ "$old" = "$new" ] || docker image rm "$old" >/dev/null 2>&1 || true
}

# keep_old FOLDER: move the data of an earlier installation, so that the new one starts empty.
keep_old() { [ ! -e "$1" ] || mv "$1" "$1.old.$(date +%s)"; }

container_failed() {
  docker logs --tail 25 "$1" 2>&1 || true
  fail "$2"
}
