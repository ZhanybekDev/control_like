# STRUCTURE.md — Control Like

Карта проекта. Обновляется при любом изменении структуры директорий, добавлении/удалении модулей, смене архитектурных границ.

**Последнее обновление:** 2026-07-13

---

## Деплой (Docker) — корень проекта

Контейнеризация для запуска на одном хосте (домашний сервер / VPS). Все образы собраны и проверены.

```
control_like/
├── docker-compose.yml          # 3 сервиса: postgres:17 + backend + frontend(nginx). Читает корневой .env
├── .env.example                # деплойный шаблон (все переменные бэка + DB). Копировать в .env (gitignored)
├── backend/
│   ├── Dockerfile              # multi-stage: deps(+python3/make/g++ для bcrypt/baileys) → builder(nest build) → runtime(node:24-slim)
│   ├── docker-entrypoint.sh    # прогон миграций (typeorm CLI против dist/config/typeorm.config.js) → node dist/main
│   └── .dockerignore
└── frontend/
    ├── Dockerfile              # builder(vite build) → nginx:1.27-alpine со статикой
    ├── nginx.conf              # SPA-fallback + proxy /api/ → backend:3000
    └── .dockerignore
```

**Запуск на сервере:** `cp .env.example .env` → заполнить секреты → `docker compose up -d --build`. Веб на `:80`, миграции применяются автоматически при старте backend. Бот Telegram и Instagram — исходящие соединения, портов не требуют.

---

## Дерево проекта

> Scaffold выполнен (Vue + NestJS), фронт↔бэк соединены. Первый доменный модуль — `accounts` (CRUD инстаграм-логинов). Модули кладём как `backend/src/<feature>/` (entity + dto + service + controller + module).

