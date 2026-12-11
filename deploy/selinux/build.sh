#!/usr/bin/env bash
# Builds and installs the 50 Hz SELinux policy module, labels the game port
# and the installed files. Requires selinux-policy-devel (Fedora/RHEL) or
# selinux-policy-dev (Debian).
#
# Usage: sudo deploy/selinux/build.sh [PORT]      (default 8050)
# Ports 80/443 are already http_port_t, which the module allows as well.
# (SELinux type names cannot start with a digit, hence "fiftyhz".)
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v make >/dev/null || [ ! -f /usr/share/selinux/devel/Makefile ]; then
  echo "error: SELinux policy development files not found (install selinux-policy-devel)" >&2
  exit 1
fi
port=${1:-8050}

make -f /usr/share/selinux/devel/Makefile fiftyhz.pp
semodule -i fiftyhz.pp
semanage port -a -t fiftyhz_port_t -p tcp "$port" 2>/dev/null || semanage port -m -t fiftyhz_port_t -p tcp "$port"

for path in /usr/local/bin/50hz /etc/50hz /var/lib/50hz /var/lib/private/50hz /var/www/50hz-acme; do
  [ -e "$path" ] && restorecon -RF "$path"
done
echo "SELinux module installed. Check with:"
echo "  semodule -l | grep fiftyhz"
echo "  ps -eZ | grep fiftyhz_t"
