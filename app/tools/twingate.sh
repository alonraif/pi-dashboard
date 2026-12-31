#!/bin/bash
. "$(dirname "$0")/lib.sh"
CONF=/etc/twingate/connector.conf

packages() {
  step "Add the Twingate package repository"
  local key=/usr/share/keyrings/twingate-connector-keyring.gpg
  "${APT[@]}" update
  command -v gpg >/dev/null || "${APT[@]}" install --no-install-recommends gpg
  fetch https://packages.twingate.com/apt/gpg.key | gpg --dearmor --yes -o $key
  chmod 0644 $key
  echo "deb [signed-by=$key] https://packages.twingate.com/apt/ /" > /etc/apt/sources.list.d/twingate.list
  step "Install the latest Twingate Connector"
  "${APT[@]}" update
  "${APT[@]}" install twingate-connector
}

old() { [ ! -e $CONF ] || sed -n "s/^$1=//p" $CONF | tail -1; }

configure() {
  step "Save the settings"
  local n=${V_NETWORK:-$(old TWINGATE_NETWORK)} a=${V_ACCESS:-} r=${V_REFRESH:-}
  [ -n "$a" ] || [ -z "$r" ] || fail "Enter the 2 tokens together."
  [ -n "$r" ] || [ -z "$a" ] || fail "Enter the 2 tokens together."
  a=${a:-$(old TWINGATE_ACCESS_TOKEN)}; r=${r:-$(old TWINGATE_REFRESH_TOKEN)}
  [ -n "$n" ] && [ -n "$a" ] && [ -n "$r" ] || fail "The network name and the 2 tokens are necessary."
  install -d -m 0700 /etc/twingate
  (umask 077; printf 'TWINGATE_NETWORK=%s\nTWINGATE_ACCESS_TOKEN=%s\nTWINGATE_REFRESH_TOKEN=%s\n' "$n" "$a" "$r" > $CONF.new)
  mv $CONF.new $CONF
  step "Start the Connector and wait for the connection"
  local since; since=$(date '+%Y-%m-%d %H:%M:%S')
  systemctl enable twingate-connector
  systemctl restart twingate-connector
  wait_online "$since" || fail "The Connector runs, but it is not online. Examine the network name, and generate new tokens in the Admin Console."
}

wait_online() {  # wait_online SINCE
  for _ in $(seq 30); do
    if journalctl -u twingate-connector --since "$1" -o cat 2>/dev/null | grep -q '^State: Online'; then return 0; fi
    sleep 2
  done
  return 1
}

restart() {
  step "Restart the Connector and wait for the connection"
  local since; since=$(date '+%Y-%m-%d %H:%M:%S')
  systemctl try-restart twingate-connector
  if [ $ONLINE = no ]; then return 0; fi      # It was not online before, so do not wait for it.
  wait_online "$since"
}

update() {
  local old new
  old=$(dpkg-query -W -f '${Version}' twingate-connector); ONLINE=no
  if [[ $(journalctl -u twingate-connector -g '^State:' -n 1 -o cat 2>/dev/null || true) == 'State: Online'* ]]; then ONLINE=yes; fi
  if [ -n "${AUTO:-}" ]; then
    step "Look for a new version"
    "${APT[@]}" update
    new=$(apt-cache policy twingate-connector | sed -n 's/^ *Candidate: //p')
    if [ "$old" = "$new" ]; then same_version; fi
  fi
  packages
  attempt restart
  if [ $CODE != 0 ]; then
    step "Return to the old version"
    "${APT[@]}" install --allow-downgrades "twingate-connector=$old" || fail "The new version is not online, and the old version is not available."
    attempt restart
    [ $CODE = 0 ] || fail "The Connector is not online with the new version or with the old version."
    fail "The new version is not online. The old version runs again."
  fi
}

case $1 in
  install) packages; configure ;;
  configure) configure ;;
  update) update ;;
esac