```
control_like/
├── frontend/                   # React 19 + TS (Vite) — Feature-Sliced Design
│   ├── src/
│   │   ├── app/                # композиция: providers (query, router), styles, entry
│   │   ├── pages/              # login (публичная), register (публичная саморегистрация), about-me (Обо мне — ЭТО главная "/": read-only профиль + для админа блок управления пользователями со сменой роли), accounts (в UI называется «Пользователи» — код/роут /accounts не переименованы), submissions (модерация заявок), monitoring (сетка карточек + добавление), monitoring-post (детально + обновить), about
│   │   ├── widgets/            # app-sidebar (лого + навигация Главная/Пользователи/Мониторинг/Заявки/О программе + футер юзер/тема/выход; фикс-рейл на lg+, drawer на мобиле), accounts-table (таблица аккаунтов «Пользователи»: поиск + фильтры статус/подписка + client-side пагинация по 20)
│   │   ├── features/           # login, add/edit/delete/toggle-account, account-subscription (бейдж статуса подписки на @ssi.gp.kg + кнопка «Обновить», компактно в ячейке таблицы), edit-account (EditAccountRow + EditAccountDialog), account-details (read-only диалог полной инфы по клику на строку), submit-account (2-шаговая публичная форма: данные → код в описание IG-профиля → «Проверить»), instagram-connection (модалка обновления кук; диалог монтируется в AppLayout и авто-открывается при 401 от Instagram; ручной карточки-входа больше нет — home стал «Обо мне»), change-password (форс-диалог смены пароля: монтируется в AppLayout, показывается пока `session.mustChangePassword`, нельзя закрыть), manage-users (админ-блок на «Обо мне»: список логинов + добавить + удалить + смена роли через дропдаун; свою роль/себя менять/удалять нельзя). theme-toggle УДАЛЁН (приложение dark-only, `<html class="dark">` в index.html, переключателя нет)
│   │   ├── entities/           # session (auth), account, health, like-check (только LikeResultRow), monitoring (posts: api/queries/mutations + карточка + таймлайн истории лайков), submission (заявки на регистрацию), instagram (status/cookies)
│   │   ├── shared/             # api (fetch client), config (env+queryClient), store (zustand: instagram-modal), lib (cn, phone +996, instagram/telegram username + latin-фильтры ввода, pin, birth-date + formatBirthDate), ui (shadcn + PrefixedInput — визуальный @-префикс)  — i18n убран, текст русскими литералами прямо в компонентах
│   │   └── main.tsx
│   ├── e2e/                    # Playwright (smoke)
│   ├── components.json         # shadcn (radix-nova, → @/shared/ui)
│   ├── vite.config.ts          # react + tailwind v4 + alias @ + dev-proxy /api
│   ├── vitest.config.ts
│   └── package.json
│   # FSD import rule: слои импортируют только вниз
│   # (app → pages → widgets → features → entities → shared)
├── backend/                    # NestJS 11 + TypeORM 1.0 + pg
│   ├── src/
│   │   ├── auth/              # JWT-аутентификация (httpOnly cookie), без регистрации
│   │   │   ├── dto/login.dto.ts          # username + password
│   │   │   ├── decorators/               # @Public(), @CurrentUser()
│   │   │   ├── guards/jwt-auth.guard.ts  # глобальный APP_GUARD (всё защищено)
│   │   │   ├── strategies/jwt.strategy.ts # токен из cookie access_token
│   │   │   ├── auth.controller.ts        # POST /api/auth/login|logout, GET /api/auth/me
│   │   │   ├── auth.service.ts           # bcrypt.compare + JWT sign
│   │   │   ├── auth.service.spec.ts
│   │   │   └── auth.module.ts            # JwtModule + PassportModule
│   │   ├── users/             # User entity + UsersService (lookup для auth + CRUD) + UsersController (/users/me любому; /users list/create/delete — @Roles('admin'))
│   │   │   ├── entities/user.entity.ts   # username unique, passwordHash (select:false)
│   │   │   ├── users.service.ts
│   │   │   └── users.module.ts
│   │   ├── accounts/          # CRUD инстаграм-логинов
│   │   │   ├── dto/           # create/update DTO (class-validator + @Transform)
│   │   │   ├── entities/      # account.entity.ts (username unique, fullName, pssiName (Название ПССИ, NOT NULL default 'Центральный аппарат'), pin (ПИН 14 цифр, null), birthDate (дата рождения ISO YYYY-MM-DD, null), telegramUsername (тег в TG-группе), telegramChatId (ЛС-рассылка, ставится на /start), phone +996 NOT NULL, isSubscribed/subscriptionCheckedAt — подписка на @ssi.gp.kg)
│   │   │   ├── accounts.controller.ts   # /api/accounts (+ POST /:id/subscription/refresh)
│   │   │   ├── accounts.service.ts   # CRUD + refreshSubscription (точечная проверка подписки через InstagramService.isFollowerOf)
│   │   │   ├── accounts.service.spec.ts # unit (mock repo)
│   │   │   └── accounts.module.ts
│   │   ├── settings/          # generic key/value runtime-конфиг (БД), кэш в памяти
│   │   │   ├── entities/app-setting.entity.ts  # app_setting (key PK, value)
│   │   │   ├── settings.service.ts             # get/getMany/set/setMany + onModuleInit-кэш
│   │   │   ├── settings.service.spec.ts
│   │   │   └── settings.module.ts
│   │   ├── instagram/         # клиент приватного IG API (cookie-auth, куки в settings)
│   │   │   ├── dto/update-cookies.dto.ts # обновление кук (sessionid/csrftoken обязательны)
│   │   │   ├── instagram.cookies.ts     # канон полей кук (сервис/миграция/DTO)
│   │   │   ├── instagram.util.ts        # extractShortcode + shortcodeToMediaId
│   │   │   ├── instagram.util.spec.ts
│   │   │   ├── instagram.service.ts     # getPostLikers + getPostComments (web comments feed, пагинация) + isFollowerOf (поиск по followers цели — статус подписки) + checkConnection + getMediaMetadata/downloadImage (превью) + fetchWebProfile→resolveUserId/getProfileBiography
│   │   │   ├── instagram.service.spec.ts
│   │   │   ├── instagram.controller.ts  # GET /status, GET/PATCH /cookies
│   │   │   └── instagram.module.ts
│   │   ├── likes/             # разовая проверка лайков (используется Telegram-ботом)
│   │   │   ├── dto/check-likes.dto.ts   # postUrl (IG url)
│   │   │   ├── likes.controller.ts      # POST /api/likes/check
│   │   │   ├── likes.service.ts         # активные аккаунты vs likers
│   │   │   ├── likes.service.spec.ts
│   │   │   └── likes.module.ts
│   │   ├── monitoring/        # персистентные отслеживаемые посты (превью+лайки)
│   │   │   ├── dto/add-post.dto.ts      # postUrl (IG url regex)
│   │   │   ├── entities/monitored-post.entity.ts  # shortcode unique, thumbnail bytea, likers jsonb, comments jsonb (снимок комментов наших аккаунтов), totalLikes/commentCount int
│   │   │   ├── entities/monitored-post-snapshot.entity.ts  # история лайков: monitoredPostId FK CASCADE, totalLikes/commentCount, capturedAt
│   │   │   ├── monitoring.service.ts    # create/refresh/list/detail/remove/thumbnail/history/remind (напоминание в Telegram-ЛС зарегистрированным) + getNonCommenters (для /comments)
│   │   │   ├── monitoring.service.spec.ts
│   │   │   ├── monitoring.controller.ts # /api/monitoring (+ /:id/thumbnail binary, /:id/history таймлайн, /:id/remind Telegram-рассылка)
│   │   │   └── monitoring.module.ts     # imports TelegramSenderModule (для remind) + exports MonitoringService (для TelegramModule)
│   │   ├── submissions/      # публичная саморегистрация + верификация по коду в IG-био + модерация
│   │   │   ├── dto/create-submission.dto.ts       # fullName/whatsapp(+996)/pssiName/position/pin(14 цифр)/birthDate(ISO)/telegramUsername?(опц.)/instagramUsername
│   │   │   ├── dto/verify-submission.dto.ts       # только instagramUsername (код — в био, не вводится)
│   │   │   ├── entities/account-submission.entity.ts  # status awaiting_code|pending|approved|rejected + verificationCode/codeExpiresAt/codeAttempts/codeSentAt
│   │   │   ├── submissions.service.ts             # requestCode(резолв+выдать код для био)/verify(читает био, сверяет)/list/approve(→Account)/reject/remove
│   │   │   ├── submissions.service.spec.ts
│   │   │   ├── submissions.controller.ts # POST request-code|verify (@Public, @Throttle 5|10/мин), list/approve/reject/delete под auth
│   │   │   └── submissions.module.ts     # imports InstagramModule + AccountsModule
│   │   ├── telegram/         # Telegram-бот (grammY, long-polling)
│   │   │   ├── telegram-bot.service.ts       # grammY Bot: lifecycle + guard'ы команд (управление — личка+ALLOWED_IDS, /comments — ALLOWED_GROUP_IDS), /start открыт для регистрации сотрудников, runNotify (рассылка /notify в ЛС)
│   │   │   ├── telegram-commands.service.ts  # чистая логика команд: /add[@tg]/list/remove/check/comments + handleStart (регистрация)/buildPostNotification (/notify) (reuse Accounts/Likes/Monitoring)
│   │   │   ├── telegram.formatter.ts         # форматирование ответов (список аккаунтов, результат лайков, не оставившие комментарий)
│   │   │   ├── telegram-reminder.util.ts     # buildTelegramReminder (текст напоминания о посте, общий для /notify и веб-кнопки)
│   │   │   ├── telegram-sender.ts            # интерфейс TelegramSender + токен TELEGRAM_SENDER (для DI без цикла)
│   │   │   ├── telegram-sender.service.ts    # отправка ЛС через grammY Api (без поллинга); used by MonitoringService.remind
│   │   │   ├── telegram-sender.module.ts     # bind TELEGRAM_SENDER, exports (imported by MonitoringModule)
│   │   │   └── telegram.module.ts            # imports Accounts/Likes/Monitoring
│   │   ├── whatsapp/         # WhatsApp-шлюз (Baileys, неофициальный WhatsApp Web) для рассылки напоминаний
│   │   │   ├── whatsapp.gateway.ts      # интерфейс WhatsappGateway + токен WHATSAPP_GATEWAY (без импорта baileys — для DI/тестов)
│   │   │   ├── whatsapp.util.ts         # phoneToJid/buildReminderText/randomDelayMs/capRecipients (чистые, тестируемые)
│   │   │   ├── whatsapp.util.spec.ts
│   │   │   ├── whatsapp.service.ts      # Baileys lifecycle (opt-in WHATSAPP_ENABLED, QR-пейринг, реконнект, анти-бан очередь sendText)
│   │   │   ├── whatsapp.controller.ts   # GET /api/whatsapp/status
│   │   │   └── whatsapp.module.ts       # bind WHATSAPP_GATEWAY → WhatsappService, exports токен
│   │   ├── common/           # shared константы: instagram regex (username + post URL), phone regex (+996 KG), telegram.constants (username regex 5–32 + normalizeTelegramUsername), pin.constants (ПИН — 14 цифр + normalizePin), birth-date.constants (дата рождения — ISO YYYY-MM-DD + normalizeBirthDate)
│   │   ├── config/
│   │   │   └── typeorm.config.ts  # DataSource + опции (для Nest и CLI миграций)
│   │   ├── migrations/        # TypeORM миграции (CreateAccount, CreateUser+seed admin, AddAccountPhone, SeedInstagramSettings, CreateMonitoredPost, AddMonitoredPostCommentCount, CreateAccountSubmission, AddSubmissionVerification, RenameSubmissionCodeColumn, CreateMonitoredPostSnapshot, AddMonitoredPostComments, AddAccountSubscription+seed subscription.target_username, AddAccountTelegramUsername, AddAccountTelegramChatId, AddAccountPssiPinBirthDate, RenameSubmissionDepartmentAddPssiFields)
│   │   ├── app.module.ts      # ConfigModule + TypeOrm + Throttler + Users/Auth/Accounts/Submissions/Telegram/Whatsapp/... + APP_GUARD(JwtAuthGuard, ThrottlerGuard)
│   │   ├── app.controller.ts  # GET /api (под auth), GET /api/health (@Public — для liveness-проб)
│   │   ├── app.service.ts
│   │   └── main.ts            # cookie-parser, /api prefix, CORS(credentials), ValidationPipe
│   ├── test/                  # e2e (Supertest)
│   ├── .env / .env.example    # PORT, FRONTEND_ORIGIN, NODE_ENV, JWT_SECRET, JWT_EXPIRES_IN, DB_*
│   └── package.json
├── CLAUDE.md
├── STRUCTURE.md
├── MEMORY.md
├── TESTING-SKILL.md
└── .claude/
    ├── rules/
    ├── research/
    └── skills/
        └── run-app/SKILL.md   # рецепт локального запуска: env-правки, старт, kill по PID, smoke-проверки
```

