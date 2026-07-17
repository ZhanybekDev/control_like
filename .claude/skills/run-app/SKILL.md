---
name: run-app
description: Use when running, starting, or driving the Control Like app locally (backend + frontend dev servers) — covers the Telegram-token conflict with prod that crashes the backend, the WhatsApp toggle, killing processes despite the Cyrillic path, and the smoke checks that prove it actually works.
---

# Запуск Control Like локально

Проверено вживую 2026-07-15. Node v22.19.0.

## 1. Постгрес

Локальный Postgres — brew-сервис `postgresql@18`, слушает `localhost:5432`, обычно уже поднят.

```bash
lsof -iTCP:5432 -sTCP:LISTEN -P -n || brew services start postgresql@18
```

БД `control_like`, юзер/пароль `postgres`/`postgres` (см. `backend/.env`). Таблица пользователей называется **не** `users` — не ищи её этим именем, проверяй логин через API.

## 2. Обязательные правки `backend/.env` перед стартом

`.env` не в git, поэтому на свежей машине эти грабли повторятся.

### TELEGRAM_BOT_TOKEN должен быть пустым

Тем же токеном поллит **прод** (`https://control-like.ssi-dev.com`, живой). Telegram допускает один `getUpdates` на токен — второй инстанс получает `409 Conflict`, и grammY роняет **весь** процесс NestJS (не только бота):

```
GrammyError: Call to 'getUpdates' failed! (409: Conflict: terminated by other getUpdates request...)
```

При пустом токене `TelegramBotService.onModuleInit` штатно логирует `TELEGRAM_BOT_TOKEN is not set — Telegram bot is disabled.` — это предусмотренная в коде ветка. Ценой отключения локально становятся только команды бота (`/add`, `/check`, `/notify`, `/comments`); вся веб-часть работает.

Нужен бот локально? Сначала останови прод-бэкенд (SSH на домашний сервер), потом верни токен. Двух одновременно быть не может.

### WHATSAPP_ENABLED=false

Сессия Baileys разлогинена (`WhatsApp session logged out — delete ".whatsapp-auth" and re-pair`). Не фатально, но шумит в логах. WhatsApp в проекте — legacy: напоминания переведены на Telegram (коммиты `a3f85ed`, `ad99538`). Нужен WhatsApp — удали `.whatsapp-auth` и лови QR из логов.

## 3. Старт

Оба сервера — в фоне, каждый со своим логом.

```bash
cd backend  && npm run start:dev > /tmp/backend.log  2>&1 &   # :3000, nest --watch
cd frontend && npm run dev       > /tmp/frontend.log 2>&1 &   # :5173, vite
```

Vite проксирует `/api` → `http://localhost:3000` (`VITE_API_PROXY_TARGET` в `frontend/.env`), поэтому фронт и API same-origin — CORS не мешает.

Бэкенд компилируется ~10 секунд. Дождись, потом смотри лог: ожидаемый финал — `Nest application successfully started` плюс два WARN (бот и WhatsApp отключены). **Пустой лог задачи ≠ успех** — редирект уводит вывод в файл, читай именно его.

## 4. Убийство процессов — только по PID

`pkill -f '...ССИ/control_like/...'` **не работает** — кириллица `ССИ` в пути ломает матч, процесс выживает, рестарт падает с `EADDRINUSE`.

```bash
lsof -iTCP:3000 -sTCP:LISTEN -P -n   # найти PID
kill -9 <pid>
```

Убивай **родительский** `nest start --watch`, а не только упавшего потомка. Watcher переживает падение приложения и не перечитывает `.env` — после правки env рестарт обязателен.

## 5. Прогнать приложение (не только запустить)

Старт без взаимодействия доказывает лишь то, что резолвится точка входа. Проверяй сквозной путь через прокси фронтенда:

```bash
curl -s http://localhost:5173/api/health                       # {"status":"ok",...}
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:5173/api/accounts   # 401 — гард жив

curl -s -c /tmp/c.txt -X POST http://localhost:5173/api/auth/login \
  -H 'Content-Type: application/json' -d '{"username":"admin","password":"admin"}'
curl -s -b /tmp/c.txt http://localhost:5173/api/accounts | head -c 200   # реальные записи из БД
rm -f /tmp/c.txt   # в файле сессионная кука — не оставляй
```

Локальный админ — `admin`/`admin` (на проде другой пароль). Ответ `/api/accounts` с настоящими ФИО = БД, миграции и авторизация работают.

Фронт в браузере: http://localhost:5173, заголовок `<title>Control Like</title>`.
