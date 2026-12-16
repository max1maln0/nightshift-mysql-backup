#!/bin/bash
set -euo pipefail
umask 077
export TZ=UTC LC_ALL=C MIBS=''
role=$1
# Standalone Bash proof uses no HTTP service, shared volumes or external network.
if [[ $role == proof ]]; then
    export REPORT_DIR=/tmp/proof
    exec bash /app/tests/demo.sh
fi
lab=$(mktemp -d /tmp/shift.XXXXXXXX)
cd "$lab"
export HOME=$lab CONF=$lab/conf STATE=/state VAULT=/vault
export RESTORE_KEYS=/identity RESTORE_CONF=$lab/restore.cnf
export SNMP_PERSISTENT_DIR=$lab/persistent SNMPCONFPATH=$lab/empty
mkdir -p persistent empty conf/trap
secret() { od -An -N24 -tx1 /dev/urandom | tr -d ' \n'; }
put() { printf '%s\n' "$2" >"$1.new" && mv -f "$1.new" "$1"; }
now() { date +%s; }
. /app/live/mysql.sh
agent=''
halt() {
    if [[ -n $1 ]]; then kill -TERM "$1" 2>/dev/null || true; wait "$1" 2>/dev/null || true; fi
}
trap 'halt "$agent"; halt "$dbpid"' EXIT
trap 'exit 0' TERM INT
cat /etc/altlinux-release
mysqld --version
snmpget -V
if [[ $role == monitor ]]; then
    # Общие случайные значения живут только внутри тома демостенда.
    [[ -s /control/poll ]] || put /control/poll "$(secret)"
    [[ -s /control/trap ]] || put /control/trap "$(secret)"
    mkdir -p /tmp/night-poll
    put "/tmp/night-poll/snmp.conf" "defCommunity $(</control/poll)"
    # Приёмник только регистрирует трапы из ветки ошибок. Команды не выполняет.
    put "$lab/receiver.conf" "authCommunity log $(</control/trap) default .1.3.6.1.4.1.32473.4.0.1"
    export POLL_CONF=/tmp/night-poll POLL_HOST=source
    exec python3 -u /app/live/monitor.py
fi
init_db
if [[ $role == restore ]]; then
    if [[ ! -s /identity/identity ]]; then
        age-keygen -o /identity/newkey && mv /identity/newkey /identity/identity
    fi
    put /exchange/recipient "$(age-keygen -y /identity/identity)"
    export TARGET_UUID=$uuid
    verify() {
        local archive=$1 actual digest
        [[ $archive =~ ^[0-9]{8}T[0-9]{6}Z-[a-zA-Z0-9]+$ && $SOURCE_UUID != "$TARGET_UUID" ]] || return 1
        # Это отдельный одноразовый тестовый MySQL без сетевого интерфейса.
        [[ $(admin -e 'SELECT @@server_uuid') == "$TARGET_UUID" ]] || return 1
        admin -e 'DROP DATABASE IF EXISTS shop' || return 1
        bash /app/bin/restore-test.sh "/vault/$archive" || return 1
        actual=$(admin -e 'SELECT COUNT(*) FROM shop.demo_orders') || return 1
        digest=$(fingerprint) || return 1
        [[ $actual == "$count" && $digest == "$expected" ]] || return 1
        put /reports/result "$archive OK $actual $digest $TARGET_UUID $(now) $token"
        echo "VERIFIED $archive rows=$actual sha256=$digest"
    }
    while :; do
        put /reports/heartbeat "$(now)"
        if [[ -s /exchange/request ]]; then
            read -r archive SOURCE_UUID count expected token </exchange/request
            export SOURCE_UUID
            if [[ ! -f /exchange/done || $(</exchange/done) != "$token" ]]; then
                put /reports/progress "$token"
                verify "$archive" || put /reports/result "$archive ERROR 0 - $uuid $(now) $token"
                put /exchange/done "$token"
                rm -f /reports/progress
            fi
        fi
        sleep .5
    done
