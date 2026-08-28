#!/usr/bin/env bash
#
# Деплой Control Like на прод-сервер.
#
#   ./deploy.sh                          # деплой через Tailscale (откуда угодно)
#   SERVER=mak@10.80.10.128 ./deploy.sh  # деплой по локальной сети
#
# Что делает: заливает код на сервер (rsync) и пересобирает контейнеры.
# .env, node_modules, dist, данные БД (Docker-тома) НЕ трогаются.
# Миграции применяются автоматически при старте backend.

set -euo pipefail

# Адрес сервера выбирается автоматически: сначала Tailscale (работает откуда
# угодно), потом локальная сеть. Можно задать вручную: SERVER=mak@1.2.3.4 ./deploy.sh
REMOTE_DIR="control_like"
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

TS_IP="100.112.211.42"   # Tailscale
LAN_IP="10.80.10.128"    # локальная сеть

if [ -z "${SERVER:-}" ]; then
  if nc -z -w3 "$TS_IP" 22 2>/dev/null; then
    SERVER="mak@$TS_IP"
  elif nc -z -w3 "$LAN_IP" 22 2>/dev/null; then
    SERVER="mak@$LAN_IP"
  else
    echo "❌ Сервер недоступен ни по Tailscale, ни по локальной сети."
    echo "   Проверь: включён ли ПК и LAN-кабель; включён ли Tailscale на маке"
    echo "   (или ты в одной сети с сервером)."
    exit 1
  fi
fi

echo "🚀 Деплой Control Like → $SERVER"

echo "→ [1/3] Заливаю код на сервер..."
# --delete: файлы, удалённые/переименованные локально, удаляются и на сервере.
# Без него старые файлы копятся на сервере и ломают чистую Docker-сборку
# (tsc в контейнере видит битые импорты в осиротевших модулях).
# Excluded-пути (.env, node_modules, dist, .whatsapp-auth) --delete НЕ трогает.
rsync -az --delete \
  --exclude 'node_modules' \
  --exclude 'dist' \
  --exclude '.git' \
  --exclude 'coverage' \
  --exclude '.whatsapp-auth' \
  --exclude 'playwright-report' \
  --exclude 'test-results' \
  --exclude '.DS_Store' \
  --exclude '.idea' \
  --exclude '.vscode' \
  --exclude '.env' \
  "$PROJECT_DIR/" "$SERVER:$REMOTE_DIR/"

echo "→ [2/3] Пересобираю и перезапускаю контейнеры (может занять 1-3 мин)..."
ssh "$SERVER" "cd $REMOTE_DIR && docker compose up -d --build"

echo "→ [3/3] Статус:"
ssh "$SERVER" "cd $REMOTE_DIR && docker compose ps --format '  {{.Service}}: {{.State}} ({{.Status}})'"

# Контейнер, поднявшийся секунду назад, ещё ничего не доказывает: приложение
# может падать на старте и уходить в цикл перезапуска, а `docker compose ps`
# покажет бодрое «Up 1 second». Так однажды и вышло — сломанный граф зависимостей
# Nest прошёл все локальные гейты (в юнит-тестах службы подменены двойниками) и
# положил прод. Поэтому деплой не считается успешным, пока бэкенд не ответил.
echo "→ Жду, пока бэкенд ответит…"
for _ in $(seq 1 30); do
  code=$(ssh "$SERVER" "curl -s -o /dev/null -w '%{http_code}' http://localhost/api/health" 2>/dev/null || echo 000)
  if [ "$code" = "200" ]; then
    echo ""
    echo "✅ Готово! Бэкенд отвечает. Проверь: https://ssi-dev.com"
    exit 0
  fi
  sleep 2
done

echo ""
echo "❌ Бэкенд не ответил за минуту — приложение не поднялось."
echo "   Смотри причину: ssh $SERVER 'cd $REMOTE_DIR && docker compose logs backend --tail 50'"
exit 1
