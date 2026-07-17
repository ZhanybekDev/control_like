# Code Review — register-pssi-fields (iteration 2)

**Timestamp:** 2026-07-16 16:07:37
**Verdict:** `APPROVE`
**Iteration:** 2 (register/submission extension of the account-pssi work)
**Files reviewed:** 10 (task-scoped)
**Blocking findings:** 0
**Critical findings:** 0
**Minor findings:** 2
**Hard Rules violations:** 0

---

## Scope

Расширение: те же поля (Название ПССИ, ПИН, Город рождения, Telegram) добавлены в
публичную форму регистрации `/register` и submission-поток; «Подразделение»
переименовано в «Название ПССИ»; поля переносятся в аккаунт при одобрении заявки.

**Backend:** `submissions/entities/account-submission.entity.ts`,
`migrations/1782400000000-RenameSubmissionDepartmentAddPssiFields.ts` (new),
`submissions/dto/create-submission.dto.ts`, `submissions/submissions.service.ts`,
`submissions/submissions.service.spec.ts`.

**Frontend:** `entities/submission/model/types.ts`,
`features/submit-account/ui/submit-account-form.tsx`,
`pages/submissions/ui/submissions-page.tsx`,
`pages/register/ui/register-page.test.tsx`,
`pages/submissions/ui/submissions-page.test.tsx`.

---

## Findings by Dimension

### D1. Correctness — Clean
DTO required + формат-валидация; `pin` нормализуется (14 цифр), telegram → без `@`,
lowercase, пустой → отсутствует в payload. Проверено вживую: невалидный ПИН → 400,
валидная заявка → 201.

### D2. Integration — Clean
Переименование `department`→`pssiName` покрыто во всех потребителях (форма,
админ-страница, типы, сервис) — build зелёный. `approve()` переносит новые поля в
`accounts.create()`; nullable-поля submission прокинуты через `?? undefined` под
опциональный тип DTO аккаунта. Миграция `RENAME COLUMN` сохраняет существующие
данные (проверено — применилась к БД с колонкой). End-to-end вживую: заявка → список
у админа → одобрение → аккаунт со всеми перенесёнными полями.

### D4. Error Handling — Clean
Публичный непроверенный ввод валидируется строго на сервере (required + PIN 14 цифр).
Никаких молчаливых дефолтов. Telegram-optional реализован явно (omit при пустом).

### D10. Security — см. M1

### D11. Test Coverage — см. M2
Backend: dto-фикстура + approve-ассерт с новыми полями. Frontend: register payload
+ disabled-until-valid, submissions рендер новых полей.

Остальные dimensions — Clean.

---

## Minor Findings

- **M1** `submit-account-form.tsx` (DRAFT persistence) — ПИН (персональный
  идентификационный номер) сохраняется в `localStorage`-черновик наравне с ФИО/
  телефоном. Для internal-tool на личном устройстве заявителя приемлемо, но это ПДн
  в незашифрованном сторедже. Если потребуется — исключить `pin` из persist-черновика.
- **M2** `register-page.test.tsx` — путь «telegram указан» не покрыт отдельным
  assert (payload проверяется `toMatchObject`, отсутствие/наличие telegram не
  утверждается). Опциональное поле, живой прогон подтвердил нормализацию — Minor.

---

## Blast Radius Analysis

Затрагивает публичную регистрацию, submission-модерацию и схему `account_submission`
(обратимая миграция `RENAME` + 3 nullable-колонки). `approve()` теперь обогащает
создаваемый аккаунт. Аккаунтный `create()` (бот/веб) не затронут. Существующие заявки
переживают миграцию (department→pssiName сохраняет данные; pin/birthCity/telegram=null).

---

## Verdict Rationale

Ноль blocking/critical/hard-rules. Строгая серверная валидация публичного ввода,
корректный перенос данных, обратимая миграция, все гейты зелёные (backend 139,
frontend 39), end-to-end подтверждён живым прогоном. 2 minor — приватность черновика
и косметика покрытия, не блокируют.

---

## Next Action

- **APPROVE** → готово к коммиту. M1 (ПИН в localStorage) стоит решить, если проект
  начнёт трактовать ПИН как чувствительные ПДн.
