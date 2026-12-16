#!/usr/bin/env bash
# Получение и распаковка пакетов тестовой среды, без dpkg -i, root и сервисов хоста.
set -euo pipefail
umask 077
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
if [[ $(uname -m) != x86_64 || ! -e /etc/debian_version ]] || ! grep -q '^13' /etc/debian_version; then
    echo 'Debian 13 amd64 only. Use Docker or tests/demo.sh with native packages.' >&2; exit 64;
fi
[[ $EUID != 0 ]] || { echo 'Run as a non-root user.' >&2; exit 64; }
cache=${CACHE_DIR:-$root/.cache}
mkdir -p "$cache"
cache=$(cd "$cache" && pwd)
exec 8>"$cache/lock"
flock -n 8 || { echo 'Installer busy'; exit 75; }
while read -r hash file url; do
    path="$cache/$file"
    if [[ ! -s $path ]]; then
        echo "Downloading $file"
        curl --retry 3 --connect-timeout 15 --max-time 240 -fsSL --proto '=https' --proto-redir '=https' "$url" -o "$path.part"
        printf '%s  %s\n' "$hash" "$path.part" | sha256sum --status -c - || exit 66
        mv -f "$path.part" "$path"
    fi
    printf '%s  %s\n' "$hash" "$path" | sha256sum -c -
    dpkg-deb -x "$path" "$cache/stand"
done <tests/packages.lock
export MYSQL_BASE="$cache/stand/usr"
export PATH="$MYSQL_BASE/bin:$MYSQL_BASE/sbin:$PATH"
export LD_LIBRARY_PATH="$MYSQL_BASE/lib/x86_64-linux-gnu${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
if [[ ${1:-} == --prepare-only ]]; then
    mysqld --version; mysql --version; mysqldump --version; age --version
    snmpget -V; snmpd -v; snmptrapd -v
    exit 0
fi
exec bash tests/demo.sh
