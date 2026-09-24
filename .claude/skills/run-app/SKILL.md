---
name: run-app
description: Use when running, starting, or driving the Control Like app locally (backend + frontend dev servers) — covers the Telegram-token conflict with prod that crashes the backend, the WhatsApp toggle, killing processes despite the Cyrillic path, and the smoke checks that prove it actually works.
---

# Запуск Control Like локально

Проверено вживую 2026-08-05. Node v22.19.0.

## 0. Стенд в Docker, собранный как прод (сеть `nod`, с 2026-09-24)

`docker-compose.local.yml` в корне: проект `nod`, изолированная сеть `nod`, три контейнера —
`nod-postgres-1`, `nod-backend-1` (образ из `backend/Dockerfile`, стартует `node dist/main` после
миграций, `NODE_ENV=production`), `nod-frontend-1` (nginx со статикой, прокси `/api` → backend:3000).
Redis в проекте нет. Контейнер `nod-pg-test` заменён этим стендом: данные перенесены дампом, сам
контейнер остановлен.

```bash
docker compose -f docker-compose.local.yml up -d --build --wait   # ~2 мин на первой сборке
docker compose -f docker-compose.local.yml logs -f backend
docker compose -f docker-compose.local.yml stop                   # данные остаются в томе nod_pgdata
```

- Сайт — **http://localhost:8088**. Postgres — **localhost:55432**, `postgres`/`test`, БД `control_like`
  и `control_like_test`; оба порта слушают только loopback, backend наружу не опубликован.
- Обычный dev-запуск не меняется: конфиг `backend` в `.claude/launch.json` (`start:dev`, :8010) и SQL-спеки
  ходят в тот же Postgres на :55432. Для dev нужен поднятый хотя бы `postgres`:
  `docker compose -f docker-compose.local.yml up -d postgres`.
- JWT-секрет стенда тот же, что в `launch.json` (`dev-only-secret-for-local-stand`) — подписанная им кука
  `access_token` работает и на :8088, и на dev.
- Telegram-бот в стенде выключен. Включить — `TELEGRAM_BOT_TOKEN` **тестового** бота в `.env.docker` в корне
  (gitignored) и пересоздать backend. Один токен — один поллер: dev-бэкенд с тем же токеном одновременно
  уронит один из процессов с 409.
- Пересобрать после правок кода: та же команда `up -d --build --wait`.

## 1. Постгрес

Локальный Postgres — brew-сервис `postgresql@18`, слушает `localhost:5432`, обычно уже поднят.

```bash
lsof -iTCP:5432 -sTCP:LISTEN -P -n || brew services start postgresql@18
```

БД `control_like`, юзер/пароль `postgres`/`postgres` (см. `backend/.env`). Таблица пользователей называется **не** `users` — не ищи её этим именем, проверяй логин через API.

## 2. Обязательные правки `backend/.env` перед стартом

`.env` не в git, поэтому на свежей машине эти грабли повторятся.

### TELEGRAM_BOT_TOKEN — только тестового бота

У проекта два бота: боевой **`@ssi_gp_kg_bot`** (его токеном поллит прод, `https://ssi-dev.com`, живой) и тестовый **`@notify_test11_bot`** — он и стоит в локальном `.env` с 2026-08-27. Тестовый запускать локально можно и нужно: разные токены не конфликтуют.

Боевой локально — нельзя. Telegram допускает один `getUpdates` на токен — второй инстанс получает `409 Conflict`, и grammY роняет **весь** процесс NestJS (не только бота):

```
GrammyError: Call to 'getUpdates' failed! (409: Conflict: terminated by other getUpdates request...)
```

Не уверен, какой токен в `.env` — спроси у Telegram, а не гадай:

```bash
curl -s "https://api.telegram.org/bot<токен>/getMe" | python3 -m json.tool
```

`username: notify_test11_bot` → тестовый, поднимай. `ssi_gp_kg_bot` → боевой, останавливайся.

