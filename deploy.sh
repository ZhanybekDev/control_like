#!/usr/bin/env bash
#
# РУЧНОЙ деплой Control Like на прод-сервер — запасной путь.
#
# Основной путь — `git push origin main`: GitHub Actions проверяет код и
# выкатывает его сам (см. docs/DEPLOY.md). Этот скрипт заливает РАБОЧЕЕ ДЕРЕВО
# мака, включая незакоммиченное, — пользоваться, когда GitHub недоступен.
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

echo "→ [1/2] Заливаю код на сервер..."
# --delete: файлы, удалённые/переименованные локально, удаляются и на сервере.
# Без него старые файлы копятся на сервере и ломают чистую Docker-сборку
# (tsc в контейнере видит битые импорты в осиротевших модулях).
rsync -az --delete \
  --exclude-from="$PROJECT_DIR/scripts/rsync-excludes.txt" \
  "$PROJECT_DIR/" "$SERVER:$REMOTE_DIR/"

echo "→ [2/2] Пересобираю на сервере..."
# REMOTE_DIR — константа этого скрипта, раскрыть её на маке и нужно.
# shellcheck disable=SC2029
ssh "$SERVER" "cd $REMOTE_DIR && ./scripts/server-release.sh"
