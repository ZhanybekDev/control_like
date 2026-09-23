#!/usr/bin/env bash
#
# Выкатка Control Like на самом сервере. Запускается self-hosted раннером
# GitHub Actions (.github/workflows/deploy.yml) из свежего checkout.
#
#   scripts/ci-deploy.sh             # залить код в ~/control_like, пересобрать, дождаться healthy
#   scripts/ci-deploy.sh --dry-run   # только показать, что rsync изменит, ничего не трогая
#
# Каталог выкатки можно переопределить: DEPLOY_DIR=/path scripts/ci-deploy.sh
# .env, тома Docker (база, сессия WhatsApp) и всё из deploy.rsync-filter не трогаются.
# `docker compose down -v` здесь не вызывается никогда: -v стирает том с базой.

set -euo pipefail

SOURCE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEPLOY_DIR="${DEPLOY_DIR:-$HOME/control_like}"
FILTER_FILE="$SOURCE_DIR/scripts/deploy.rsync-filter"
HEALTH_TIMEOUT_SECONDS=120
HEALTH_POLL_SECONDS=5
LOG_TAIL_LINES=100

dry_run=false
case "${1:-}" in
  "") ;;
  --dry-run) dry_run=true ;;
  *) echo "Неизвестный аргумент: $1 (ожидается --dry-run или ничего)" >&2; exit 2 ;;
esac

if [ ! -f "$DEPLOY_DIR/.env" ]; then
  echo "❌ Нет $DEPLOY_DIR/.env — без секретов стек не поднимется. Выкатка остановлена." >&2
  exit 1
fi

rsync_flags=(-a --delete --itemize-changes --filter="merge $FILTER_FILE")
if [ "$dry_run" = true ]; then
  rsync_flags+=(--dry-run)
fi

echo "→ rsync $SOURCE_DIR/ → $DEPLOY_DIR/ (dry-run: $dry_run)"
rsync "${rsync_flags[@]}" "$SOURCE_DIR/" "$DEPLOY_DIR/"

if [ "$dry_run" = true ]; then
  echo "✓ Dry-run: ничего не изменено."
  exit 0
fi

cd "$DEPLOY_DIR"

echo "→ docker compose up -d --build"
docker compose up -d --build

health_of() {
  local container_id
  container_id="$(docker compose ps -q "$1")"
  if [ -z "$container_id" ]; then
    echo "missing"
    return
  fi
  docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}no-healthcheck{{end}}' "$container_id"
}

echo "→ Жду healthy у postgres и backend (до ${HEALTH_TIMEOUT_SECONDS} с)…"
deadline=$((SECONDS + HEALTH_TIMEOUT_SECONDS))
while true; do
  postgres_health="$(health_of postgres)"
  backend_health="$(health_of backend)"
  echo "  postgres: $postgres_health, backend: $backend_health"
  if [ "$postgres_health" = "healthy" ] && [ "$backend_health" = "healthy" ]; then
    break
  fi
  if [ "$SECONDS" -ge "$deadline" ]; then
    echo "❌ Стек не стал healthy за ${HEALTH_TIMEOUT_SECONDS} с." >&2
    docker compose ps
    docker compose logs --tail "$LOG_TAIL_LINES" backend
    exit 1
  fi
  sleep "$HEALTH_POLL_SECONDS"
done

docker compose ps
echo "✅ Выкачено: postgres и backend healthy."
