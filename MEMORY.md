# MEMORY.md — Control Like

Живой контекст проекта. Это внешняя память Claude между сессиями. Пополняется **в конце каждой задачи**, не в начале.

**Последнее обновление:** 2026-06-04

---

## Переписывание фронта на React + FSD (2026-06-04)

- **Решение:** фронтенд переписан с Vue 3 + Pinia на **React 19 + TypeScript** по архитектуре **Feature-Sliced Design** (слои `app/pages/widgets/features/entities/shared`, импорты только вниз).
- **Стек:** React Router 7; TanStack Query 5 для серверного состояния (queries в `entities/*/model`, мутации в `entities/account/model` — чтобы соблюсти FSD-границы, features не импортят друг друга); Zustand 5 для темы; Tailwind v4 + shadcn/ui (зелёная тема, перенесена из проекта `auction`); i18next RU/EN (дефолт `ru`, переключатель языка в хедере).
- **Бэкенд-контракт не менялся:** `/accounts`, `/likes/check`, `/health`.
- **Spec:** `docs/superpowers/specs/2026-06-04-frontend-react-fsd-rewrite-design.md`; **Plan:** `docs/superpowers/plans/2026-06-04-frontend-react-fsd-rewrite.md`.
- **Гейты зелёные:** lint + build + test (8 unit-тестов). Добавлен Playwright smoke (`frontend/e2e/smoke.spec.ts`) — e2e прогон в отдельной сессии.

---

## Архитектурные решения

_(Важные выборы которые определяют как устроен проект. Почему именно так, а не иначе. Добавляй при принятии решения, не задним числом.)_

### _(Шаблон записи)_

- **Решение:** {краткое описание}
- **Дата:** {YYYY-MM-DD}
- **Контекст:** {какая проблема стояла}
- **Альтернативы:** {что рассматривали}
- **Почему так:** {аргументация}

### Раздельное монорепо frontend + backend

- **Решение:** фронтенд (Vue 3 + Pinia + TS) и бэкенд (NestJS + TypeORM + PostgreSQL) — две независимые директории `frontend/` и `backend/`, связаны только REST-контрактом.
- **Дата:** 2026-06-03
- **Контекст:** старт проекта, выбор структуры.
- **Альтернативы:** SSR-фреймворк (Nuxt), единый full-stack пакет.
- **Почему так:** явная граница между клиентом и сервером, независимые деплои, чистое разделение ответственности.

---

## Сделано (recent)

_(Список значимых изменений в хронологическом порядке — НОВЫЕ СВЕРХУ. Не каждый коммит — только значимые milestones.)_

- **2026-06-03** — Проверка лайков. Backend: `InstagramService` (cookie-auth из env, web `www.instagram.com/api/v1/media/{id}/likers/` + mobile fallback `i.instagram.com`, кэш www-claim, native fetch — без axios), util `extractShortcode` + `shortcodeToMediaId` (base64 алгоритм), `LikesService` (активные аккаунты vs likers, lowercase-сверка), `POST /api/likes/check {postUrl}`. Подход скопирован из `sale_scout/ss-video-analysis/scraper` (там cookie-based приватный API). Frontend: `CheckView.vue` (`/check`) — инпут ссылки, таблица результатов (лайкнул да/нет), сводка + предупреждение про cap likers. 21 backend unit-тест. Error-пути проверены вживую (400 на плохой url, 503 «cookies not configured»). **Нужны IG cookies в `backend/.env`** для реальной проверки.
- **2026-06-03** — UI-редизайн на **Tailwind v4 + shadcn-vue** (reka-ui, lucide-vue-next). Установлен `@tailwindcss/vite`, init shadcn-vue (neutral, css-vars в `src/assets/main.css`), компоненты в `src/components/ui/*` (button/input/label/card/table/badge/switch/skeleton). Новый app-shell (`App.vue`: sticky header, бренд, nav, переключатель тёмной темы через `composables/useColorMode.ts`). HomeView — hero + карточки (статус backend, переход к аккаунтам). AccountsView переписан на Card/Table/Switch/Badge/Skeleton. Тёмная тема работает. Визуально проверено скриншотами (light+dark). Удалён orphan `assets/base.css`.
- **2026-06-03** — CRUD для инстаграм-логинов (`accounts`). Backend: entity `Account` (username unique, нормализуется trim+lowercase), DTO с class-validator + `@Transform` (нормализация username до валидации), `AccountsService`/`Controller` (`/api/accounts`, GET/POST/PATCH/DELETE), миграция `CreateAccount` применена. Дедуп username case-insensitive (409), валидация (400), 404 на missing, 204 на delete. Frontend: `api/accounts.ts` + расширенный `http.ts` (apiPost/Patch/Delete, парсинг Nest-ошибок), Pinia store `accounts`, страница `AccountsView.vue` (`/accounts`) — список/добавление/inline-edit/toggle active/удаление. 8/8 backend unit-тестов. Live CRUD smoke-test через прямой API и через Vite-проксю пройден. Чекинг лайков/авторизация — следующий шаг (пользователь покажет).
- **2026-06-03** — Scaffold `frontend/` (Vue 3.5 + Pinia 3 + TS + Vue Router + Vitest + Playwright + ESLint/Prettier через create-vue 3.22) и `backend/` (NestJS 11 + TypeORM 1.0 + pg + @nestjs/config + class-validator). Связал фронт↔бэк: backend под префиксом `/api` + CORS на `FRONTEND_ORIGIN`, frontend проксирует `/api` в Vite на `VITE_API_PROXY_TARGET`. Добавлен `/api/health` + Pinia store `health` + HomeView показывает статус коннекта. Live smoke-test пройден: `localhost:5173/api/health` → backend → `{status:ok}`. Все gates зелёные (build/lint/test обе стороны).
- **2026-06-03** — Инициализирован Claude Code: создан CLAUDE.md, STRUCTURE.md, MEMORY.md, TESTING-SKILL.md, `.claude/rules/*`.

