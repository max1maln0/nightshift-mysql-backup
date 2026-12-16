# Одноразовые только тестовые экземпляры. При перезапуске процесса данные сохраняются
# до остановки контейнера. Зашифрованные архивы и ключ переживают compose down.
dbpid=
admin() { mysql --defaults-file="$lab/admin.cnf" -BN "$@"; }
client_config() {
    printf '[client]\nprotocol=TCP\nhost=127.0.0.1\nport=18306\nssl-mode=VERIFY_CA\nssl-ca=%s/db/ca.pem\nuser=%s\npassword=%s\n' "$lab" "$1" "$2" >"$3"
    chmod 600 "$3"
}
boot_db() {
    mysqld "${opts[@]}" "$@" &
    dbpid=$!
    for _ in {1..300}; do
        if admin -e 'SELECT 1' &>/dev/null; then return; fi
        kill -0 "$dbpid" 2>/dev/null || break
        sleep .2
    done
    tail -30 mysql.err >&2
    return 1
}
init_db() {
    local pass reader
    opts=(--no-defaults --datadir="$lab/db" --bind-address=127.0.0.1 --port=18306
        --socket="$lab/mysql.sock" --pid-file="$lab/mysql.pid" --skip-log-bin --mysqlx=0
        --require-secure-transport=ON --secure-file-priv=NULL --max-connections=10
        --performance-schema=OFF --innodb-buffer-pool-size=32M --log-error="$lab/mysql.err")
    mkdir db
    mysqld "${opts[@]}" --initialize-insecure || { tail -30 mysql.err; exit 1; }
    pass=$(secret); reader=$(secret)
    client_config root "$pass" admin.cnf
    printf "ALTER USER 'root'@'localhost' IDENTIFIED BY '%s';\n" "$pass" >init.sql
    boot_db --init-file="$lab/init.sql"
    rm init.sql
    uuid=$(admin -e 'SELECT @@server_uuid')
    if [[ $role == source ]]; then
        client_config night_read "$reader" "$CONF/mysql.cnf"
        admin <<SQL
CREATE DATABASE shop;
CREATE TABLE shop.demo_orders (id INT PRIMARY KEY, label VARCHAR(32)) ENGINE=InnoDB;
INSERT INTO shop.demo_orders (id,label)
WITH RECURSIVE n AS (SELECT 0 AS i UNION ALL SELECT i+1 FROM n WHERE i<99)
SELECT a.i*100+b.i+1, CONCAT('order-',a.i*100+b.i+1) FROM n a CROSS JOIN n b;
UPDATE shop.demo_orders SET label='night-shift' WHERE id=42;
CREATE USER 'night_read'@'localhost' IDENTIFIED BY '$reader';
GRANT SELECT, SHOW VIEW, TRIGGER ON shop.* TO 'night_read'@'localhost';
SQL
    else
        client_config night_restore "$reader" "$RESTORE_CONF"
        admin <<SQL
CREATE USER 'night_restore'@'localhost' IDENTIFIED BY '$reader';
GRANT CREATE, INSERT, SELECT, ALTER, INDEX, REFERENCES, TRIGGER, CREATE VIEW ON shop.* TO 'night_restore'@'localhost';
SQL
    fi
    echo "$role MySQL ready $uuid"
}
# Набор shop неизменяем на время выгрузки. Сравниваем каждую строку в порядке PK.
fingerprint() {
    admin -e 'SELECT id,label FROM shop.demo_orders ORDER BY id' | sha256sum | cut -d' ' -f1
}
