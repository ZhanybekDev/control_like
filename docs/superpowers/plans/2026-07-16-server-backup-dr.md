# Бэкапы, харденинг и восстановление сервера — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Поднять ежедневные шифрованные бэкапы двух Docker-стеков в Backblaze B2 с доказанным восстановлением и громким оповещением об отказе, затем закрыть порты и парольный SSH.

**Architecture:** `restic` пишет в B2 по systemd-таймеру. Скрипт снимает `pg_dump -Fc` обеих баз, валидирует дампы до заливки, добавляет `uploads`, оба `.env` и учётку туннеля. Отказ ловится через dead man's switch на healthchecks.io. Отдельный еженедельный таймер разворачивает свежий снапшот в одноразовый контейнер и проверяет данные smoke-запросом. Харденинг идёт **последним** — сначала должна существовать возможность откатиться.

**Tech Stack:** Ubuntu 24.04.4, Docker Compose, PostgreSQL 17.10 (`postgres:17-alpine`), restic, systemd timers, Backblaze B2 (S3 API), healthchecks.io

**Спека:** `docs/superpowers/specs/2026-07-16-server-backup-dr-design.md`

## Global Constraints

- Все скрипты — `set -euo pipefail`. Молчаливая деградация запрещена (NO FALLBACKS): любая ошибка = ненулевой exit = алерт
- Секреты только в `/etc/backup/backup.env`, `chmod 600`, владелец `root`. Никогда в git, никогда в аргументах команд
- Порядок нерушим: **бэкапы работают и доказаны → только потом харденинг.** Не менять сеть и SSH на системе, которую нельзя восстановить
- `docker-compose.yml` правится **на маке**, не на сервере — на сервере затрётся следующим `./deploy.sh`
- Точные имена: контейнеры `control_like-postgres-1` (user `postgres`, db `control_like`), `golden_shop-postgres-1` (user `goldenshop`, db `golden_shop`)
- Сервер: `ssh mak@100.112.211.42` (Tailscale) или `mak@10.80.10.128` (LAN)

---

### Task 1: Внешние аккаунты, ключи и репозиторий restic

**Требует участия пользователя** — нужны логины в Cloudflare и healthchecks.io, которых у агента нет.

**Files:**
- Create: `/etc/backup/backup.env` (на сервере, `600`, root)

**Interfaces:**
- Produces: рабочий репозиторий restic в B2; переменные `RESTIC_REPOSITORY`, `RESTIC_PASSWORD`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `HC_URL`, `HC_RESTORE_URL` — их читают Task 2 и Task 4

- [ ] **Шаг 1: Пользователь создаёт B2-бакет и application key**

Регистрация на backblaze.com (Backblaze B2). Карту на бесплатном тарифе не просят.
B2 Cloud Storage → Buckets → Create a Bucket:
- Bucket Unique Name: `ssi-backup-<любой-суффикс>` (имя глобально уникально во всём B2 — если `ssi-backup` занят, добавить суффикс)
- Files in Bucket are: **Private**
- Default Encryption: **Enable** (SSE-B2)

После создания на странице бакета записать **Endpoint** — строку вида `s3.us-west-004.backblazeb2.com` (регион зависит от аккаунта, у всех разный — не угадывать, взять фактический).

Затем App Keys → Add a New Application Key:
- Name: `ssi-backup-restic`
- Allow access to Bucket(s): **только `ssi-backup-...`** (не мастер-ключ)
- Type of Access: **Read and Write**

Записать: `keyID`, `applicationKey` (показывается **один раз** — не закрывать страницу, не переписав) и полное имя бакета.

- [ ] **Шаг 2: Пользователь создаёт две проверки на healthchecks.io**

Регистрация на healthchecks.io, канал уведомлений — email `backend.dev@amzprof.org`.
Создать два check'а:
- `ssi-backup-nightly`: period 1 day, grace 2 hours
- `ssi-restore-weekly`: period 1 week, grace 1 day

Записать ping URL каждого (вида `https://hc-ping.com/<uuid>`).

- [ ] **Шаг 3: Сгенерировать пароль restic и положить в эскроу**

На маке:

```bash
openssl rand -base64 32
```

Пароль сохранить в **двух** местах вне сервера:
1. Apple Keychain (Связка ключей → новый пароль, имя `restic ssi-backup`) — синхронизируется в iCloud, переживёт смерть мака
2. Распечатать и положить в надёжное место

**Не** класть в `~/Desktop/СЕРВЕР — как управлять.md`: файл в открытом виде рядом с маком, от пожара не спасёт. Потеря этого пароля = потеря всех бэкапов.

