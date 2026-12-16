#!/usr/bin/env bash
# Только для изолированного получателя демонстрационного дампа.
set -euo pipefail
umask 077
: "${RESTORE_CONF:?}" "${RESTORE_KEYS:?}" "${TARGET_UUID:?}" "${SOURCE_UUID:?}"
[[ $# == 1 && -d $1 ]] || exit 64
cd -- "$1"
[[ -s dump.sql.gz.age && ! -L dump.sql.gz.age && -f SHA256SUMS ]] || exit 45
[[ $(sha256sum dump.sql.gz.age) == "$(cat SHA256SUMS)" ]] || { echo CHECKSUM_MISMATCH >&2; exit 45; }
client=(mysql "--defaults-file=$RESTORE_CONF" --connect-timeout=5 -BN)
uuid=$("${client[@]}" -e 'SELECT @@server_uuid')
[[ $uuid == "$TARGET_UUID" && $uuid != "$SOURCE_UUID" ]] || { echo WRONG_TARGET >&2; exit 46; }
[[ $("${client[@]}" -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='shop'") == 0 ]] || { echo NOT_EMPTY >&2; exit 47; }
# Сначала проверяем шифротекст и gzip до конца. Открытый SQL на диск не пишем.
decrypt() { age -d -i "$RESTORE_KEYS/identity" dump.sql.gz.age; }
decrypt | gzip -t
decrypt | gzip -dc | "${client[@]}" --binary-mode
row=$("${client[@]}" -e 'SELECT id, label FROM shop.demo_orders WHERE id=42')
[[ $row == $'42\tnight-shift' ]] || { echo ROW_MISMATCH >&2; exit 48; }
echo "RESTORE PASS archive=${PWD##*/} sha256=$(cut -d' ' -f1 SHA256SUMS) id=42 label=night-shift"
