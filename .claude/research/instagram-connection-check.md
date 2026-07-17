# Spec: Проверка подключения к Instagram + обновление кук

**Дата:** 2026-06-13
**Тип:** vertical slice (БД → backend → frontend), ~одна сессия

## Проблема

IG-куки (`INSTAGRAM_SESSIONID`, `INSTAGRAM_CSRFTOKEN`, …) живут в `.env` и читаются
`ConfigService` на старте процесса (`instagram.service.ts:68-83`). Они протухают;
сейчас при протухании `getPostLikers` кидает `UnauthorizedException` (`:215-218`),
но UI вокруг этого нет, а обновить куки без перезапуска бэкенда невозможно.

## Решения (утверждены с пользователем)

1. **Хранилище:** БД, таблица `app_setting(key, value)`. Сервис читает оттуда с
   in-memory кэшем. Первый старт — сид-миграция переносит значения из `.env`.
2. **UI:** индикатор статуса в шапке сайта (`site-header`).
3. **Триггер модалки:** клик по индикатору + авто при реальном 401/403 от проверки лайков.
4. **Ввод кук:** вставка сырой cookie-строки (парсится в поля) + редактируемые поля.
5. **Префилл формы:** полные значения кук (всё под JWT, single-admin).
6. **Probe валидности:** `GET i.instagram.com/api/v1/accounts/current_user/` —
   требует валидной сессии, 401/403 при протухании, возвращает `@username`.

## Зависимости

Новых нет. Используем существующие: TypeORM, class-validator, @nestjs/config
(backend); `shared/ui/dialog.tsx`, Zustand, TanStack Query, FSD (frontend).

## Архитектура

### Backend
- `SettingsModule`: `AppSetting` entity (`key` PK, `value` text, `updatedAt`),
  `SettingsService` (get/getMany/set/setMany + кэш, инвалидация при записи).
- Миграция `SeedInstagramSettings`: создаёт таблицу, сидит `instagram.*` ключи из env.
- `InstagramService`: `cookies()` читает из `SettingsService`; новый
  `checkConnection(): { status: 'ok'|'expired'|'error', username?, message? }`.
- `InstagramController` (под JWT):
  - `GET /api/instagram/status` → checkConnection.
  - `GET /api/instagram/cookies` → текущие значения для префилла.
  - `PUT /api/instagram/cookies` → валидация → settings.setMany → инвалидация кэша → re-check.
- Likes-flow: при протухании 401 отдаёт стабильный код `INSTAGRAM_SESSION_EXPIRED`.

### Frontend (FSD)
- `entities/instagram`: типы + хуки `useInstagramStatus`, `useUpdateInstagramCookies`.
- `features/instagram-connection`: индикатор (точка green/red/grey + `@username` /
  «Сессия истекла» / «Проверка…») + модалка (реюз `shared/ui/dialog.tsx`).
  Модалка: textarea «вставьте cookie-строку» → «Распарсить» → поля → Save → PUT → re-check.
- Zustand `instagramModalStore`: общий флаг открытия (клик по индикатору +
  `onError` мутации проверки лайков при `INSTAGRAM_SESSION_EXPIRED`).
- Встройка индикатора в `site-header`.

## Поток данных

Загрузка → шапка `GET /status` (refetch-интервал) → индикатор. Клик → re-check,
при `expired` открывает модалку. Проверка лайков падает `INSTAGRAM_SESSION_EXPIRED` →
`onError` открывает модалку. Save → инвалидирует `/status` → индикатор обновляется.

## Обработка ошибок (NO FALLBACKS)

`expired` (401/403) → модалка. `error` (сеть, 429 rate-limit) → тост, не модалка.
Никаких молчаливых дефолтов.

## Безопасность / known limitations

Куки в БД plaintext (как было в `.env`, single-admin internal tool). Шифрование не
добавляем (YAGNI) — зафиксировать в MEMORY.md как known-limitation.

## Тесты

- Backend: `SettingsService` (get/set/cache), `checkConnection` (мок fetch → 200/401/network), миграция.
- Frontend: парсинг cookie-строки, состояния индикатора, хук обновления.
