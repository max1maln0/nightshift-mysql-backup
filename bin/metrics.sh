#!/usr/bin/env bash
# Net-SNMP pass: один снимок на запрос. Никакого source или eval файла статуса.
set -eu
base=.1.3.6.1.4.1.32473.4
[[ $# == 3 && ( $2 == -g || $2 == -n ) && -r $1 ]] || exit 0
IFS= read -r line <"$1" || exit 0
pattern='^ok=([01]) code=([0-9]+) duration_ms=([0-9]+) last_success=([0-9]+) bytes=([0-9]+) finished=([0-9]+) reason=([A-Z_]+)$'
[[ $line =~ $pattern ]] || exit 0
values=("" "$line" "${BASH_REMATCH[@]:1}")
types=("" string integer integer gauge gauge string gauge string)
# Листья .1.0 ... .8.0. Строка .1.0 гарантирует согласованный срез.
for i in {1..8}; do
    oid=$base.$i.0
    if [[ ( $2 == -g && $3 == "$oid" ) || ( $2 == -n && $3 < $oid ) ]]; then
        printf '%s\n%s\n%s\n' "$oid" "${types[i]}" "${values[i]}"
        break
    fi
done