- [ ] **Шаг 4: Установить restic на сервер**

```bash
ssh mak@100.112.211.42 'sudo apt-get update -qq && sudo apt-get install -y restic && restic version'
```

Ожидается: `restic 0.16.x` или новее.

- [ ] **Шаг 5: Создать /etc/backup/backup.env**

Значения в угловых скобках — реальные секреты из шагов 1-3.

`RESTIC_REPOSITORY` — S3-совместимый URL B2: `s3:https://<ENDPOINT>/<ИМЯ_БАКЕТА>`, где `<ENDPOINT>` и имя бакета из шага 1. `AWS_ACCESS_KEY_ID` = B2 `keyID`, `AWS_SECRET_ACCESS_KEY` = B2 `applicationKey`.

```bash
ssh mak@100.112.211.42 'sudo install -d -m 700 -o root -g root /etc/backup && sudo tee /etc/backup/backup.env > /dev/null' <<'ENVEOF'
export RESTIC_REPOSITORY=s3:https://<ENDPOINT>/<ИМЯ_БАКЕТА>
export RESTIC_PASSWORD=<ПАРОЛЬ_ИЗ_ШАГА_3>
export AWS_ACCESS_KEY_ID=<B2_keyID>
export AWS_SECRET_ACCESS_KEY=<B2_applicationKey>
export HC_URL=https://hc-ping.com/<UUID_NIGHTLY>
export HC_RESTORE_URL=https://hc-ping.com/<UUID_RESTORE>
ENVEOF
ssh mak@100.112.211.42 'sudo chmod 600 /etc/backup/backup.env && sudo chown root:root /etc/backup/backup.env && sudo ls -l /etc/backup/backup.env'
```

Ожидается: `-rw------- 1 root root`

- [ ] **Шаг 6: Проверить, что репозитория ещё нет (должно упасть)**

```bash
ssh mak@100.112.211.42 'sudo bash -c "source /etc/backup/backup.env && restic snapshots"'
```

Ожидается: FAIL — `Fatal: unable to open config file` / `repository does not exist`. Это подтверждает, что мы смотрим в пустой бакет, а не в чужой.

- [ ] **Шаг 7: Инициализировать репозиторий**

```bash
ssh mak@100.112.211.42 'sudo bash -c "source /etc/backup/backup.env && restic init"'
```

Ожидается: `created restic repository <id> at s3:...`

- [ ] **Шаг 8: Проверить, что репозиторий доступен**

```bash
ssh mak@100.112.211.42 'sudo bash -c "source /etc/backup/backup.env && restic snapshots"'
```

Ожидается: PASS, пустой список снапшотов. Связка B2 + application key + пароль работает.

---

### Task 2: Скрипт бэкапа с валидацией дампов

**Files:**
- Create: `/usr/local/bin/ssi-backup.sh` (на сервере, `750`, root)
- Create: `/var/backups/pgdump/` (staging, `700`, root)

**Interfaces:**
- Consumes: `/etc/backup/backup.env` из Task 1
- Produces: снапшот restic с тегом `nightly`, содержащий `/var/backups/pgdump/control_like.dump`, `/var/backups/pgdump/golden_shop.dump`, `/home/mak/golden_shop/uploads`, оба `.env`, `/etc/cloudflared`. Пути фиксированы — Task 4 их читает

- [ ] **Шаг 1: Создать staging-каталог**

Фиксированный путь, а не `mktemp` — иначе путь в снапшоте меняется каждый раз и ломает дедупликацию и сравнение снапшотов.

```bash
ssh mak@100.112.211.42 'sudo install -d -m 700 -o root -g root /var/backups/pgdump && sudo ls -ld /var/backups/pgdump'
```

Ожидается: `drwx------ 2 root root`

- [ ] **Шаг 2: Написать скрипт**

