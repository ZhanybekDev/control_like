# Research: публичная саморегистрация аккаунтов (2026-06-18)

## Задача
Открытая (без auth) страница, где люди сами оставляют заявку: WhatsApp, ФИО,
Подразделение, Должность, Instagram-логин. Решение пользователя: очередь +
модерация, WhatsApp в формате +996, подразделение/должность — свободный текст.

## Existing solutions в кодбазе (переиспользуем, не пишем заново)
- **Валидация телефона +996:** `backend/src/common/phone.constants.ts`
  (`KYRGYZSTAN_PHONE_REGEX`, `normalizePhone`, `PHONE_FORMAT_MESSAGE`) +
  фронт `frontend/src/shared/lib/phone.ts` (`isValidKgPhone`, `normalizeKgPhone`).
  → WhatsApp валидируем тем же.
- **Валидация IG-логина:** `backend/src/common/instagram.constants.ts`
  (`INSTAGRAM_USERNAME_REGEX`).
- **Публичные роуты:** декоратор `@Public()` (`auth/decorators`) + глобальный
  `JwtAuthGuard`. Публичная страница на фронте — вне `RequireAuth`/`AppLayout`
  (паттерн `/login`).
- **CRUD-паттерн модуля:** `accounts` (entity + dto + service + controller +
  module + spec). Approve переиспользует `AccountsService.create`.
- **Форма:** паттерн `features/add-account/ui/add-account-form.tsx`.

## Новая зависимость: rate-limit публичного эндпоинта
- **@nestjs/throttler** — официальный пакет NestJS, latest **6.5.0**
  (опубликован 2025-12-02). peerDependencies: `@nestjs/common`/`@nestjs/core`
  `^11.0.0` (в проекте 11.1.24), `reflect-metadata ^0.2.0` (в проекте 0.2.2)
  → полностью совместим. Источник: npm registry (`npm view`), авторитетен для
  версии и peer-deps; пакет официальный и широко используемый.
- Применение: `ThrottlerModule.forRoot` + точечный `@Throttle` на публичном
  `POST /api/submissions` (защищённые admin-роуты не лимитируем).

## Recommendation
Отдельный модуль `submissions` (entity `account_submission` + статус
pending/approved/rejected), публичный POST с throttle, защищённые list/approve/
reject/delete. Approve → `AccountsService.create`. Анти-дубль по IG-логину
(против `accounts` и pending-заявок). Фронт: публичная `/register` + админская
`/submissions`.
