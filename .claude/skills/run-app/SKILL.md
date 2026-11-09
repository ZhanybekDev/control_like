---
name: run-app
description: Use when running, starting, or driving the Control Like app locally (backend + frontend dev servers) — covers the Telegram-token conflict with prod that crashes the backend, the WhatsApp toggle, killing processes despite the Cyrillic path, and the smoke checks that prove it actually works.
---

# Запуск Control Like локально

Проверено вживую 2026-08-05. Node v22.19.0.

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
  -H 'Content-Type: application/json' -d '{"phone":"+996XXXXXXXXX","password":"<пароль>"}'
curl -s -b /tmp/c.txt http://localhost:5175/api/accounts | head -c 200   # реальные записи из БД
rm -f /tmp/c.txt   # в файле сессионная кука — не оставляй
```

### Вход только по номеру телефона

`POST /api/auth/login` принимает `phone` (`+996XXXXXXXXX` или маску `+996 (XXX) XX-XX-XX`) и `password`. Номер резолвится только в единственную действующую карточку; неизвестный, двойной или выключенный номер, как и неверный пароль, — один и тот же `401 Неверный номер или пароль`. Старое поле `username` (и `admin`/`admin` из прежней версии скилла) — 400. 10 неудач по одному номеру за 15 минут — 429 до конца окна.

Номера живых аккаунтов: `psql -U postgres -h localhost -d control_like -c 'SELECT username, phone FROM account WHERE "isActive" ORDER BY phone;'`. Пароли — bcrypt-хэши в таблице `"user"` (в кавычках — `user` зарезервирован), подобрать нельзя; для полного прохода логина нужен реальный пароль сотрудника. Без него доказательства «жив» — `/api/health` = 200 и `/api/accounts` = 401 (гард работает).

Фронт в браузере: http://localhost:5175, заголовок `<title>SSI</title>`.
