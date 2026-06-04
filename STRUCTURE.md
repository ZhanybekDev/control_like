# STRUCTURE.md — Control Like

Карта проекта. Обновляется при любом изменении структуры директорий, добавлении/удалении модулей, смене архитектурных границ.

**Последнее обновление:** 2026-06-04

---

## Дерево проекта

> Scaffold выполнен (Vue + NestJS), фронт↔бэк соединены. Первый доменный модуль — `accounts` (CRUD инстаграм-логинов). Модули кладём как `backend/src/<feature>/` (entity + dto + service + controller + module).

```
control_like/
├── frontend/                   # React 19 + TS (Vite) — Feature-Sliced Design
│   ├── src/
│   │   ├── app/                # композиция: providers (query, router), styles, entry
│   │   ├── pages/              # home, accounts, check, about (тонкая композиция)
│   │   ├── widgets/            # site-header, accounts-table, likes-result
│   │   ├── features/           # add/edit/delete/toggle-account, check-likes, theme-toggle, language-switcher
│   │   ├── entities/           # account (api+model+ui), health, like-check
│   │   ├── shared/             # api (fetch client), config (env+queryClient), i18n (RU/EN), lib (cn), ui (shadcn)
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
│   │   ├── accounts/          # CRUD инстаграм-логинов
│   │   │   ├── dto/           # create/update DTO (class-validator + @Transform)
│   │   │   ├── entities/      # account.entity.ts (username unique)
│   │   │   ├── accounts.controller.ts   # /api/accounts
│   │   │   ├── accounts.service.ts
│   │   │   ├── accounts.service.spec.ts # unit (mock repo)
│   │   │   └── accounts.module.ts
│   │   ├── instagram/         # клиент приватного IG API (cookie-auth)
│   │   │   ├── instagram.util.ts        # extractShortcode + shortcodeToMediaId
│   │   │   ├── instagram.util.spec.ts
│   │   │   ├── instagram.service.ts     # getPostLikers (web+mobile, www-claim)
│   │   │   └── instagram.module.ts
│   │   ├── likes/             # проверка лайков
│   │   │   ├── dto/check-likes.dto.ts   # postUrl (IG url)
│   │   │   ├── likes.controller.ts      # POST /api/likes/check
│   │   │   ├── likes.service.ts         # активные аккаунты vs likers
│   │   │   ├── likes.service.spec.ts
│   │   │   └── likes.module.ts
│   │   ├── telegram/         # Telegram-бот (grammY, long-polling)
│   │   │   ├── telegram-bot.service.ts       # grammY Bot: lifecycle, whitelist, роутинг команд
│   │   │   ├── telegram-commands.service.ts  # чистая логика команд (reuse Accounts/Likes)
│   │   │   ├── telegram.formatter.ts         # форматирование ответов
│   │   │   └── telegram.module.ts
│   │   ├── common/           # shared константы (instagram regex: username + post URL)
│   │   ├── config/
│   │   │   └── typeorm.config.ts  # DataSource + опции (для Nest и CLI миграций)
│   │   ├── migrations/        # TypeORM миграции (CreateAccount применена)
│   │   ├── app.module.ts      # ConfigModule + TypeOrmModule.forRoot + AccountsModule
│   │   ├── app.controller.ts  # GET /api, GET /api/health
│   │   ├── app.service.ts
│   │   └── main.ts            # /api prefix, CORS, ValidationPipe
│   ├── test/                  # e2e (Supertest)
│   ├── .env / .env.example    # PORT, FRONTEND_ORIGIN, DB_*
│   └── package.json
├── CLAUDE.md
├── STRUCTURE.md
├── MEMORY.md
├── TESTING-SKILL.md
└── .claude/rules/
```

---

## Компоненты верхнего уровня

| Директория | Назначение | Владелец (слой) |
|---|---|---|
| `frontend/` | SPA на React 19 (FSD: app/pages/widgets/features/entities/shared), TanStack Query + Zustand, i18n RU/EN, общается с backend по REST | Presentation / Client |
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
- **External APIs:** none
- _(добавь остальные по ходу)_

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
