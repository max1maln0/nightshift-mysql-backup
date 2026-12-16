#!/usr/bin/env bash
# Запуск на стороне опросчика. Не требует доступа к файлам БД или архиву.
set -euo pipefail
: "${POLL_CONF:?папка snmp.conf}" "${MAX_AGE:=90000}" "${POLL_PORT:=11161}"
export SNMPCONFPATH="$POLL_CONF" MIBS=''
oid=.1.3.6.1.4.1.32473.4.1.0
[[ $MAX_AGE =~ ^[1-9][0-9]*$ ]] || exit 64
# Две метрики за один GET. Чередование OID предотвращает чтение кэша
# последнего вызова pass. Для всех полей используем только второй, цельный снимок.
if ! result=$(snmpget -v2c -On -Oqv -r 0 -t 2 "udp:${POLL_HOST:-127.0.0.1}:$POLL_PORT" ".1.3.6.1.4.1.32473.4.2.0" "$oid"); then
    echo 'ALERT SNMP_UNREACHABLE'; exit 3
fi
result=${result##*$'\n'}
line=${result#\"}; line=${line%\"}
echo "SNMP GET $oid   $line"
pattern='^ok=([01]) code=([0-9]+) duration_ms=([0-9]+) last_success=([0-9]+) bytes=([0-9]+) finished=([0-9]+) reason=([A-Z_]+)$'
if [[ ! $line =~ $pattern ]]; then echo 'ALERT INVALID_STATUS'; exit 4; fi
ok=${BASH_REMATCH[1]}
stamp=${BASH_REMATCH[4]}
age=$(( $(date +%s) - stamp ))
if (( age < 0 )); then echo 'ALERT CLOCK_SKEW'; exit 4; fi
rc=0
if (( ok == 0 )); then echo 'ALERT BACKUP_FAILED'; rc=1; fi
if (( stamp == 0 || age > MAX_AGE )); then
    echo "ALERT DEADLINE_MISSED age_s=$age limit_s=$MAX_AGE"
    (( rc == 0 )) && rc=2
fi
if (( rc == 0 )); then echo "OK age_s=$age limit_s=$MAX_AGE"; fi
exit "$rc"
