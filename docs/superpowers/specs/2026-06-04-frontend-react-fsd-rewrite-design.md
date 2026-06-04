# Design: переписывание фронта Control Like (Vue → React + FSD)

**Дата:** 2026-06-04
**Статус:** утверждён, готов к плану реализации

## Цель

Полностью переписать фронтенд `frontend/` с Vue 3 + Pinia на React 19 + TypeScript,
используя архитектуру Feature-Sliced Design (FSD 2.1). Бэкенд-контракт
(`/accounts`, `/likes/check`, `/health`) **не меняется** — переписывается только клиент.

## Решения (зафиксированы с пользователем)

- **Размещение:** заменить `frontend/` in-place. Vue-код остаётся в git-истории.
- **Стек данных:** React Router + TanStack Query (серверное состояние) + Zustand (UI-состояние).
- **Дизайн:** взять за референс `/Users/mak/Desktop/all_project/auction/frontend`
  (зелёная oklch-палитра, Geist Variable, shadcn `radix-nova`, sticky header).
- **Архитектура:** Feature-Sliced Design 2.1.
- **i18n:** русский + английский с переключением языка. Дефолт — русский,
  авто-детект + сохранение выбора в localStorage. Все UI-строки — через ключи `t('...')`.

## Стек

| Слой | Технология |
|---|---|
| Core | React 19 + TypeScript strict, Vite 8 |
| Routing | react-router-dom 7 |
| Server state | @tanstack/react-query 5 (accounts, health, likes-check) |
| UI state | Zustand 5 (тема light/dark, persist) |
| Styling | Tailwind v4 + shadcn (`radix-nova`) + `radix-ui` primitives |
| Icons / Font | `lucide-react` + `@fontsource-variable/geist` |
| i18n | `i18next` + `react-i18next` + `i18next-browser-languagedetector` (RU/EN) |
| Tests | Vitest + React Testing Library; Playwright-конфиг сохраняется |

## Визуал (из референса auction)

- Зелёная oklch-палитра (light + dark), те же CSS-токены, Geist Variable.
- Header: sticky, `backdrop-blur`, лого-плашка `bg-primary` с иконкой `Heart` +
  «Control Like.» (точка акцентным цветом), навигация (Home / Accounts / Check / About),
  toggle темы.
- Cards: `rounded-xl`, `ring-1 ring-foreground/10`. Контейнер `max-w-5xl`/`max-w-7xl`.
- Тексты — на русском, как в текущей версии.
- Акцентный цвет — зелёный (как референс). Поменять на розово-красный = правка токенов
  в `app/styles/index.css`, если потребуется позже.

## Правила FSD 2.1 (enforcement)

- Слои сверху вниз: `app → pages → widgets → features → entities → shared`.
- Импорт **только вниз** по слоям. Нельзя вбок (slice → slice того же слоя) и вверх.
- Каждый срез имеет публичный API (`index.ts`); снаружи импортим только его, не внутренности.
- Сегменты: `ui` / `model` / `api` / `lib` — создаются только нужные, пустых нет.

## Структура

```
frontend/src/
├── app/
│   ├── providers/
│   │   ├── query-provider.tsx        # QueryClientProvider
│   │   └── router-provider.tsx       # BrowserRouter + <Routes>
│   ├── styles/index.css              # tailwind + shadcn + зелёные токены
│   └── index.tsx                     # сборка провайдеров (рендерится из main.tsx)
│
├── pages/
│   ├── home/         { ui/, index.ts }
│   ├── accounts/     { ui/, index.ts }
│   ├── check/        { ui/, index.ts }
│   └── about/        { ui/, index.ts }
│
├── widgets/
│   ├── site-header/      # навигация + theme-toggle + language-switcher
│   ├── accounts-table/   # account-row + edit/delete/toggle + add-account
│   └── likes-result/     # таблица результатов проверки
│
├── features/
│   ├── add-account/        { ui/, model/ (useCreateAccount), index.ts }
│   ├── edit-account/       { ui/, model/ (useUpdateAccount), index.ts }
│   ├── delete-account/     { ui/, model/ (useDeleteAccount), index.ts }
│   ├── toggle-account/     { model/ (useUpdateAccount isActive), index.ts }
│   ├── check-likes/        { ui/, model/ (useCheckLikes), index.ts }
│   ├── theme-toggle/       { ui/, model/ (zustand theme-store), index.ts }
│   └── language-switcher/  { ui/ (dropdown RU/EN), index.ts }
│
├── entities/
│   ├── account/    { api/ (raw CRUD), model/ (types + queryKeys + useAccounts), ui/ (AccountRow), index.ts }
│   ├── health/     { api/, model/ (useHealth), ui/ (StatusBadge), index.ts }
│   └── like-check/ { api/, model/ (types), ui/ (LikeResultRow), index.ts }
│
└── shared/
    ├── api/      client.ts (apiGet/Post/Patch/Delete + ApiError), index.ts
    ├── config/   env.ts, query-client.ts, index.ts
    ├── i18n/     index.ts (init i18next + detector), locales/ru.json, locales/en.json
    ├── lib/      utils.ts (cn), index.ts
    └── ui/       shadcn: button card input label badge switch table skeleton dropdown-menu + index.ts
```

