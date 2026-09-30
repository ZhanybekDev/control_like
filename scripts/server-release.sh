#!/usr/bin/env bash
#
# Пересборка и проверка Control Like НА СЕРВЕРЕ. Код к этому моменту уже залит в
# каталог проекта — это делают ./deploy.sh (с мака) и GitHub Actions (раннер на
# сервере). Один скрипт на оба пути, чтобы ручная и автоматическая выкатка не
# разошлись в том, что считать успехом.
#
#   cd ~/control_like && ./scripts/server-release.sh

set -euo pipefail

readonly HEALTH_URL="http://localhost/api/health"
readonly HEALTH_ATTEMPTS=30
readonly HEALTH_INTERVAL_S=2
readonly LOG_LINES_ON_FAILURE=80

cd "$(dirname "${BASH_SOURCE[0]}")/.."

echo "→ Пересобираю и перезапускаю контейнеры (может занять 1-3 мин)..."
docker compose up -d --build

echo "→ Статус:"
docker compose ps --format '  {{.Service}}: {{.State}} ({{.Status}})'

# Контейнер, поднявшийся секунду назад, ещё ничего не доказывает: приложение
# может падать на старте и уходить в цикл перезапуска, а `docker compose ps`
# покажет бодрое «Up 1 second». Так однажды и вышло — сломанный граф зависимостей
# Nest прошёл все локальные гейты (в юнит-тестах службы подменены двойниками) и
# положил прод. Поэтому выкатка не считается успешной, пока бэкенд не ответил.
echo "→ Жду, пока бэкенд ответит…"
for _ in $(seq 1 "$HEALTH_ATTEMPTS"); do
  code=$(curl -s -o /dev/null -w '%{http_code}' "$HEALTH_URL" || true)
  if [ "$code" = "200" ]; then
    echo "✅ Бэкенд отвечает: https://ssi-dev.com"
    exit 0
  fi
  sleep "$HEALTH_INTERVAL_S"
done

echo "❌ Бэкенд не ответил за $((HEALTH_ATTEMPTS * HEALTH_INTERVAL_S)) с — приложение не поднялось." >&2
echo "   Последние строки лога backend:" >&2
docker compose logs backend --tail "$LOG_LINES_ON_FAILURE" >&2
exit 1
