#!/usr/bin/env bash
# Путь к конфигам и каталогам задаёт оператор; паролей в окружении нет.
set -euo pipefail
umask 077
export LC_ALL=C MIBS=''
unset MYSQL_PWD MYSQL_HOST MYSQL_TCP_PORT
: "${CONF:=/etc/nightshift}" "${STATE:=/var/lib/nightshift}" "${VAULT:=/var/backups/nightshift}"
: "${TRAP_PORT:=11162}" "${DUMP_TIMEOUT:=600}"
oid=.1.3.6.1.4.1.32473.4
start=$(date +%s%3N)
tmp='' status_tmp='' last=0 bytes=0
reason=INIT
notify() {
    # community читается Net-SNMP из защищённого snmp.conf, не передаётся в argv.
    SNMPCONFPATH="$CONF/trap" timeout 5 snmptrap -v2c "udp:${TRAP_HOST:-127.0.0.1}:$TRAP_PORT" '' \
        "$oid.0.1" "$oid.3.0" i "$1" "$oid.8.0" s "$reason" "$oid.7.0" u "$2" \
        || echo 'WARN TRAP_SEND_FAILED' >&2
}
finish() {
    local rc=$? end elapsed now ok=0 line next
    trap - EXIT INT TERM
    set +e
    end=$(date +%s%3N)
    elapsed=$((end-start)); now=$((end/1000))
    (( elapsed >= 0 )) || elapsed=0
    next=$last
    if (( rc == 0 )); then ok=1; next=$now; else bytes=0; fi
    line="ok=$ok code=$rc duration_ms=$elapsed last_success=$next bytes=$bytes finished=$now reason=$reason"
    if [[ $reason != BUSY ]]; then
        if ! { status_tmp=$(mktemp "$STATE/.status.XXXXXXXX") &&
               printf '%s\n' "$line" >"$status_tmp" &&
               chmod 640 "$status_tmp" &&
               mv -fT -- "$status_tmp" "$STATE/status"; }; then
            echo "ERROR STATUS_WRITE; attempt: $line" >&2
            reason=STATUS_WRITE; rc=41
        fi
    fi
    if [[ -n $tmp && $tmp == "$VAULT"/.tmp.* ]]; then rm -rf -- "$tmp"; fi
    if [[ -n $status_tmp ]]; then rm -f -- "$status_tmp"; fi
    if (( rc != 0 )); then notify "$rc" "$now"; fi
    if [[ $reason != STATUS_WRITE ]]; then printf '%s\n' "$line"; fi
    exit "$rc"
}
fail() { reason=$2; exit "$1"; }
trap finish EXIT
trap 'fail 130 INTERRUPTED' INT
trap 'fail 143 INTERRUPTED' TERM
exec 9>"$STATE/lock" || fail 41 STATE_UNAVAILABLE
flock -n 9 || fail 75 BUSY
if [[ -f $STATE/status ]]; then
    read -r prior <"$STATE/status" || prior=''
    if [[ $prior =~ [[:space:]]last_success=([0-9]+)[[:space:]] ]]; then last=${BASH_REMATCH[1]}; fi
fi
for file in "$CONF/mysql.cnf" "$CONF/trap/snmp.conf"; do
    [[ -f $file && ! -L $file && -O $file && $(stat -c %a "$file") == 600 ]] || fail 10 CREDENTIAL_MODE
done
[[ $DUMP_TIMEOUT =~ ^[1-9][0-9]*$ ]] || fail 10 CONFIG
dbs=()
[[ -r $CONF/databases.list ]] || fail 10 CONFIG
while IFS= read -r db || [[ -n $db ]]; do
    [[ -z $db || $db == \#* ]] && continue
    [[ $db =~ ^[a-zA-Z_][a-zA-Z0-9_]{0,63}$ ]] || fail 11 DB_DENIED
    case ${db,,} in mysql|sys|information_schema|performance_schema) fail 11 DB_DENIED;; esac
    dbs+=("$db")
done <"$CONF/databases.list"
(( ${#dbs[@]} )) || fail 11 EMPTY_LIST
read -r recipient <"$CONF/recipient" || fail 10 CONFIG
[[ $recipient =~ ^age1[a-z0-9]{58}$ ]] || fail 10 CONFIG
mysql_opts=("--defaults-file=$CONF/mysql.cnf")
timeout 10 mysql "${mysql_opts[@]}" --connect-timeout=5 -Nse 'SELECT 1' >/dev/null 2>&1 || fail 20 MYSQL_CONNECT
tmp=$(mktemp -d "$VAULT/.tmp.XXXXXXXX") || fail 30 STORAGE
file=dump.sql.gz.age
# Не сохраняем незашифрованный SQL. Успех последней команды не скрывает сбой дампа.
set +e
timeout -k 5 "$DUMP_TIMEOUT" mysqldump "${mysql_opts[@]}" --single-transaction --quick \
    --no-tablespaces --set-gtid-purged=OFF --skip-lock-tables --skip-add-locks \
    --skip-add-drop-table --hex-blob --triggers --databases "${dbs[@]}" 2>"$tmp/dump.err" |
    gzip -c 2>"$tmp/gzip.err" |
    age -r "$recipient" >"$tmp/$file" 2>"$tmp/age.err"
rcs=("${PIPESTATUS[@]}")
set -e
if (( rcs[2] )); then fail 32 ENCRYPT_OR_WRITE; fi
if (( rcs[1] )); then fail 31 COMPRESS; fi
if (( rcs[0] )); then fail 21 MYSQL_DUMP; fi
rm -f -- "$tmp/"*.err
[[ -s $tmp/$file ]] || fail 30 STORAGE
( cd "$tmp" && sha256sum "$file" >SHA256SUMS && sha256sum --check --status SHA256SUMS ) || fail 33 CHECKSUM
bytes=$(stat -c %s "$tmp/$file") || fail 30 STORAGE
id="$(date -u +%Y%m%dT%H%M%SZ)-${tmp##*.}"
mv -T -- "$tmp" "$VAULT/$id" || fail 34 PUBLISH
tmp=''
reason=SUCCESS
echo "archive=$id/$file"