## Поток данных

- **TanStack Query** владеет серверным состоянием. Query-функции и `queryKeys` —
  в `entities/*/model`; мутации — в `features/*/model`, инвалидируют `['accounts']`.
  Likes-check — `useMutation`. Зависимости строго вниз (features → entities → shared).
- **Zustand** — только тема: `features/theme-toggle/model`, persist в localStorage,
  класс `.dark` на `<html>`.
- **API-клиент** — `shared/api/client.ts`: fetch-обёртка с `credentials: 'include'`,
  `apiGet/apiPost/apiPatch/apiDelete`, `ApiError` (парсинг Nest-ошибок: `message` строка/массив).
- **ENV** — `shared/config/env.ts`: `VITE_API_BASE_URL` (default `/api`, проксируется Vite
  на бэкенд в dev). Сохраняем dev-proxy в `vite.config.ts`.

## i18n (RU/EN)

- Инициализация — `shared/i18n/index.ts`: `i18next` + `react-i18next` +
  `i18next-browser-languagedetector` (порядок: localStorage → navigator), импортируется в `main.tsx`.
- Языки: `ru` (дефолт/fallback) и `en`. Словари — `shared/i18n/locales/{ru,en}.json`,
  плоские неймспейсы по экранам: `header.*`, `home.*`, `accounts.*`, `check.*`, `about.*`, `common.*`.
- Переключатель — `features/language-switcher` (dropdown в хедере), меняет язык через
  `i18n.changeLanguage`, выбор сохраняется детектором в localStorage (ключ `i18nextLng`).
- **Правило:** ни одной хардкод-строки в компонентах — только `t('key')`. Оба словаря
  держим в синхроне (одинаковый набор ключей).

## Функциональность (1:1 с текущей версией)

- **Home:** статус бэкенда (`GET /health`) с бейджем online/loading/error + кнопка «Проверить снова»
  + 3 карточки-ссылки (Accounts, Check).
- **Accounts:** таблица аккаунтов; форма добавления (username + опц. имя);
  inline-редактирование строки; switch «активен» (toggle); удаление с подтверждением.
  Состояния: loading (Skeleton) / error (destructive-баннер) / empty / success.
- **Check:** поле ссылки на пост → `POST /likes/check` → таблица «кто из активных аккаунтов
  лайкнул» + сводка (totalLikes, likedCount/checked, предупреждение если likersFetched < totalLikes).
  Состояния: loading / error / empty (нет активных аккаунтов) / success.
- **About:** краткая страница о приложении.

## Контракты API (без изменений)

```ts
// account
interface Account { id: number; username: string; fullName: string | null;
  isActive: boolean; createdAt: string; updatedAt: string }
interface CreateAccountPayload { username: string; fullName?: string; isActive?: boolean }
type UpdateAccountPayload = Partial<CreateAccountPayload>
// GET /accounts -> Account[]; POST /accounts; PATCH /accounts/:id; DELETE /accounts/:id

// likes
interface LikeCheckResultItem { id: number; username: string; fullName: string | null; liked: boolean }
interface LikeCheckResult { postUrl: string; shortcode: string; mediaId: string;
  totalLikes: number; likersFetched: number; checked: number; likedCount: number;
  results: LikeCheckResultItem[] }
// POST /likes/check { postUrl } -> LikeCheckResult

// health
// GET /health -> { status: string; service: string }
```

## Тесты и гейты

- Vitest + React Testing Library: `shared/api/client.ts`, хуки account-мутаций,
  ключевые взаимодействия страниц (добавление аккаунта, проверка лайков, состояния ошибок/empty),
  переключение языка RU↔EN. Проверка синхронности ключей `ru.json` и `en.json`.
- Playwright-конфиг сохраняется (e2e — отдельная сессия по TESTING-SKILL.md).
- Гейты перед DONE: `npm run lint` + `npm run build` + `npm run test` — все зелёные.

## Обновление документации

- `STRUCTURE.md` и `CLAUDE.md` (раздел Tech Stack / frontend) обновить: Vue → React + FSD.
- `MEMORY.md` — зафиксировать решение о переписывании и архитектуре.

## Out of scope

- Изменения бэкенда.
- Настройка реальных Instagram session-cookie.
- CI/CD (в проекте отсутствует).
- Новые фичи сверх текущей функциональности.