```bash
ssh mak@100.112.211.42 'sudo tee /usr/local/bin/ssi-backup.sh > /dev/null' <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

source /etc/backup/backup.env

STAGE=/var/backups/pgdump

hc() {
  curl -fsS -m 10 --retry 3 -o /dev/null "${HC_URL}${1:-}" || true
}

cleanup() {
  rc=$?
  rm -f "$STAGE"/*.dump
  if [ "$rc" -ne 0 ]; then
    hc /fail
  fi
  exit "$rc"
}
trap cleanup EXIT

hc /start

# 1. Дампы. -Fc = custom format, переносится между версиями PG
docker exec control_like-postgres-1 pg_dump -U postgres -Fc -d control_like > "$STAGE/control_like.dump"
docker exec golden_shop-postgres-1  pg_dump -U goldenshop -Fc -d golden_shop  > "$STAGE/golden_shop.dump"

# 2. Валидация ДО заливки: битый дамп не должен вытеснить живой.
#    pg_restore запускаем внутри контейнера — на хосте нет postgres-client.
for f in "$STAGE/control_like.dump" "$STAGE/golden_shop.dump"; do
  if [ ! -s "$f" ]; then
    echo "ОШИБКА: пустой дамп $f" >&2
    exit 1
  fi
  docker exec -i control_like-postgres-1 pg_restore --list > /dev/null < "$f"
done

# 3. Бэкап
restic backup \
  --tag nightly \
  --host control-like \
  "$STAGE" \
  /home/mak/golden_shop/uploads \
  /home/mak/control_like/.env \
  /home/mak/golden_shop/.env \
  /etc/cloudflared

# 4. Ретенция
restic forget --tag nightly --keep-daily 30 --keep-weekly 8 --keep-monthly 12 --prune

# 5. Успех
hc
EOF
ssh mak@100.112.211.42 'sudo chmod 750 /usr/local/bin/ssi-backup.sh && sudo chown root:root /usr/local/bin/ssi-backup.sh'
```

- [ ] **Шаг 3: Проверить, что валидация ловит битый дамп (тест до реального прогона)**

Подсовываем заведомо мусорный дамп и убеждаемся, что скрипт падает, а не заливает его.

```bash
ssh mak@100.112.211.42 'sudo bash -c "echo мусор > /var/backups/pgdump/control_like.dump && docker exec -i control_like-postgres-1 pg_restore --list < /var/backups/pgdump/control_like.dump"' ; echo "exit=$?"
```

Ожидается: FAIL, ненулевой `exit`, сообщение вида `did not find magic string in file header`. Значит проверка в шаге 2 реально работает.

```bash
ssh mak@100.112.211.42 'sudo rm -f /var/backups/pgdump/*.dump'
```

- [ ] **Шаг 4: Первый прогон вручную**

```bash
ssh mak@100.112.211.42 'sudo /usr/local/bin/ssi-backup.sh && echo "ИТОГ: exit=0"'
```

Ожидается: `Files: N new`, `snapshot <id> saved`, `ИТОГ: exit=0`

- [ ] **Шаг 5: Проверить содержимое снапшота**

```bash
ssh mak@100.112.211.42 'sudo bash -c "source /etc/backup/backup.env && restic snapshots && restic ls latest | grep -E \"(dump|\.env|cloudflared|uploads)\" | head -20"'
```

Ожидается: один снапшот; в списке видны `control_like.dump`, `golden_shop.dump`, оба `.env`, файлы `/etc/cloudflared`, файлы `uploads`. Если чего-то нет — набор из спеки не собран, чинить здесь.

- [ ] **Шаг 6: Убедиться, что staging очищен**

```bash
ssh mak@100.112.211.42 'sudo ls -A /var/backups/pgdump'
```

Ожидается: пусто. Дампы с секретами не должны валяться на диске между прогонами.

---

### Task 3: Автоматизация — systemd-таймер и dead man's switch

**Files:**
- Create: `/etc/systemd/system/ssi-backup.service`
- Create: `/etc/systemd/system/ssi-backup.timer`

**Interfaces:**
- Consumes: `/usr/local/bin/ssi-backup.sh` из Task 2

- [ ] **Шаг 1: Создать unit сервиса**

```bash
ssh mak@100.112.211.42 'sudo tee /etc/systemd/system/ssi-backup.service > /dev/null' <<'EOF'
[Unit]
Description=Ежедневный бэкап control_like и golden_shop в B2
After=docker.service network-online.target
Requires=docker.service

[Service]
Type=oneshot
ExecStart=/usr/local/bin/ssi-backup.sh
EOF
```

- [ ] **Шаг 2: Создать таймер**

`Persistent=true` — если ПК был выключен в 03:30, задача догонится при включении, а не потеряется молча.
`RandomizedDelaySec` — чтобы не бить в B2 ровно в секунду вместе со всем миром.

```bash
ssh mak@100.112.211.42 'sudo tee /etc/systemd/system/ssi-backup.timer > /dev/null' <<'EOF'
[Unit]
Description=Запуск ssi-backup ежедневно в 03:30

[Timer]
OnCalendar=*-*-* 03:30:00
Persistent=true
RandomizedDelaySec=10m

[Install]
WantedBy=timers.target
EOF
```

- [ ] **Шаг 3: Включить таймер**

```bash
ssh mak@100.112.211.42 'sudo systemctl daemon-reload && sudo systemctl enable --now ssi-backup.timer && systemctl list-timers ssi-backup.timer --no-pager'
```

