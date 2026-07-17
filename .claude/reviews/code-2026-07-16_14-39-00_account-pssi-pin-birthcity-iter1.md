# Code Review — account-pssi-pin-birthcity (iteration 1)

**Timestamp:** 2026-07-16 14:39:00
**Verdict:** `APPROVE`
**Iteration:** 1 of max 2
**Files reviewed:** 15 (task-scoped; unrelated prior-session changes excluded)
**Lines changed:** ~+300 / -12 (task files only)
**Blocking findings:** 0
**Critical findings:** 0
**Minor findings:** 4
**Hard Rules violations:** 0

---

## Scope

Рабочее дерево содержит много несвязанных правок прошлых сессий (удаление i18n,
`like-check`, `check-likes`, изменения `accounts-page.tsx`, `accounts.controller.ts`,
`main.ts` и др.). Ревью охватывает **только файлы этой задачи** — добавление полей
`Название ПССИ` / `ПИН` / `Город рождения` аккаунтам:

**Backend:** `common/pin.constants.ts` (new), `accounts/entities/account.entity.ts`,
`migrations/1782300000000-AddAccountPssiPinBirthCity.ts` (new),
`accounts/dto/create-account.dto.ts`, `accounts/dto/update-account.dto.ts`,
`accounts/accounts.service.ts`, `accounts/accounts.service.spec.ts`.

**Frontend:** `entities/account/model/types.ts`, `shared/lib/pin.ts` (new),
`shared/lib/index.ts`, `entities/account/ui/account-row.tsx`,
`features/add-account/ui/add-account-form.tsx`,
`features/edit-account/ui/edit-account-row.tsx`,
`features/edit-account/ui/edit-account-row.test.tsx`,
`pages/accounts/ui/accounts-page.test.tsx`.

---

## Findings by Dimension

### D1. Correctness — Clean
`create()` дефолтит `pssiName → 'Центральный аппарат'`, `pin/birthCity → null`.
`update()` присваивает поля только при `!== undefined`. ПИН нормализуется (пробелы/
не-цифры), валидируется на 14 цифр. Проверено вживую: бэкфилл существующих, создание
с полями, невалидный 13-значный ПИН → 400.

### D2. Integration — Clean
`accounts.create()` вызывается из 3 мест: web-контроллер (через DTO-валидацию),
бот `/add` (`telegram-commands.service.ts:95`) и одобрение заявок
(`submissions.service.ts:181`). Последние два передают частичный объект без новых
полей. Поскольку DTO-поля `@IsOptional`, а сервис дефолтит — оба компилируются
(build зелёный) и получают корректные дефолты. `Account`-тип во фронте получил
`pssiName: string` (required) + nullable `pin/birthCity`; единственный типизированный
литерал в тестах обновлён, `tsc -b` чистый.

### D4. Error Handling — Clean
Невалидный ПИН отвергается на границе (class-validator `@Matches`), фронт блокирует
submit и показывает сообщение. Нет глушения, нет молчаливых фолбэков. Дефолт ПССИ —
явное продуктовое требование (существующим → «Центральный аппарат»), задокументирован
в константе `DEFAULT_PSSI_NAME` и комментарии миграции — это дизайн-решение, не
NO-FALLBACKS-нарушение.

### D11. Test Coverage — Minor gaps (см. M1, M2)

Остальные dimensions (D3 Performance, D5 Dead code, D6 Blast radius, D7 Health,
D8 Abstraction, D9 Reuse, D10 Security, D12 Maintainability) — Clean.

---

## Minor Findings

- **M1** `frontend/src/features/edit-account/ui/edit-account-row.test.tsx:57` — тест
  `saves the normalized payload` проверяет `toMatchObject` только по
  `username/fullName/phone`; не утверждает, что новые `pssiName/pin/birthCity`
  реально попадают в PATCH-body. Backend-покрытие есть, поведение проверено вживую,
  но прямого фронт-assert на отправку новых полей нет.
- **M2** `frontend/src/features/add-account/ui/add-account-form.tsx` — нет unit-теста
  на то, что форма блокирует submit при невалидном/пустом ПИН и пустом городе.
  `accounts-page.test.tsx` заполняет поля, но не проверяет negative-путь валидации.
- **M3** Расхождение нормализации ПИН: фронт `normalizePin` срезает все не-цифры
  (`\D`), backend `normalizePin` — только пробелы (`\s`). Безвредно (фронт всегда
  шлёт чистые цифры, backend валидирует строго и fail-fast'ит мусор), но семантика
  различается. Оставлено намеренно строгим на бэке.
- **M4** UX-последствие (по явному выбору пользователя «обязательно на редактировании»):
  у legacy-аккаунтов `pin/birthCity = null` → в форме редактирования они пустые и
  required, поэтому **любое** сохранение (даже правка имени) теперь требует заполнить
  ПИН и город. Это ожидаемое поведение data-completion, не баг.

---

## Blast Radius Analysis

Затрагивает создание/редактирование/отображение аккаунтов (web) + схему БД (одна
аддитивная миграция, обратимая `down()`). Пути бота `/add` и одобрения заявок не
ломаются — получают дефолты. Мониторинг/лайки/подписки не зависят от новых полей.
Миграция применена к локальной БД, все 15 миграций в истории, бэкфилл проверен.

---

## Verdict Rationale

Ноль blocking, ноль critical, ноль нарушений Hard Rules. Типы полные, ошибки на
границах, дефолты — осознанные продуктовые требования. Все гейты зелёные (backend
lint+build+139 тестов, frontend lint+build+38 тестов), поведение подтверждено живым
прогоном API. 4 minor — покрытие фронт-тестами и косметика, не блокируют APPROVE.

---

## Next Action

- **APPROVE** → можно финализировать (commit). M1/M2 (фронт-тесты на payload и
  negative-валидацию) стоит закрыть отдельной небольшой задачей, если хочется 100%
  покрытия фронт-логики; на корректность не влияют.
