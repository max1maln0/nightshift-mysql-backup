#!/usr/bin/env bash
# Не обращается к установленным серверам: новые datadir, UUID, порты loopback.
set -euo pipefail
umask 077
export TZ=UTC LC_ALL=C MIBS=''
unset MYSQL_PWD MYSQL_HOST MYSQL_TCP_PORT
root=$(cd -- "$(dirname -- "$0")/.." && pwd)
[[ $EUID != 0 ]] || { echo 'Run as a non-root user.' >&2; exit 64; }
for cmd in mysql mysqld mysqldump mysqladmin snmpget snmptrap snmpd snmptrapd age age-keygen gzip flock sha256sum timeout; do
    command -v "$cmd" >/dev/null || { echo "Missing $cmd" >&2; exit 65; }
done
report=${REPORT_DIR:-$root/results}
mkdir -p "$report"
report=$(cd "$report" && pwd)
exec > >(tee "$report/demo.log") 2>&1
lab=$(mktemp -d /tmp/night.XXXXXXXX)
cd "$lab"
export HOME="$lab" STATE="$lab/status" VAULT="$lab/vault" CONF="$lab/backup"
export RESTORE_KEYS="$lab/keys" RESTORE_CONF="$lab/recovery.cnf" POLL_CONF="$lab/poll"
export SNMP_PERSISTENT_DIR="$lab/persistent" SNMPCONFPATH="$lab/empty"
export POLL_PORT=${POLL_PORT:-11161} TRAP_PORT=${TRAP_PORT:-11162}
[[ $POLL_PORT =~ ^[0-9]{4,5}$ && $TRAP_PORT =~ ^[0-9]{4,5}$ ]] || exit 64
src='' dst='' agent='' receiver=''
halt() {
    if [[ -n $1 ]]; then kill -TERM "$1" 2>/dev/null || :; wait "$1" 2>/dev/null || :; fi
}
cleanup() {
    local rc=$?
    trap - EXIT INT TERM
    set +e
    halt "$agent"; halt "$receiver"; halt "$src"; halt "$dst"

    if (( rc != 0 )); then
        echo "FAIL exit=$rc"
        for f in snmpd.log traps.log; do
            if [[ -s $f ]]; then tail -n 8 "$f"; fi
        done
    fi
    cd /
    [[ $lab == /tmp/night.???????? ]] && rm -rf -- "$lab"
    exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT TERM
mkdir -p "$STATE" "$VAULT" "$CONF"/trap "$RESTORE_KEYS" "$POLL_CONF" persistent empty
cp "$root/config/databases.list" "$CONF/"
cp "$root/bin/metrics.sh" reader.sh
secret() { od -An -N24 -tx1 /dev/urandom | tr -d ' \n'; }
cnf() {
    printf '[client]\nprotocol=TCP\nhost=127.0.0.1\nport=%s\nssl-mode=VERIFY_CA\nssl-ca=%s\nuser=%s\npassword=%s\n' "$port" "$lab/$1/ca.pem" "$2" "$3" >"$4"
    chmod 600 "$4"
}
echo "NIGHT SHIFT | $(date -u -Is) | $(uname -sm)"
mysqld --version | sed 's/.*mysqld  Ver/MySQL/'
snmpget -V 2>&1
echo "age $(age --version)"
# Создаём две отдельные БД. --initialize-insecure действует только до смены
# случайного root-пароля в приватном каталоге через init-file. Внешние интерфейсы и X Plugin отключены.
start_db() {
    local name=$1 pass admin port=$2 pid
    local opts=(--no-defaults --datadir="$lab/$name" --socket= --bind-address=127.0.0.1 --port="$port"
        --pid-file="$lab/$name.pid" --require-secure-transport=ON --skip-log-bin --mysqlx=0
        --secure-file-priv=NULL --innodb-buffer-pool-size=32M --max-connections=10
        --performance-schema=OFF --log-error="$lab/$name.err")
    if [[ -n ${MYSQL_BASE:-} ]]; then
        opts+=(--basedir="$MYSQL_BASE" --lc-messages-dir="$MYSQL_BASE/share/mysql-8.4" --plugin-dir="$MYSQL_BASE/lib/mysql/plugin")
    fi
    mkdir "$name"
    mysqld "${opts[@]}" --initialize-insecure
    pass=$(secret); admin=$(secret)
    cnf "$name" root "$admin" "$name.cnf"
    printf "ALTER USER 'root'@'localhost' IDENTIFIED BY '%s';\\n" "$admin" >"$name.init"
    mysqld "${opts[@]}" --init-file="$lab/$name.init" &
    pid=$!
    if [[ $name == source ]]; then src=$pid; else dst=$pid; fi
    local db=(mysql --defaults-file="$name.cnf" -BN)
    for _ in {1..150}; do
        kill -0 "$pid" || return 1
        if "${db[@]}" -e 'SELECT 1' &>/dev/null; then break; fi
        sleep .2
    done
    if [[ $name == source ]]; then
        cnf source night_read "$pass" "$CONF/mysql.cnf"
        "${db[@]}" <<SQL
CREATE DATABASE shop;
CREATE TABLE shop.demo_orders (id INT PRIMARY KEY, label VARCHAR(32)) ENGINE=InnoDB;
INSERT INTO shop.demo_orders VALUES (42,'night-shift'), (77,'test');
CREATE USER 'night_read'@'localhost' IDENTIFIED BY '$pass';
GRANT SELECT, SHOW VIEW, TRIGGER ON shop.* TO 'night_read'@'localhost';
SQL
    else
        cnf target night_restore "$pass" "$RESTORE_CONF"
        "${db[@]}" <<SQL
CREATE USER 'night_restore'@'localhost' IDENTIFIED BY '$pass';
GRANT CREATE, INSERT, SELECT, ALTER, INDEX, REFERENCES, TRIGGER, CREATE VIEW ON shop.* TO 'night_restore'@'localhost';
SQL
    fi
}
start_db source "${SOURCE_PORT:-18306}"
start_db target "${TARGET_PORT:-18307}"
if [[ ${NIGHT_FULL:-0} == 1 ]]; then
    mysql --defaults-file=source.cnf -BN <<'SQL'
INSERT INTO shop.demo_orders (id,label)
WITH RECURSIVE n AS (SELECT 0 AS i UNION ALL SELECT i+1 FROM n WHERE i<99)
SELECT a.i*100+b.i+1, CONCAT('order-',a.i*100+b.i+1)
FROM n a CROSS JOIN n b WHERE a.i*100+b.i+1 NOT IN (42,77);
SQL
fi
mysql --defaults-file=source.cnf -BN -e "SHOW STATUS LIKE 'Ssl_cipher'"
SOURCE_UUID=$(mysql --defaults-file=source.cnf -Nse 'SELECT @@server_uuid')
TARGET_UUID=$(mysql --defaults-file=target.cnf -Nse 'SELECT @@server_uuid')
export SOURCE_UUID TARGET_UUID
echo "source=$SOURCE_UUID target=$TARGET_UUID"
[[ $SOURCE_UUID != "$TARGET_UUID" ]]
age-keygen -o "$RESTORE_KEYS/identity" 2>key.log
age-keygen -y "$RESTORE_KEYS/identity" >"$CONF/recipient"
# Секреты генерируются заново; шаблоны подставляются средствами Bash.
poll=$(secret); trapkey=$(secret)
printf 'defCommunity %s\n' "$poll" >"$POLL_CONF/snmp.conf"
printf 'defCommunity %s\n' "$trapkey" >"$CONF/trap/snmp.conf"
cfg=$(<"$root/config/snmpd.conf.in")
cfg=${cfg//@COMMUNITY@/$poll}; cfg=${cfg//@POLL@/$POLL_PORT}
cfg=${cfg//@READER@/$lab\/reader.sh}; cfg=${cfg//@STATUS@/$STATE\/status}
printf '%s\n' "$cfg" >snmpd.conf
cfg=$(<"$root/config/snmptrapd.conf.in")
printf '%s\n' "${cfg//@COMMUNITY@/$trapkey}" >snmptrapd.conf
snmptrapd -f -Lo -n -On -C -c "$lab/snmptrapd.conf" "udp:127.0.0.1:$TRAP_PORT" >traps.log 2>&1 &
receiver=$!
snmpd -f -Lo -C -c "$lab/snmpd.conf" -p "$lab/agent.pid" >snmpd.log 2>&1 &
agent=$!
sleep 1
kill -0 "$receiver" "$agent"
backup() { bash "$root/bin/backup.sh"; }
check() { bash "$root/bin/check.sh"; }
expect() {
    local wanted=$1 actual=0
    shift
    "$@" || actual=$?
    if [[ $actual != "$wanted" ]]; then echo "expected=$wanted actual=$actual"; exit 1; fi
}
echo '01 | Backup -> SNMP GET -> separate restore'
backup
check
cp "$STATE/status" "$report/success.txt"
archives=("$VAULT"/*)
[[ ${#archives[@]} == 1 && -d ${archives[0]} ]]
archive=${archives[0]}
cp "$archive"/{dump.sql.gz.age,SHA256SUMS} "$report/"
bash "$root/bin/restore-test.sh" "$archive" | tee "$report/restore.txt"
q='SELECT id,label FROM shop.demo_orders ORDER BY id'
if [[ ${NIGHT_FULL:-0} == 1 ]]; then
    original=$(mysql --defaults-file=source.cnf -BN -e "$q" | sha256sum)
    imported=$(mysql --defaults-file="$RESTORE_CONF" -BN -e "$q" | sha256sum)
    count=$(mysql --defaults-file="$RESTORE_CONF" -BN -e 'SELECT COUNT(*) FROM shop.demo_orders')
    [[ $count == 10000 && $original == "$imported" ]]
    echo "PASS | restored=$count matching_rows_sha256=${original%% *}"
else
    echo "$q;"
    mysql --defaults-file="$RESTORE_CONF" -B -e "$q"
fi
echo 'SNMP native leaves 2..8:'
SNMPCONFPATH="$POLL_CONF" snmpget -v2c -On -r 0 -t 3 "udp:127.0.0.1:$POLL_PORT" .1.3.6.1.4.1.32473.4.{2..8}.0 | tee "$report/leaves.txt"
grep -q 'STRING: "SUCCESS"' "$report/leaves.txt"
echo '02 | No new launch; shortened freshness window'
sleep 3
MAX_AGE=2 expect 2 check | tee "$report/deadline.txt"
grep -q DEADLINE_MISSED "$report/deadline.txt"
echo '03 | Shutdown of source MySQL -> trap receiver'
mysqladmin --defaults-file=source.cnf shutdown
wait "$src"; src=''
[[ ! -e $lab/source.pid ]]
expect 20 backup
# В некоторых сборках Net-SNMP pass кратковременно кэширует ответ.
for _ in {1..70}; do
    code=0
    check >poll.out 2>&1 || code=$?
    if [[ $code == 1 ]] && grep -q 'code=20 ' poll.out; then break; fi
    sleep .5
done
cat poll.out
grep -q 'code=20 ' poll.out && grep -q 'ALERT BACKUP_FAILED' poll.out || exit 1
cp "$STATE/status" "$report/failure.txt"
[[ $(cut -d' ' -f4 "$report/success.txt") == "$(cut -d' ' -f4 "$report/failure.txt")" ]]
for _ in {1..50}; do grep -q MYSQL_CONNECT traps.log && break; sleep .1; done
grep -B1 MYSQL_CONNECT traps.log | tee "$report/trap.txt"
grep -qF '.1.3.6.1.4.1.32473.4.0.1' "$report/trap.txt"
( cd "$archive" && sha256sum -c SHA256SUMS )
echo '04 | Stop SNMP; timeout must not be reported as a missed deadline'
halt "$agent"; agent=''
expect 3 check
echo '05 | Rejected system schema, damaged copy, no partial publications'
echo information_schema >>"$CONF/databases.list"
expect 11 backup
mkdir damaged; cp "$archive"/{dump.sql.gz.age,SHA256SUMS} damaged/
printf X >>damaged/dump.sql.gz.age
expect 45 bash "$root/bin/restore-test.sh" "$lab/damaged"
[[ $(find "$VAULT" -mindepth 1 -maxdepth 1 -type d | wc -l) == 1 ]]
echo 'PASS | MySQL backup, SNMP GET, restore, trap, deadline, SNMP loss, schema guard, integrity'