Ожидается: строка с `ssi-backup.timer` и датой следующего запуска — завтра 03:30.

- [ ] **Шаг 4: Прогнать через systemd и проверить журнал**

```bash
ssh mak@100.112.211.42 'sudo systemctl start ssi-backup.service && sudo systemctl status ssi-backup.service --no-pager | head -8'
```

Ожидается: `Main PID: ... (code=exited, status=0/SUCCESS)`. Если `status=1/FAILURE` — смотреть `journalctl -u ssi-backup -n 50`.

- [ ] **Шаг 5: Проверить, что healthchecks получил пинг**

Открыть дашборд healthchecks.io.
Ожидается: `ssi-backup-nightly` зелёный, «Last ping: a few seconds ago».

- [ ] **Шаг 6: Проверить, что отказ действительно кричит**

Это самая важная проверка задачи: dead man's switch, который не срабатывает, — это и есть иллюзия бэкапа.
Ломаем пароль репозитория во временной копии окружения и смотрим на реакцию.

```bash
ssh mak@100.112.211.42 'sudo bash -c "
  cp /etc/backup/backup.env /root/backup.env.bak
  sed -i \"s|^export RESTIC_PASSWORD=.*|export RESTIC_PASSWORD=заведомо-неверный|\" /etc/backup/backup.env
  /usr/local/bin/ssi-backup.sh; echo \"exit=\$?\"
  cp /root/backup.env.bak /etc/backup/backup.env
  rm -f /root/backup.env.bak
"'
```

Ожидается: FAIL, `exit=1`, сообщение restic `wrong password`.
Затем в дашборде healthchecks: `ssi-backup-nightly` становится **красным**, на почту приходит письмо.

- [ ] **Шаг 7: Убедиться, что пароль восстановлен и всё снова зелёное**

```bash
ssh mak@100.112.211.42 'sudo /usr/local/bin/ssi-backup.sh && echo "ИТОГ: exit=0"'
```

Ожидается: `exit=0`, healthchecks снова зелёный. **Не переходить к следующей задаче, пока не зелёный.**

---

### Task 4: Автотест восстановления

**Files:**
- Create: `/usr/local/bin/ssi-restore-test.sh` (`750`, root)
- Create: `/etc/systemd/system/ssi-restore-test.service`
- Create: `/etc/systemd/system/ssi-restore-test.timer`

**Interfaces:**
- Consumes: снапшоты с тегом `nightly` из Task 2; `HC_RESTORE_URL` из Task 1
- Smoke-таблицы (проверены по фактической схеме 2026-07-16): `control_like.account` (40 строк), `golden_shop.products` (200 строк)

- [ ] **Шаг 1: Написать скрипт**

`--no-owner` обязателен: роли `goldenshop` в одноразовом контейнере не существует.

```bash
ssh mak@100.112.211.42 'sudo tee /usr/local/bin/ssi-restore-test.sh > /dev/null' <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

source /etc/backup/backup.env

TMP=$(mktemp -d)
CONT="ssi-restore-test-$$"

cleanup() {
  rc=$?
  docker rm -f "$CONT" > /dev/null 2>&1 || true
  rm -rf "$TMP"
  if [ "$rc" -ne 0 ]; then
    curl -fsS -m 10 --retry 3 -o /dev/null "${HC_RESTORE_URL}/fail" || true
  fi
  exit "$rc"
}
trap cleanup EXIT

# 1. Достаём последний снапшот
restic restore latest --tag nightly --target "$TMP" --include /var/backups/pgdump

# 2. Одноразовый postgres той же версии, что боевой
docker run --rm -d --name "$CONT" -e POSTGRES_PASSWORD=restore-test postgres:17-alpine > /dev/null

ready=0
for _ in $(seq 1 60); do
  if docker exec "$CONT" pg_isready -U postgres > /dev/null 2>&1; then ready=1; break; fi
  sleep 1
done
if [ "$ready" -ne 1 ]; then
  echo "ОШИБКА: тестовый postgres не поднялся за 60с" >&2
  exit 1
fi

check() {
  db=$1; dump=$2; table=$3
  docker exec "$CONT" psql -U postgres -q -c "CREATE DATABASE $db;"
  docker exec -i "$CONT" pg_restore -U postgres --no-owner -d "$db" < "$TMP/var/backups/pgdump/$dump"
  n=$(docker exec "$CONT" psql -U postgres -d "$db" -tAc "SELECT count(*) FROM $table;" | tr -d '[:space:]')
  # Содержательная проверка: строки на месте, а не «команда не упала»
  if [ "$n" -le 0 ]; then
    echo "ОШИБКА: $db.$table восстановилась пустой (count=$n)" >&2
    exit 1
  fi
  echo "OK: $db.$table = $n строк"
}

check control_like control_like.dump account
check golden_shop  golden_shop.dump  products

curl -fsS -m 10 --retry 3 -o /dev/null "$HC_RESTORE_URL" || true
EOF
ssh mak@100.112.211.42 'sudo chmod 750 /usr/local/bin/ssi-restore-test.sh && sudo chown root:root /usr/local/bin/ssi-restore-test.sh'
```

