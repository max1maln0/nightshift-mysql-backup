#!/usr/bin/env bash
# Офлайн-сверка файлов. Это не новый запуск СУБД и не проверка доверия к автору.
set -euo pipefail
cd "${1:-evidence}"
sha256sum --check SHA256SUMS
hash=$(cut -d' ' -f1 SHA256SUMS)
grep -Fq "sha256=$hash id=42 label=night-shift" restore.txt
bytes=$(stat -c %s dump.sql.gz.age)
grep -Eq "^ok=1 code=0 .* bytes=$bytes .* reason=SUCCESS$" success.txt
grep -Eq '^ok=0 code=20 .* reason=MYSQL_CONNECT$' failure.txt
[[ $(cut -d' ' -f4 success.txt) == "$(cut -d' ' -f4 failure.txt)" ]]
for f in success.txt failure.txt deadline.txt trap.txt leaves.txt restore.txt; do
    while IFS= read -r line; do grep -Fq -- "$line" demo.log; done <"$f"
done
grep -qF 'OID: .1.3.6.1.4.1.32473.4.0.1' trap.txt
grep -qF 'INTEGER: 20' trap.txt
grep -qF '"MYSQL_CONNECT"' trap.txt
grep -qF 'DEADLINE_MISSED' deadline.txt
grep -qF 'ALERT SNMP_UNREACHABLE' demo.log
grep -qF 'CHECKSUM_MISMATCH' demo.log
grep -q '^PASS |' demo.log
echo 'PASS | Evidence files agree'
