#!/usr/bin/env bash
# Installs 50 Hz as a hardened systemd service.
#
# Usage: sudo scripts/install.sh [-b BINARY]
#        sudo scripts/install.sh --uninstall
#   -b BINARY   server binary   (default: ./bin/50hz, see 'make build')
#
# What it does:
#   * creates the system user "50hz"
#   * installs the binary to /usr/local/bin/50hz (root owned, read only)
#   * creates /etc/50hz/config.json (if absent) with dataDir=/var/lib/50hz
#   * installs deploy/systemd/* (service + certificate reload path unit)
#   * loads the SELinux module (SELinux enabled and devel files present) or
#     the AppArmor profile (AppArmor enabled)
#   * enables and starts 50hz.service
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
[ "$(id -u)" -eq 0 ] || { echo "run as root (sudo)" >&2; exit 1; }
units=(50hz.service 50hz-certs-reload.path 50hz-certs-reload.service)

if [ "${1:-}" = "--uninstall" ]; then
  systemctl disable --now 50hz.service 50hz-certs-reload.path 2>/dev/null || true
  for u in "${units[@]}"; do rm -f "/etc/systemd/system/$u"; done
  systemctl daemon-reload
  rm -rf /usr/local/bin/50hz /usr/local/share/doc/50hz
  command -v semodule >/dev/null && semodule -r fiftyhz 2>/dev/null || true
  if [ -f /etc/apparmor.d/usr.local.bin.50hz ]; then
    apparmor_parser -R /etc/apparmor.d/usr.local.bin.50hz 2>/dev/null || true
    rm -f /etc/apparmor.d/usr.local.bin.50hz
  fi
  echo "Uninstalled. Configuration (/etc/50hz) and high scores (/var/lib/50hz) were kept."
  exit 0
fi

bin=$root/bin/50hz
while getopts "b:h" o; do
  case "$o" in
    b) bin=$OPTARG ;;
    *) sed -n '2,15p' "$0"; exit 1 ;;
  esac
done
[ -x "$bin" ] || { echo "binary $bin not found; run 'make build' first" >&2; exit 1; }

if ! id 50hz >/dev/null 2>&1; then
  useradd --system --user-group --no-create-home --home-dir /var/lib/50hz \
    --shell "$(command -v nologin || echo /bin/false)" --comment "50 Hz game server" 50hz
  echo "created system user 50hz"
fi

install -o root -g root -m 0755 "$bin" /usr/local/bin/50hz.new
mv -f /usr/local/bin/50hz.new /usr/local/bin/50hz

install -d -o root -g root -m 0755 /usr/local/share/doc/50hz
install -m 0644 "$root"/docs/*.md /usr/local/share/doc/50hz/

install -d -o root -g 50hz -m 0750 /etc/50hz
install -d -o root -g 50hz -m 0750 /etc/50hz/tls
install -d -o 50hz -g 50hz -m 0700 /var/lib/50hz
for f in /etc/50hz/tls/*.pem; do [ -e "$f" ] && chown root:50hz "$f" && chmod 0640 "$f"; done
if [ ! -f /etc/50hz/config.json ]; then
  sed -e 's#"dataDir": "data",#"dataDir": "/var/lib/50hz",#' "$root/configs/50hz.json" > /etc/50hz/config.json
  chown root:50hz /etc/50hz/config.json
  chmod 0640 /etc/50hz/config.json
  echo "created /etc/50hz/config.json"
fi
setpriv=()
command -v setpriv >/dev/null && setpriv=(setpriv --reuid=50hz --regid=50hz --init-groups --)
"${setpriv[@]}" /usr/local/bin/50hz -config /etc/50hz/config.json -check-config

for u in "${units[@]}"; do install -m 0644 "$root/deploy/systemd/$u" "/etc/systemd/system/$u"; done

if command -v selinuxenabled >/dev/null && selinuxenabled; then
  if [ -f /usr/share/selinux/devel/Makefile ]; then
    port=$(sed -n 's/^ *"port": *\([0-9]*\).*/\1/p' /etc/50hz/config.json | head -1)
    "$root/deploy/selinux/build.sh" "${port:-8050}"
  else
    echo "SELinux is enabled but selinux-policy-devel is missing; 50 Hz runs unconfined by SELinux." >&2
  fi
elif [ -d /sys/kernel/security/apparmor ] && command -v apparmor_parser >/dev/null; then
  install -m 0644 "$root/deploy/apparmor/usr.local.bin.50hz" /etc/apparmor.d/usr.local.bin.50hz
  apparmor_parser -r /etc/apparmor.d/usr.local.bin.50hz
  echo "AppArmor profile loaded (50hz)"
fi

systemctl daemon-reload
systemctl enable 50hz.service
systemctl restart 50hz.service
[ -f /etc/50hz/tls/fullchain.pem ] && systemctl enable --now 50hz-certs-reload.path || true
systemctl --no-pager status 50hz.service | head -5 || true
cat <<MSG

Installed. Next steps:
  * edit /etc/50hz/config.json (address, port, TLS) and: systemctl restart 50hz
    (a new port must also be allowed in SocketBindAllow= of 50hz.service)
  * security exposure report: systemd-analyze security 50hz.service
  * logs: journalctl -u 50hz -f
MSG