---

## Компоненты верхнего уровня

| Директория | Назначение | Владелец (слой) |
|---|---|---|
| `frontend/` | SPA на React 19 (FSD: app/pages/widgets/features/entities/shared), TanStack Query + Zustand, только русский (i18n удалён, текст в коде), общается с backend по REST | Presentation / Client |
| `backend/` | NestJS API, бизнес-логика, доступ к БД через TypeORM | API / Domain / Data |

---

## Граф зависимостей

```
frontend/  →  backend/ (REST API)  →  backend/modules (services)  →  backend/entities (TypeORM)  →  PostgreSQL
```

Правило: `frontend` зависит только от публичного HTTP-контракта `backend`. Прямого импорта кода между пакетами нет — это два независимых деплоя.

---

## Критичные файлы (нельзя трогать без причины)

- `backend/src/main.ts` — entry point API, bootstrap NestJS.
- `backend/src/config/` — конфигурация БД и env; ошибка здесь ломает запуск.
- `backend/src/migrations/` — миграции схемы; нельзя редактировать применённые, только добавлять новые.
- `frontend/src/main.ts` — entry point SPA.

---

## Entry points

| Что запускается | Где | Как |
|---|---|---|
| Dev server (frontend) | `frontend/src/main.ts` | `cd frontend && npm run dev` |
| Dev server (backend) | `backend/src/main.ts` | `cd backend && npm run start:dev` |
| Tests (frontend) | `frontend/` | `cd frontend && npm run test` |
| Tests (backend) | `backend/` | `cd backend && npm run test` |
| Build (frontend) | `frontend/` | `cd frontend && npm run build` |
| Build (backend) | `backend/` | `cd backend && npm run build` |

