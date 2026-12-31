#!/bin/bash
. "$(dirname "$0")/lib.sh"
DIR=/opt/AdGuardHome

download() {
  step "Download the latest AdGuard Home release"
  local arch file base=https://github.com/AdguardTeam/AdGuardHome/releases/latest/download
  arch=$(dpkg --print-architecture); file=AdGuardHome_linux_$arch.tar.gz
  TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
  fetch "$base/$file" -o "$TMP/$file"
  fetch "$base/checksums.txt" -o "$TMP/checksums.txt"
  step "Check the download"
  (cd "$TMP" && sed 's#\./##' checksums.txt | grep " $file\$" | sha256sum -c -) || fail "The checksum of the download is wrong. Try again."
  tar -xzf "$TMP/$file" -C "$TMP" --no-same-owner
}

# Ubuntu keeps port 53 for its local DNS service.
free_dns_port() {
  if systemctl is-active -q systemd-resolved && grep -q 127.0.0.53 /etc/resolv.conf; then
    install -d /etc/systemd/resolved.conf.d
    printf '[Resolve]\nDNSStubListener=no\n' > /etc/systemd/resolved.conf.d/pi-dashboard.conf
    ln -sf /run/systemd/resolve/resolv.conf /etc/resolv.conf
    systemctl restart systemd-resolved
  fi
}

find_dir() {  # An installation from another program can be in another folder.
  local pid; pid=$(systemctl show -p MainPID --value adguardhome 2>/dev/null || echo 0)
  [ "${pid:-0}" = 0 ] || DIR=$(dirname "$(readlink /proc/$pid/exe)")
}

check_dns() {
  for _ in $(seq 20); do
    if python3 -I "$APP/dnsprobe.py" example.com; then return 0; fi
    sleep 2
  done
  journalctl -u adguardhome -n 20 --no-pager -o cat || true
  fail "AdGuard Home runs, but it gives no DNS answer."
}

# replace FILE: the DNS server stops only for the time of this copy.
replace() {
  install -m 0755 -o adguardhome -g adguardhome "$1" $DIR/AdGuardHome.new
  systemctl stop adguardhome
  mv -f $DIR/AdGuardHome.new $DIR/AdGuardHome
  systemctl reset-failed adguardhome 2>/dev/null || true
  systemctl start adguardhome
  step "Test the DNS answers"
  check_dns
}

case $1 in
  install)
    download
    step "Install AdGuard Home"
    id adguardhome >/dev/null 2>&1 || useradd --system --home-dir $DIR --shell /usr/sbin/nologin adguardhome
    systemctl stop adguardhome 2>/dev/null || true
    install -d -m 0700 $DIR
    keep_old $DIR/AdGuardHome.yaml
    install -m 0755 "$TMP/AdGuardHome/AdGuardHome" $DIR/AdGuardHome
    chown -R adguardhome: $DIR
    free_dns_port
    install -m 0644 "$APP/tools/adguardhome.service" /etc/systemd/system/adguardhome.service
    systemctl daemon-reload
    systemctl enable adguardhome
    systemctl restart adguardhome
    step "Set the ports and the password"
    wait_http http://127.0.0.1:3000/install.html 60 || fail "AdGuard Home does not start."
    python3 -I -c 'import json,os; print(json.dumps({"web":{"ip":"0.0.0.0","port":8083},"dns":{"ip":"0.0.0.0","port":53},"username":"admin","password":os.environ["V_PASSWORD"]}))' |
      curl -fsS --max-time 60 -H 'Content-Type: application/json' --data-binary @- http://127.0.0.1:3000/control/install/configure
    wait_http http://127.0.0.1:8083/login.html 60 || fail "The AdGuard Home page does not open."
    # Write requests to the disk early, so that the dashboard shows them. Remove the limit for each device.
    systemctl stop adguardhome
    sed -i -E 's/^( +size_memory:).*/\1 20/; s/^( +ratelimit:).*/\1 0/' $DIR/AdGuardHome.yaml
    systemctl start adguardhome
    step "Test the DNS answers"
    check_dns
    for _ in $(seq 30); do      # The block lists load a short time after the start.
      [[ $(python3 -I "$APP/dnsprobe.py" doubleclick.net || true) != *' 0.0.0.0' ]] || break
      sleep 2
    done ;;
  configure)
    [ -n "${V_PASSWORD:-}" ] || exit 0
    step "Set the new password"
    find_dir
    command -v htpasswd >/dev/null || { "${APT[@]}" update; "${APT[@]}" install --no-install-recommends apache2-utils; }
    H=$(printf %s "$V_PASSWORD" | htpasswd -niBC 10 '' | tr -d ':\n' | sed 's/^\$2y/$2a/')
    [[ $H == '$2a$10$'* && ${#H} = 60 ]] || fail "The password hash is not valid. Nothing was changed."
    [ "$(grep -cE '^ +password:' "$DIR/AdGuardHome.yaml")" = 1 ] || fail "The configuration has more than 1 user. Change the password in its file."
    systemctl stop adguardhome
    sed -i -E "s#^( +password:).*#\1 $H#" "$DIR/AdGuardHome.yaml"
    systemctl start adguardhome
    step "Test the DNS answers"
    check_dns ;;
  update)
    if [ -n "${AUTO:-}" ]; then
      step "Look for a new version"
      new=$(curl -fsSI --retry 3 --connect-timeout 20 https://github.com/AdguardTeam/AdGuardHome/releases/latest | tr -d '\r' | sed -n 's#^[Ll]ocation:.*/tag/##p')
      [ -n "$new" ] || fail "The search for a new version did not work."
      if [[ " $($DIR/AdGuardHome --version) " == *" $new "* ]]; then same_version; fi
    fi
    download
    step "Replace the program"
    cp -a $DIR/AdGuardHome $DIR/AdGuardHome.previous; cp -a $DIR/AdGuardHome.yaml $DIR/AdGuardHome.yaml.previous
    attempt replace "$TMP/AdGuardHome/AdGuardHome"
    if [ $CODE != 0 ]; then
      step "Return to the old version"
      cp -a $DIR/AdGuardHome.yaml.previous $DIR/AdGuardHome.yaml
      attempt replace $DIR/AdGuardHome.previous
      [ $CODE = 0 ] || fail "The new version gives no DNS answer, and the old version also has a problem."
      fail "The new version gives no DNS answer. The old version runs again."
    fi
    rm -f $DIR/AdGuardHome.previous $DIR/AdGuardHome.yaml.previous ;;
esac