- [ ] **Шаг 2: Прогнать вручную**

```bash
ssh mak@100.112.211.42 'sudo /usr/local/bin/ssi-restore-test.sh && echo "ИТОГ: exit=0"'
```

Ожидается:
```
OK: control_like.account = 40 строк
OK: golden_shop.products = 200 строк
ИТОГ: exit=0
```
Числа могут отличаться от 40/200 (данные живут), но обязаны быть > 0.

- [ ] **Шаг 3: Проверить, что smoke-проверка ловит пустую базу**

Убеждаемся, что тест не «зелёный всегда». Проверяем логику порога на заведомо пустой таблице.

```bash
ssh mak@100.112.211.42 'sudo bash -c "
  docker run --rm -d --name smoke-neg -e POSTGRES_PASSWORD=x postgres:17-alpine > /dev/null
  for _ in \$(seq 1 30); do docker exec smoke-neg pg_isready -U postgres > /dev/null 2>&1 && break; sleep 1; done
  docker exec smoke-neg psql -U postgres -q -c \"CREATE TABLE account(id int);\"
  n=\$(docker exec smoke-neg psql -U postgres -tAc \"SELECT count(*) FROM account;\" | tr -d \"[:space:]\")
  echo \"count=\$n\"
  if [ \"\$n\" -le 0 ]; then echo \"ПРОВЕРКА СРАБОТАЛА: пустая таблица распознана\"; fi
  docker rm -f smoke-neg > /dev/null
"'
```

Ожидается: `count=0` и `ПРОВЕРКА СРАБОТАЛА: пустая таблица распознана`.

- [ ] **Шаг 4: Создать таймер (еженедельно, воскресенье 04:30)**

Со сдвигом на час после ночного бэкапа, чтобы не пересекаться.

```bash
ssh mak@100.112.211.42 'sudo tee /etc/systemd/system/ssi-restore-test.service > /dev/null' <<'EOF'
[Unit]
Description=Еженедельная проверка восстановления из бэкапа
After=docker.service network-online.target
Requires=docker.service

[Service]
Type=oneshot
ExecStart=/usr/local/bin/ssi-restore-test.sh
EOF
ssh mak@100.112.211.42 'sudo tee /etc/systemd/system/ssi-restore-test.timer > /dev/null' <<'EOF'
[Unit]
Description=Запуск проверки восстановления по воскресеньям

[Timer]
OnCalendar=Sun *-*-* 04:30:00
Persistent=true
RandomizedDelaySec=15m

[Install]
WantedBy=timers.target
EOF
ssh mak@100.112.211.42 'sudo systemctl daemon-reload && sudo systemctl enable --now ssi-restore-test.timer && systemctl list-timers ssi-restore-test.timer --no-pager'
```

Ожидается: строка таймера с датой ближайшего воскресенья.

- [ ] **Шаг 5: Добавить ежемесячную проверку целостности B2**

`restic check --read-data` читает данные из облака целиком, а не только метаданные — ловит порчу на стороне хранилища.

```bash
ssh mak@100.112.211.42 'sudo tee /etc/systemd/system/ssi-restic-check.service > /dev/null' <<'EOF'
[Unit]
Description=Ежемесячная проверка целостности репозитория restic

[Service]
Type=oneshot
ExecStart=/bin/bash -c "source /etc/backup/backup.env && restic check --read-data"
EOF
ssh mak@100.112.211.42 'sudo tee /etc/systemd/system/ssi-restic-check.timer > /dev/null' <<'EOF'
[Unit]
Description=Запуск restic check ежемесячно

[Timer]
OnCalendar=*-*-01 05:00:00
Persistent=true

[Install]
WantedBy=timers.target
EOF
ssh mak@100.112.211.42 'sudo systemctl daemon-reload && sudo systemctl enable --now ssi-restic-check.timer && sudo systemctl start ssi-restic-check.service && sudo systemctl status ssi-restic-check.service --no-pager | head -6'
```

Ожидается: `status=0/SUCCESS`, в журнале `no errors were found`.

---

### Task 5: Ручной DR-drill и runbook