---

## External dependencies (runtime)

- **Database:** PostgreSQL
- **External APIs:** Instagram private API (cookie-auth), Telegram Bot API (grammY), WhatsApp (Baileys — неофициальный WhatsApp Web, опционален)
- **Auth:** JWT в httpOnly cookie (`access_token`), bcrypt-хэши паролей, единственный seed-юзер `admin/admin`

---

## Conventions

### Naming
- Vue-компоненты — PascalCase (`HomeView.vue`). Nest-провайдеры — PascalCase + суффикс роли (`AppService`, `AppController`). Файлы конфигов/утилит — kebab-case.

### File organization
- Frontend: компоненты в `src/components`, страницы в `src/views`, состояние в `src/stores` (Pinia), сетевой слой в `src/api`.
- Backend: фича-модули в `src/modules` (controller + service + dto), сущности в `src/entities`, конфиг в `src/config`.

### Import aliases
- Frontend: `@/` → `frontend/src/` (vite.config.ts + tsconfig). Backend — без алиасов (относительные импорты).

---

## How to navigate (быстрый гайд для новой сессии Claude)

Начиная работу над задачей — читай в таком порядке:

1. `CLAUDE.md` — правила и Golden Rule.
2. `MEMORY.md` — свежий контекст (что уже сделано, что в планах).
3. Эту карту (STRUCTURE.md) — где что лежит.
4. Релевантные файлы исходников по задаче.

Не пытайся угадать где что — смотри в STRUCTURE.md.
