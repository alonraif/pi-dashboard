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
  for _ in $(seq 30); do
    if journalctl -u twingate-connector --since "$since" -o cat 2>/dev/null | grep -q '^State: Online'; then return 0; fi
    sleep 2
  done
  fail "The Connector runs, but it is not online. Examine the network name, and generate new tokens in the Admin Console."
}

case $1 in
  install) packages; configure ;;
  configure) configure ;;
  update) packages; step "Restart the Connector"; systemctl try-restart twingate-connector ;;
esac