**Files:**
- Modify: `/Users/mak/Desktop/СЕРВЕР — как управлять.md` — новый раздел «8. Если всё накрылось — восстановление с нуля»

**Interfaces:**
- Consumes: рабочие бэкапы из Task 2-4

- [ ] **Шаг 1: Провести drill — восстановить .env из бэкапа в отдельный каталог**

Проверяем именно то, что в катастрофу нужно первым и что легко упустить: секреты и учётка туннеля.

```bash
ssh mak@100.112.211.42 'sudo bash -c "
  source /etc/backup/backup.env
  rm -rf /tmp/drill && mkdir -p /tmp/drill
  restic restore latest --target /tmp/drill --include /home/mak/golden_shop/.env --include /etc/cloudflared
  find /tmp/drill -type f | sed \"s|/tmp/drill||\"
  rm -rf /tmp/drill
"'
```

Ожидается: в списке `/home/mak/golden_shop/.env`, `/etc/cloudflared/config.yml` и `/etc/cloudflared/2d598399-2441-4e13-a108-aa1c76547e06.json`. Без последнего туннель на новой машине не поднять.

- [ ] **Шаг 2: Зафиксировать реальное время восстановления**

Замерить, сколько занял `ssi-restore-test.sh` из Task 4:

```bash
ssh mak@100.112.211.42 'sudo bash -c "time /usr/local/bin/ssi-restore-test.sh" 2>&1 | tail -4'
```

Записать полученное `real` — это фактическая цифра для runbook вместо догадки.

- [ ] **Шаг 3: Дописать раздел в шпаргалку**

Добавить в конец `~/Desktop/СЕРВЕР — как управлять.md` (перед строкой `*Настроено: июль 2026...*`) раздел «8. Если всё накрылось — восстановление с нуля» со следующим содержанием:

- Предупреждение: пароль restic — в Связке ключей (`restic ssi-backup`) и на бумаге. Без него бэкапы бесполезны
- Шаги: новая машина → Ubuntu 24.04 → `apt install docker.io docker-compose-v2 restic` → Tailscale → cloudflared
- Достать пароль из Keychain, воссоздать `/etc/backup/backup.env` (B2 application key — в аккаунте Backblaze, можно перевыпустить)
- `restic restore latest --target /` — вернёт `.env` обоих проектов и `/etc/cloudflared`
- Склонировать код из приватных репозиториев GitHub (Task 6)
- `docker compose up -d` в обоих проектах
- `pg_restore -U postgres --no-owner -d control_like /var/backups/pgdump/control_like.dump` и аналогично для `golden_shop`
- Проверка: открываются `control-like.ssi-dev.com` и `gold.ssi-dev.com`
- Реальное время из шага 2

Раздел писать в расчёте на состояние «паника, воскресенье, ничего не помню» — только команды, без рассуждений.

- [ ] **Шаг 4: Проверить читаемость раздела**

Прочитать написанное глазами человека, у которого сгорел ПК. Каждая команда должна копироваться и работать без додумывания. Если где-то нужно «догадаться» — переписать.

---

### Task 6: Код в приватные git-репозитории

**Files:**
- Modify: `~/Desktop/ССИ/control_like/.git/config` (добавление remote)
- Create: `~/Desktop/all_project/golden_shop/.gitignore` (если отсутствует)

**Interfaces:**
- Produces: копия исходников вне квартиры — закрывает последний пункт набора из спеки

- [ ] **Шаг 1: Проверить, что .env не попадёт в репозиторий**

Критично: в `.env` лежат боевые секреты, приватный репозиторий их не оправдывает.

```bash
cd ~/Desktop/ССИ/control_like && git check-ignore -v .env backend/.env 2>&1; echo "---"; git ls-files | grep -E '(^|/)\.env$' || echo "ЧИСТО: .env не отслеживается"
```

Ожидается: `ЧИСТО: .env не отслеживается`. Если `.env` в списке отслеживаемых — остановиться и вычистить историю до создания remote.

- [ ] **Шаг 2: Пользователь создаёт два приватных репозитория на GitHub**

`control_like` и `golden_shop`, оба **private**, без README/лицензии.

- [ ] **Шаг 3: Привязать remote и запушить control_like**

```bash
cd ~/Desktop/ССИ/control_like
git remote add origin git@github.com:<USER>/control_like.git
git push -u origin main
git push origin feature/auth
git push origin chore/backup-dr-spec
```

Ожидается: три ветки на GitHub.

- [ ] **Шаг 4: Инициализировать golden_shop под git**

```bash
cd ~/Desktop/all_project/golden_shop
git status 2>/dev/null || git init -b main
printf '.env\nnode_modules/\nuploads/\ndist/\n' >> .gitignore
sort -u .gitignore -o .gitignore
git add -A && git status --short | head -20
```

