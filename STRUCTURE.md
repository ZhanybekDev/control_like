# STRUCTURE.md — Control Like

Карта проекта. Обновляется при любом изменении структуры директорий, добавлении/удалении модулей, смене архитектурных границ.

**Последнее обновление:** 2026-06-03 08:09:09

---

## Дерево проекта

> Scaffold выполнен (Vue + NestJS), фронт↔бэк соединены. Первый доменный модуль — `accounts` (CRUD инстаграм-логинов). Модули кладём как `backend/src/<feature>/` (entity + dto + service + controller + module).

```
control_like/
├── frontend/                   # Vue 3.5 + Pinia 3 + TS (Vite, Router, Vitest, Playwright)
│   ├── src/
│   │   ├── api/
│   │   │   ├── http.ts        # fetch-обёртка: apiGet/Post/Patch/Delete, ApiError, парсинг Nest-ошибок
│   │   │   ├── accounts.ts    # типы Account + CRUD-вызовы
│   │   │   └── likes.ts       # checkLikes(postUrl)
│   │   ├── assets/main.css    # Tailwind v4 + shadcn css-переменные (тема light/dark)
│   │   ├── components/
│   │   │   └── ui/            # shadcn-vue компоненты (button/input/card/table/badge/switch/…)
│   │   ├── composables/
│   │   │   └── useColorMode.ts # переключатель тёмной темы (localStorage)
│   │   ├── lib/
│   │   │   └── utils.ts       # cn() — clsx + tailwind-merge
│   │   ├── router/            # vue-router (/, /accounts, /check, /about)
│   │   ├── stores/
│   │   │   ├── counter.ts     # дефолтный пример из create-vue
│   │   │   ├── health.ts      # пинг backend /api/health
│   │   │   └── accounts.ts    # CRUD-стор инстаграм-логинов
│   │   ├── views/
│   │   │   ├── HomeView.vue   # показывает статус коннекта к backend
│   │   │   ├── AccountsView.vue   # CRUD-страница логинов
│   │   │   └── AboutView.vue
│   │   ├── App.vue
│   │   └── main.ts
│   ├── e2e/                   # Playwright
│   ├── .env / .env.example    # VITE_API_BASE_URL, VITE_API_PROXY_TARGET
│   ├── vite.config.ts         # dev-proxy /api → backend
│   ├── vitest.config.ts
│   └── package.json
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
| `frontend/` | SPA на Vue 3 + Pinia, общается с backend по REST | Presentation / Client |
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
