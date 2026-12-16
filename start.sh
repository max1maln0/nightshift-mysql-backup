#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
if ! docker info >/dev/null 2>&1; then
    echo "Откройте Docker Desktop, дождитесь запуска движка и повторите команду."
    exit 1
fi
docker compose version
if [[ -f nightshift-image.tar.gz ]]; then
    echo "Загружаем готовый образ Альт 11…"
    docker image load -i nightshift-image.tar.gz
else
    echo "Собираем образ. Для первой сборки нужен интернет."
    docker compose build monitor
fi
docker compose up -d --no-build
docker compose exec -T monitor python3 /app/live/ready.py
url="http://127.0.0.1:${NIGHT_PORT:-8787}"
echo "Ночная смена → $url"
if [[ $(uname) == Darwin ]]; then open "$url"; fi