При пустом токене `TelegramBotService.onModuleInit` штатно логирует `TELEGRAM_BOT_TOKEN is not set — Telegram bot is disabled.` — это предусмотренная в коде ветка. Ценой становятся только команды бота (`/add`, `/check`, `/notify`, `/comments`) и Mini App; вся веб-часть работает.

### WHATSAPP_ENABLED=false

Сессия Baileys разлогинена (`WhatsApp session logged out — delete ".whatsapp-auth" and re-pair`). Не фатально, но шумит в логах. WhatsApp в проекте — legacy: напоминания переведены на Telegram (коммиты `a3f85ed`, `ad99538`). Нужен WhatsApp — удали `.whatsapp-auth` и лови QR из логов.

## 3. Старт

Оба сервера — в фоне, каждый со своим логом.

```bash
cd backend  && npm run start:dev > /tmp/backend.log  2>&1 &   # :8000, nest --watch
cd frontend && npm run dev       > /tmp/frontend.log 2>&1 &   # :5175, vite
```

Порт бэкенда — `PORT=8000` в `backend/.env`. Порт фронта — `5175` со `strictPort: true` в `vite.config.ts`: занятый порт даёт ошибку, а не молчаливый переход на соседний. Vite проксирует `/api` → `http://localhost:8000` (`VITE_API_PROXY_TARGET` в `frontend/.env`), поэтому фронт и API same-origin — CORS не мешает.

Бэкенд компилируется ~10 секунд. Дождись, потом смотри лог: ожидаемый финал — `Nest application successfully started` плюс два WARN (бот и WhatsApp отключены). **Пустой лог задачи ≠ успех** — редирект уводит вывод в файл, читай именно его.

## 4. Убийство процессов — только по PID

`pkill -f '...ССИ/control_like/...'` **не работает** — кириллица `ССИ` в пути ломает матч, процесс выживает, рестарт падает с `EADDRINUSE`.

```bash
lsof -iTCP:8000 -sTCP:LISTEN -P -n   # найти PID
kill -9 <pid>
```

Убивай **родительский** `nest start --watch`, а не только упавшего потомка. Watcher переживает падение приложения и не перечитывает `.env` — после правки env рестарт обязателен.

## 5. Прогнать приложение (не только запустить)

Старт без взаимодействия доказывает лишь то, что резолвится точка входа. Проверяй сквозной путь через прокси фронтенда:

```bash
curl -s http://localhost:5175/api/health                       # {"status":"ok",...}
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:5175/api/accounts   # 401 — гард жив

curl -s -c /tmp/c.txt -X POST http://localhost:5175/api/auth/login \
  -H 'Content-Type: application/json' -d '{"username":"<ПИН или +996…>","password":"<пароль>"}'
curl -s -b /tmp/c.txt http://localhost:5175/api/accounts | head -c 200   # реальные записи из БД
rm -f /tmp/c.txt   # в файле сессионная кука — не оставляй
```

### Логина по username больше нет

Поле DTO по-прежнему зовётся `username`, но `AuthService.resolveLogin` принимает только **14-значный ПИН** или **номер KG** (`+996…`) и резолвит его в аккаунт. Всё остальное — включая старое `admin`/`admin` из прежней версии этого скилла — даёт generic `401 Invalid username or password`; по коду ответа не отличить «не тот идентификатор» от «не тот пароль», это сделано намеренно.

Идентификаторы живых аккаунтов: `psql -U postgres -h localhost -d control_like -c "SELECT username, phone, pin FROM account WHERE pin IS NOT NULL;"`. Пароли — bcrypt-хэши в таблице `"user"` (в кавычках — `user` зарезервирован), подобрать нельзя; для полного прохода логина нужен реальный пароль сотрудника. Без него доказательства «жив» — `/api/health` = 200 и `/api/accounts` = 401 (гард работает).

Фронт в браузере: http://localhost:5175, заголовок `<title>SSI</title>`.