---

## В работе сейчас

_(Что запущено прямо сейчас, не доделано. Если ничего — удали секцию.)_

- _(пусто)_

---

## TODO / в планах

_(Не коммит-уровень задачи, а крупные блоки. Мелочи — в таск-трекере.)_

- **IG cookies:** вставить реальные значения сессии в `backend/.env` (INSTAGRAM_SESSIONID, INSTAGRAM_CSRFTOKEN, ds_user_id, mid, ig_did, datr, rur). Без них `/api/likes/check` отдаёт 503. Значения брать из залогиненной сессии браузера (как в `ss-video-analysis/scraper`).
- **Likers cap:** Instagram отдаёт ограниченный список лайкнувших — для постов с очень большим числом лайков часть аккаунтов может не попасть в выборку (`likersFetched < totalLikes`). Если понадобится точность на больших постах — думать про другой подход.
- `git init` + первый commit (проект ещё не под git).
- Заполнить описание проекта и критичные user flows в CLAUDE.md.

---

## Известные проблемы / ограничения

_(Баги которые не фатальные но известны. Ограничения окружения. Гейты которые блокируют прогресс.)_

- **Local dev DB:** на этой машине Homebrew-Postgres, дефолтный суперюзер — `mak` (trust-auth, без пароля). Для проекта создан отдельный role `postgres`/`postgres` (LOGIN CREATEDB) и БД `control_like` (owner postgres), чтобы дефолты из `backend/.env.example` работали из коробки. На других машинах — поправить `backend/.env`.
- Backend подключается к БД на старте (TypeORM eager) — без живого Postgres `npm run start` упадёт явной ошибкой (это by design, NO FALLBACKS).

---

## Что НЕ работает как ожидалось (анти-решения)

_(Подходы которые пробовали и отказались. Чтобы не повторять.)_

- _(пусто)_

---

## External integrations — состояние

_(Если проект зависит от внешних API — здесь их состояние, rate limits, issues, деградации.)_

- none (внешних API пока нет)

---

## Последняя сессия — summary

_(Короткий дамп предыдущей сессии. Обновляется в конце каждой сессии, перезаписывается целиком.)_

- **Дата:** 2026-06-03 08:09:09
- **Что делали:** инициализация проекта через `/init-full` — сгенерированы файлы правил и документации.
- **Что не успели:** _(пусто)_
- **Блокеры:** _(нет)_
- **Next:** заполнить специфику проекта в `CLAUDE.md` (описание, критичные flows), scaffold `frontend/` и `backend/`, начать разработку.

---

## Правила ведения MEMORY.md

1. **Обновляй в конце задачи, не в начале.** В начале — читай.
2. **Архитектурные решения — только важные.** Не пиши каждое мелкое решение.
3. **Recent ограничивай 20-30 записями.** Старое удаляй или переноси в `history/` если очень нужно.
4. **Known issues фиксируй сразу** — потом забудешь.
5. **Не дублируй git log** — это про "что" и "почему", а не "какой commit hash".

---

## Telegram-бот (2026-06-04)

Добавлен Telegram-бот как второй интерфейс к бэкенду (модуль backend/src/telegram/).
- Стек: grammY напрямую (не nestjs-telegraf — Nest 11 peer-dep риск), long-polling, NestJS lifecycle.
- Команды: /start /help /add /list /remove /check. Переиспользует AccountsService + LikesService (общий список с вебом).
- Доступ: whitelist по TELEGRAM_ALLOWED_IDS (CSV). Бот опционален: без TELEGRAM_BOT_TOKEN не стартует (лог-warning).
- Логика в TelegramCommandsService (11 unit-тестов), grammY-обвязка в TelegramBotService (без unit-теста by design).
- Общие regex в src/common/instagram.constants.ts (username + post URL) используются в DTO и боте.
- Spec: docs/superpowers/specs/2026-06-04-telegram-bot-design.md; Plan: docs/superpowers/plans/2026-06-04-telegram-bot.md.