Перед коммитом глазами проверить вывод: в списке **не должно быть** `.env`, `node_modules`, `uploads`.

- [ ] **Шаг 5: Закоммитить и запушить golden_shop**

```bash
cd ~/Desktop/all_project/golden_shop
git commit -q -m "chore: initial import of golden_shop source"
git remote add origin git@github.com:<USER>/golden_shop.git
git push -u origin main
```

- [ ] **Шаг 6: Убедиться, что секреты не уехали**

```bash
cd ~/Desktop/all_project/golden_shop && git ls-files | grep -E '(^|/)\.env$' && echo "ТРЕВОГА: .env в репозитории" || echo "ЧИСТО"
cd ~/Desktop/ССИ/control_like && git ls-files | grep -E '(^|/)\.env$' && echo "ТРЕВОГА: .env в репозитории" || echo "ЧИСТО"
```

Ожидается: `ЧИСТО` дважды. При «ТРЕВОГЕ» — удалить файл из индекса, переписать историю, перевыпустить утекшие секреты.

---

### Task 7: Харденинг

**Выполнять только после того, как Task 2-5 зелёные.** Это первая задача, меняющая поведение системы, и делать её без рабочих бэкапов — ровно та ошибка, ради которой всё затевалось.

**Files:**
- Modify: `~/Desktop/ССИ/control_like/docker-compose.yml` (на маке — на сервере затрётся деплоем)
- Modify: `docker-compose.yml` проекта `golden_shop` (путь определяется в шаге 1)
- Modify: `/etc/ssh/sshd_config.d/99-hardening.conf` (создание)

- [ ] **Шаг 1: Выяснить, как деплоится golden_shop**

`~/golden_shop` на сервере **не** под git, и способ его обновления неизвестен. Правка не в том месте либо затрётся, либо разойдётся с источником.

```bash
ls -la ~/Desktop/all_project/golden_shop/ | head -20
ls ~/Desktop/all_project/golden_shop/deploy.sh 2>/dev/null && echo "есть deploy.sh" || echo "deploy.sh нет"
ssh mak@100.112.211.42 'ls -la ~/golden_shop | head -20'
```

По результату выбрать: править на маке и деплоить, либо (если источник живёт только на сервере) править на сервере и синхронизировать на мак. Решение записать в шпаргалку — сейчас его там нет.

- [ ] **Шаг 2: Доказать, что порты сейчас открыты локальной сети**

Проверка «до». Выполнять с мака, находясь в одной сети с ПК.

```bash
for p in 80 8090 3001; do
  printf "порт %s: " "$p"
  curl -sS -m 5 -o /dev/null -w '%{http_code}\n' "http://10.80.10.128:$p" 2>&1 || echo "недоступен"
done
```

Ожидается: HTTP-коды (`200`/`301`/`404`), то есть порты **отвечают** кому угодно в локалке. Это состояние, которое чиним.

- [ ] **Шаг 3: Привязать порты к 127.0.0.1**

В `~/Desktop/ССИ/control_like/docker-compose.yml` заменить публикацию портов:

```yaml
    ports:
      - "127.0.0.1:80:80"
```

В `docker-compose.yml` проекта `golden_shop` (путь из шага 1):

```yaml
    ports:
      - "127.0.0.1:8090:80"
```
```yaml
    ports:
      - "127.0.0.1:3001:3000"
```

Cloudflared ходит в `localhost` с того же хоста — туннелю это безразлично.

- [ ] **Шаг 4: Задеплоить и проверить, что порты закрылись**

```bash
cd ~/Desktop/ССИ/control_like && ./deploy.sh
```

Затем повторить проверку из шага 2:

```bash
for p in 80 8090 3001; do
  printf "порт %s: " "$p"
  curl -sS -m 5 -o /dev/null -w '%{http_code}\n' "http://10.80.10.128:$p" 2>&1 || echo "ЗАКРЫТ"
done
```

Ожидается: `ЗАКРЫТ` для всех трёх (`Connection refused`). Это доказательство, что правка сработала.

- [ ] **Шаг 5: Проверить, что приложения снаружи живы**

Обязательный шаг: закрыть порты и сломать боевые приложения — не победа.

```bash
for u in https://control-like.ssi-dev.com https://gold.ssi-dev.com https://gold-api.ssi-dev.com; do
  printf "%s -> " "$u"
  curl -sS -m 10 -o /dev/null -w '%{http_code}\n' "$u"
done
```

