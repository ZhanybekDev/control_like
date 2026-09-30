#!/usr/bin/env bash
#
# Выкатка релиза Control Like на самом сервере: готовые образы из GHCR, без сборки.
# Запускают job deploy в .github/workflows/release.yml (self-hosted раннер) и ./deploy.sh.
#
#   scripts/release-deploy.sh 1.2.3                          # compose-файл из этого checkout
#   scripts/release-deploy.sh 1.2.3 /tmp/x/docker-compose.yml # compose-файл из указанного пути
#
# Каталог стека можно переопределить: DEPLOY_DIR=/path scripts/release-deploy.sh 1.2.3
# От имени каталога зависит имя compose-проекта, а от него — имена томов с базой,
# поэтому по умолчанию это прежний ~/control_like.
# Docker уже должен быть залогинен в ghcr.io (раннер делает это сам, для ./deploy.sh — один раз вручную).
# Версия записывается в APP_VERSION в $DEPLOY_DIR/.env: `docker compose ps/logs/restart`
# в каталоге стека после выкатки работают без лишних переменных.
# `docker compose down -v` здесь не вызывается никогда: -v стирает том с базой.

set -euo pipefail

SOURCE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEPLOY_DIR="${DEPLOY_DIR:-$HOME/control_like}"
VERSION_PATTERN='^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'
RELEASE_SERVICES=(backend frontend)
HEALTH_TIMEOUT_SECONDS=180
HEALTH_POLL_SECONDS=5
LOG_TAIL_LINES=100
HEALTH_URL="http://localhost/api/health"

fail() {
  echo "❌ $*" >&2
  exit 1
}

version="${1:-}"
compose_source="${2:-$SOURCE_DIR/docker-compose.yml}"

[[ "$version" =~ $VERSION_PATTERN ]] || fail "Версия '$version' не в формате X.Y.Z. Использование: $0 1.2.3 [compose-файл]"
[ -f "$compose_source" ] || fail "Нет compose-файла $compose_source"
[ -f "$DEPLOY_DIR/.env" ] || fail "Нет $DEPLOY_DIR/.env — без секретов стек не поднимется. Выкатка остановлена."
docker compose version >/dev/null 2>&1 || fail "Не найден docker compose (плагин Docker CLI) у пользователя $(id -un)"

cd "$DEPLOY_DIR"

previous_version="$(sed -n 's/^APP_VERSION=//p' .env | tail -n 1)"
echo "→ Выкатка $version в $DEPLOY_DIR (сейчас: ${previous_version:-по тегу ещё не выкатывалось})"

# Сначала только скачиваем: нет образа или доступа к GHCR — работающий стек не тронут.
# Файл лежит в каталоге стека, чтобы .env и имя проекта были те же, что при запуске.
cp "$compose_source" docker-compose.yml.next
if ! APP_VERSION="$version" docker compose -f docker-compose.yml.next pull "${RELEASE_SERVICES[@]}"; then
  rm -f docker-compose.yml.next
  fail "Не удалось скачать образы $version из GHCR. Стек не менялся."
fi
mv docker-compose.yml.next docker-compose.yml

# Переписываем содержимое, а не подменяем файл: права и владелец .env остаются прежними.
env_tmp="$(mktemp)"
trap 'rm -f "$env_tmp"' EXIT
{ grep -v '^APP_VERSION=' .env || [ $? -eq 1 ]; } > "$env_tmp"
echo "APP_VERSION=$version" >> "$env_tmp"
cat "$env_tmp" > .env

echo "→ docker compose up -d"
docker compose up -d

# Сервисы без healthcheck (frontend) считаются готовыми, когда running.
service_state() {
  local container_id
  container_id="$(docker compose ps -q "$1")"
  if [ -z "$container_id" ]; then
    echo "missing"
    return
  fi
  docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$container_id"
}

report_failure() {
  docker compose ps
  docker compose logs --tail "$LOG_TAIL_LINES" backend
  if [ -n "$previous_version" ] && [ "$previous_version" != "$version" ]; then
    echo "Откат: Actions → Release → Run workflow → version=$previous_version (или ./deploy.sh $previous_version)." >&2
    echo "Миграции $version уже применены — совместимость старого кода с ними проверь до отката." >&2
  fi
  exit 1
}

services=()
while IFS= read -r service; do
  services+=("$service")
done < <(docker compose config --services)
echo "→ Жду готовности: ${services[*]} (до ${HEALTH_TIMEOUT_SECONDS} с)…"
deadline=$((SECONDS + HEALTH_TIMEOUT_SECONDS))
while true; do
  not_ready=()
  for service in "${services[@]}"; do
    state="$(service_state "$service")"
    if [ "$state" != "healthy" ] && [ "$state" != "running" ]; then
      not_ready+=("$service=$state")
    fi
  done
  if [ "${#not_ready[@]}" -eq 0 ]; then
    break
  fi
  echo "  не готовы: ${not_ready[*]}"
  if [ "$SECONDS" -ge "$deadline" ]; then
    echo "❌ Стек не поднялся за ${HEALTH_TIMEOUT_SECONDS} с." >&2
    report_failure
  fi
  sleep "$HEALTH_POLL_SECONDS"
done

# healthy мог остаться от старого контейнера, если compose его не пересоздал.
for service in "${RELEASE_SERVICES[@]}"; do
  running_image="$(docker inspect -f '{{.Config.Image}}' "$(docker compose ps -q "$service")")"
  if [[ "$running_image" != *":$version" ]]; then
    echo "❌ $service запущен из $running_image, а ожидался тег $version." >&2
    report_failure
  fi
done

# Путь пользователя: nginx фронтенда → backend.
if ! curl -fsS -o /dev/null "$HEALTH_URL"; then
  echo "❌ $HEALTH_URL не отвечает 200 через nginx." >&2
  report_failure
fi

docker compose ps
echo "✅ Выкачено $version: все сервисы готовы, $HEALTH_URL отвечает."