fi
[[ $role == source ]]
cp /app/config/databases.list "$CONF/"
until [[ -s /exchange/recipient && -s /control/trap && -s /control/poll ]]; do sleep .3; done
cp /exchange/recipient "$CONF/recipient"
put "$CONF/trap/snmp.conf" "defCommunity $(</control/trap)"
# SNMPv2c только внутри lab. На хост опубликован лишь HTTP через 127.0.0.1.
# rocommunity ограничивает чтение веткой проекта. У snmpd нет отдельной роли
# ОС в этом контейнере. Для раздельных пользователей см. config/snmpd.conf.in.
cat >snmpd.conf <<EOF
agentaddress udp:0.0.0.0:11161
rocommunity $(</control/poll) default .1.3.6.1.4.1.32473.4
pass .1.3.6.1.4.1.32473.4 /bin/bash /app/bin/metrics.sh /state/status
EOF
enable_snmp() {
    snmpd -f -Lo -C -c "$lab/snmpd.conf" -p "$lab/snmpd.pid" >snmp.log 2>&1 &
    agent=$!
    sleep .2
    kill -0 "$agent" || { tail snmp.log; exit 1; }
}
enable_snmp
paused=0
next=0
request_verify() {
    [[ -s /state/latest ]] || return 1
    put /exchange/request "$(</state/latest) $(secret)"
}
backup() {
    local rc=0 id count digest hash output
    output=$(bash /app/bin/backup.sh) || rc=$?
    echo "$output"
    if (( rc == 0 )); then
        id=$(sed -n 's|^archive=\([^/]*\)/.*|\1|p' <<<"$output")
        count=$(admin -e 'SELECT COUNT(*) FROM shop.demo_orders')
        digest=$(fingerprint)
        hash=$(cut -d' ' -f1 "/vault/$id/SHA256SUMS")
        put /state/latest "$id $uuid $count $digest"
        # Publish one atomic receipt independently of the SNMP poller.
        local duration bytes finished
        read -r _ _ duration _ bytes finished _ < /state/status
        put /control/latest "$id $uuid $count $digest $hash ${finished#*=} ${duration#*=} ${bytes#*=}"
        request_verify
    fi
    next=$(( $(now) + (paused ? 5 : INTERVAL) ))
}
pulse() {
    local db=0
    if [[ -n $dbpid ]] && kill -0 "$dbpid" 2>/dev/null && admin -e 'SELECT 1' &>/dev/null; then db=1; fi
    put /control/pulse "$(now) $db $paused $next $INTERVAL $uuid"
}
while :; do
    if (( next > 0 )); then pulse; fi
    if [[ -s /control/action ]]; then
        read -r action ticket expires </control/action
        if [[ $expires =~ ^[0-9]+$ ]] && (( expires >= $(now) )); then
            case $action in
                backup) backup ;;
                verify) request_verify || true ;;
                outage)
                    if [[ -n $dbpid ]]; then
                        mysqladmin --defaults-file="$lab/admin.cnf" shutdown
                        wait "$dbpid" || true
                        dbpid=''
                    fi
                    backup ;;
                resume)
                    if [[ -z $dbpid ]] || ! kill -0 "$dbpid" 2>/dev/null; then boot_db; fi
                    if [[ -z $agent ]] || ! kill -0 "$agent" 2>/dev/null; then enable_snmp; fi
                    paused=0; backup ;;
                pause) paused=1; backup ;;
                silence) halt "$agent"; agent='' ;;
            esac
        fi
        pulse
        put /control/ack "$ticket"
        rm -f /control/action
    elif (( $(now) >= next )); then
        if (( paused )); then
            # В демо плановый запуск через 5 секунд намеренно пропускается.
            put /control/skipped "$(now)"
            next=$(( $(now) + INTERVAL ))
        else
            backup
        fi
    fi
    sleep .6
done