Ожидается: рабочие коды (`200`/`301`/`401`/`404` — но **не** `502`/`523`). `502` означает, что туннель потерял бэкенд — немедленно откатить шаг 3 и разобраться.

- [ ] **Шаг 6: Настроить ufw, не отрезав себя**

Порядок критичен. `allow` идёт **до** `enable`, иначе текущая SSH-сессия рвётся.
Отдельно нужен `allow in on tailscale0` — иначе `default deny incoming` убьёт доступ через Tailscale, то есть ровно ту дорогу из кафе.

```bash
ssh mak@100.112.211.42 'sudo bash -c "
  ufw allow 22/tcp
  ufw allow in on tailscale0
  ufw default deny incoming
  ufw default allow outgoing
  ufw --force enable
  ufw status verbose
"'
```

Ожидается: `Status: active`, правила для `22/tcp` и `tailscale0` в списке.

- [ ] **Шаг 7: Проверить, что SSH через Tailscale выжил**

Новое соединение, а не текущее — текущее могло уцелеть по established-правилу.

```bash
ssh -o ConnectTimeout=10 mak@100.112.211.42 'echo "SSH через Tailscale жив"'
```

Ожидается: `SSH через Tailscale жив`. Если тишина — зайти по LAN `mak@10.80.10.128` и `sudo ufw allow in on tailscale0`.

- [ ] **Шаг 8: Доказать, что парольный вход сейчас разрешён**

Проверка «до».

```bash
ssh -o BatchMode=yes -o PubkeyAuthentication=no -o PreferredAuthentications=password mak@100.112.211.42 'echo нет' 2>&1 | head -2
```

Ожидается: `Permission denied (publickey,password)` — в списке методов присутствует `password`, то есть парольный вход открыт.

- [ ] **Шаг 9: Отключить парольный вход**

Отдельный файл в `sshd_config.d`, а не правка основного конфига — переживёт обновление пакета.

```bash
ssh mak@100.112.211.42 'sudo tee /etc/ssh/sshd_config.d/99-hardening.conf > /dev/null' <<'EOF'
PasswordAuthentication no
KbdInteractiveAuthentication no
EOF
ssh mak@100.112.211.42 'sudo sshd -t && echo "конфиг валиден" && sudo systemctl reload ssh'
```

Ожидается: `конфиг валиден`. Если `sshd -t` ругнулся — **не перезагружать** ssh, чинить конфиг.

- [ ] **Шаг 10: Проверить, что пароль больше не принимается, а ключ работает**

```bash
ssh -o BatchMode=yes -o PubkeyAuthentication=no -o PreferredAuthentications=password mak@100.112.211.42 'echo нет' 2>&1 | head -2
echo "--- а по ключу: ---"
ssh -o BatchMode=yes mak@100.112.211.42 'echo "вход по ключу работает"'
```

Ожидается: `Permission denied (publickey)` — **без** `password` в списке; и `вход по ключу работает`.

- [ ] **Шаг 11: Закрыть права на golden_shop/.env**

```bash
ssh mak@100.112.211.42 'chmod 600 ~/golden_shop/.env && ls -l ~/control_like/.env ~/golden_shop/.env'
```

Ожидается: `-rw-------` у обоих.

- [ ] **Шаг 12: Финальная проверка — приложения и бэкап живы после харденинга**

```bash
for u in https://control-like.ssi-dev.com https://gold.ssi-dev.com https://gold-api.ssi-dev.com; do
  printf "%s -> " "$u"; curl -sS -m 10 -o /dev/null -w '%{http_code}\n' "$u"
done
ssh mak@100.112.211.42 'sudo /usr/local/bin/ssi-backup.sh > /dev/null 2>&1 && echo "бэкап после харденинга: OK"'
```

Ожидается: рабочие коды и `бэкап после харденинга: OK`.

- [ ] **Шаг 13: Обновить шпаргалку**

В `~/Desktop/СЕРВЕР — как управлять.md` поправить раздел 4 «Данные сервера»: указать, что порты слушают только `127.0.0.1`, приложения доступны исключительно по доменным адресам, вход по SSH — только по ключу (парольный отключён).

Проверить, что раздел 5 «Если что-то не работает» не советует ничего, что больше не сработает: команда проверки контейнеров остаётся верной, а вот упоминаний доступа по локальному IP быть не должно.

---

## Что остаётся незакрытым

Осознанно вынесено за рамки (см. раздел «Отложенные находки» в спеке). После этого плана **самая громкая дыра** — пароль `tina` / `123456` на публичном `gold.ssi-dev.com`. Он подбирается с первой попытки, и никакие бэкапы от утечки данных ювелирного учёта не защитят. Следующий заход — пароли и Cloudflare Access.
