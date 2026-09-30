#!/usr/bin/env bash
#
# Ручная выкатка релиза Control Like с мака — запасной путь. Обычно выкатывает
# GitHub Actions по push тега X.Y.Z (.github/workflows/release.yml).
#
#   ./deploy.sh 1.2.3                          # через Tailscale (откуда угодно)
#   SERVER=mak@10.80.10.128 ./deploy.sh 1.2.3  # по локальной сети
#
# Ставит уже собранный релиз: образы 1.2.3 должны лежать в GHCR (их собирает release.yml).
# На сервер уходят только docker-compose.yml и scripts/release-deploy.sh из тега 1.2.3,
# дальше всё делает release-deploy.sh. .env и тома Docker не трогаются.
# Один раз на сервере нужен вход в GHCR — см. docs/RELEASE.md.
# Переменные в ssh-командах раскрываются на маке намеренно (SC2029): это пути и версия отсюда.
# shellcheck disable=SC2029

set -euo pipefail

REMOTE_DIR="control_like"
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VERSION_PATTERN='^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'

TS_IP="100.112.211.42"   # Tailscale
LAN_IP="10.80.10.128"    # локальная сеть

version="${1:-}"
if [[ ! "$version" =~ $VERSION_PATTERN ]]; then
  echo "❌ Укажи версию X.Y.Z: ./deploy.sh 1.2.3" >&2
  exit 2
fi

git -C "$PROJECT_DIR" fetch --quiet origin "refs/tags/$version:refs/tags/$version"
compose_file="$(git -C "$PROJECT_DIR" show "$version:docker-compose.yml")"
deploy_script="$(git -C "$PROJECT_DIR" show "$version:scripts/release-deploy.sh")"

# Адрес сервера выбирается автоматически: сначала Tailscale, потом локальная сеть.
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

echo "🚀 Выкатка $version → $SERVER"

remote_tmp="$(ssh "$SERVER" mktemp -d)"
printf '%s\n' "$compose_file" | ssh "$SERVER" "cat > '$remote_tmp/docker-compose.yml'"
printf '%s\n' "$deploy_script" | ssh "$SERVER" "cat > '$remote_tmp/release-deploy.sh'"

ssh "$SERVER" "DEPLOY_DIR=\"\$HOME/$REMOTE_DIR\" bash '$remote_tmp/release-deploy.sh' '$version' '$remote_tmp/docker-compose.yml'; status=\$?; rm -rf '$remote_tmp'; exit \$status"

echo "✅ Готово. Проверь: https://ssi-dev.com"
