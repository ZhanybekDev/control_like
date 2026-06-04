# Design: Telegram-бот для Control Like

**Дата:** 2026-06-04
**Статус:** утверждён, готов к плану реализации

## Цель

Добавить Telegram-бота как второй интерфейс к существующей логике бэкенда: управление
списком отслеживаемых инстаграм-логинов и проверка поста на лайки. Бот переиспользует
`AccountsService` и `LikesService` — никакой дублирующей бизнес-логики, тот же общий
список аккаунтов, что и в веб-интерфейсе.

## Решения (зафиксированы с пользователем)

- **UX:** команды (`/add`, `/list`, `/remove`, `/check`), не кнопки/визарды.
- **Доступ:** белый список Telegram user ID из env (`TELEGRAM_ALLOWED_IDS`).
- **Данные:** общий с вебом глобальный список `accounts` (без изменений схемы БД).
- **Библиотека:** `grammY` напрямую (не `nestjs-telegraf`) — Nest 11 peer-dep
  совместимость у nestjs-telegraf под вопросом; grammY framework-agnostic, лучшие TS-типы,
  широкое распространение.
- **Режим:** long-polling (без webhook / публичного URL).
- **Опциональность:** если `TELEGRAM_BOT_TOKEN` не задан — модуль логирует явное
  предупреждение и не стартует бота; бэкенд продолжает работать для веба. Осознанное
  документированное поведение, не молчаливый фолбэк.

## Команды бота

| Команда | Действие | Reuse |
|---|---|---|
| `/start`, `/help` | приветствие + список команд | — |
| `/add <username>` | добавить логин в список | `AccountsService.create` |
| `/list` | список логинов с пометкой активен/выключен | `AccountsService.findAll` |
| `/remove <username>` | удалить логин | `findAll` → match по username → `remove(id)` |
| `/check <ссылка>` | проверить пост: кто из списка лайкнул | `LikesService.check(postUrl)` |

Ответ `/check`: по каждому активному аккаунту ✅/❌, сводка `N из M лайкнули`, всего лайков
у поста, предупреждение если `likersFetched < totalLikes` (Instagram отдал не всех).

## Стек

| Что | Чем |
|---|---|
| Bot framework | `grammY` (latest stable, pin при установке) |
| Интеграция | NestJS-провайдер + lifecycle (`OnModuleInit` старт, `OnModuleDestroy` стоп) |
| Конфиг | `@nestjs/config` ConfigService |
| Тесты | Jest (unit на чистую логику команд) |

## Архитектура (`backend/src/telegram/`)

```
telegram/
├── telegram.module.ts                 # импортит AccountsModule + LikesModule
├── telegram-bot.service.ts            # grammY Bot: lifecycle, auth-middleware, роутинг команд
├── telegram-commands.service.ts       # ЧИСТАЯ логика: handleAdd/handleList/handleRemove/handleCheck → текст
├── telegram.formatter.ts              # форматирование результата проверки и списка в текст
└── telegram-commands.service.spec.ts  # Jest unit (мок AccountsService/LikesService)
```

### Разделение ответственности (для тестируемости)

- **`telegram-commands.service.ts`** — методы принимают строковый аргумент (username / url),
  возвращают `Promise<string>` (готовый текст ответа). Вся доменная логика и обработка ошибок
  здесь. Не знает про grammY. → покрывается unit-тестами с мок-сервисами.
- **`telegram-bot.service.ts`** — создаёт `Bot`, регистрирует middleware whitelist и
  обработчики команд, парсит аргументы апдейта, зовёт commands-сервис, отправляет ответ.
  Lifecycle: `onModuleInit` → если есть токен, `bot.start()` (long-polling, не блокирующий);
  `onModuleDestroy` → `bot.stop()`. `bot.catch` логирует ошибки уровня Telegram API.
- **`telegram.formatter.ts`** — чистые функции `formatAccountList(accounts)` и
  `formatCheckResult(result)` → строки. Тестируются тривиально (могут проверяться внутри
  commands.spec).

## Изменения в существующем коде

- `backend/src/likes/likes.module.ts` — добавить `exports: [LikesService]` (сейчас не
  экспортируется; нужно для импорта в TelegramModule). `AccountsModule` уже экспортирует
  `AccountsService`.
- `backend/src/app.module.ts` — добавить `TelegramModule` в `imports`.
- Валидация URL: regex `/instagram\.com\/(?:p|reel|reels|tv)\/[A-Za-z0-9_-]+/` сейчас
  захардкожен в `CheckLikesDto`. Вынести в общую константу (напр. `src/likes/likes.constants.ts`
  или `src/common/instagram-url.ts`) и использовать и в DTO, и в commands-сервисе — не дублировать.

## Доступ (whitelist)

grammY middleware на каждый апдейт: `ctx.from?.id` сверяется с распарсенным
`TELEGRAM_ALLOWED_IDS` (CSV → `Set<number>`). Если не в списке — ответ «нет доступа» + лог,
обработка прерывается (`return`, не вызывая `next`).

## Обработка ошибок (NO FALLBACKS)

- `/add` дубликат → `ConflictException` из сервиса → бот ловит, шлёт «Логин уже в списке».
- `/remove` не найден → понятное «Логин не найден в списке».
- `/check` плохой URL → валидируется тем же regex до вызова сервиса → «Это не ссылка на пост Instagram…».
- Ошибки Instagram (401/403 auth, 404 not-found, 429 rate-limit) пробрасываются из
  `InstagramService`/`LikesService` → бот ловит и шлёт пользователю текст ошибки. Не глушим,
  показываем явно.
- Пустой аргумент команды → подсказка по использованию.

## Конфиг / env

Добавить в `backend/.env.example` (и `.env`):
```
# Telegram bot
TELEGRAM_BOT_TOKEN=
# CSV разрешённых Telegram user ID, напр. 123456789,987654321
TELEGRAM_ALLOWED_IDS=
```
`TELEGRAM_BOT_TOKEN` пустой → бот не стартует (лог-предупреждение). `TELEGRAM_ALLOWED_IDS`
пустой при заданном токене → бот стартует, но никого не пускает (явный лог-warning, чтобы
не было «открытого» бота по умолчанию).

## Тесты и гейты

- Jest unit на `telegram-commands.service`: happy path каждой команды + ошибки (дубликат,
  не найден, плохой URL, проброс Instagram-ошибки), форматирование результата/списка.
- Мокаются `AccountsService` и `LikesService`.
- Гейты перед DONE: `npm run lint` + `npm run build` + `npm run test` зелёные.

## Обновление документации

- `STRUCTURE.md` — добавить модуль `telegram/` в дерево backend.
- `MEMORY.md` — запись о Telegram-боте (стек grammY, опциональность, whitelist, reuse).
- `CLAUDE.md` — раздел «Внешние API»: добавить Telegram Bot API.

## Out of scope

- Webhook-режим (только long-polling).
- Per-user списки аккаунтов (список общий).
- Изменение схемы БД.
- Inline-кнопки / визарды (только команды).
- Деплой / process manager для бота (бот живёт внутри Nest-процесса).
- Настройка реальных Instagram session-cookie (отдельная задача).
