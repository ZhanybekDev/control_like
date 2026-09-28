#!/bin/sh
# Ставит зависимости в контейнере разработки (docker-compose.dev.yml), только
# если package-lock.json изменился с прошлой установки: node_modules живёт в
# томе, и `npm ci` на каждый старт стоил бы минуту ожидания.
set -e
hash=$(sha1sum package-lock.json | cut -d' ' -f1)
if [ "$(cat node_modules/.lock-hash 2>/dev/null)" != "$hash" ]; then
  npm ci --no-audit --no-fund
  echo "$hash" > node_modules/.lock-hash
fi
