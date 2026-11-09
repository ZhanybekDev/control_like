# Code Review — close-bot-instagram-takeover (iteration 3)

**Timestamp:** 2026-11-09 18:22:21
**Verdict:** `APPROVE`
**Iteration:** 3 (контрольный проход после фикса трёх Minor из iter2)
**Files reviewed:** 32 (22 modified + 2 deleted + 8 new, без .claude/)
**Lines changed:** +1188 / -305 (tracked) + 449 (new files)
**Blocking findings:** 0
**Critical findings:** 0
**Minor findings:** 1
**Hard Rules violations:** 0

Scope: только незакоммиченные изменения в worktree `control_like-remove-pin`
(ветка `feature/remove-pin-phone-login`); коммит 06e1d4e — контекст.
План: `.claude/plans/close-bot-instagram-takeover.md`.
Предыдущие ревью: `code-2026-11-09_17-58-56_…-iter1.md`, `code-2026-11-09_18-15-12_…-iter2.md`.

---

## Git Diff Snapshot (список файлов)

```
 M MEMORY.md, STRUCTURE.md, docs/REGISTRATION.md
 M backend/src/accounts/accounts.service.ts (+spec)
 M backend/src/common/login-username.ts           (LOGIN_TRIM_CHARACTERS — теперь \u-escape)
 M backend/src/submissions/submissions.service.ts (+spec)
 M backend/src/telegram/telegram-bot.service.ts, telegram-commands.service.ts (+specs)
 M frontend/src/entities/account/index.ts
 M frontend/src/entities/submission/model/conflict.ts   (на shared conflictCode)
 M frontend/src/features/add-account/ui/add-account-form.tsx (на model/create-error)
 M frontend/src/features/edit-account/ui/edit-account-row.tsx (+test)
 M frontend/src/shared/api/index.ts, shared/i18n/locales/{ru,ky}.json
 M frontend/src/widgets/submissions-review/ui/submissions-review.tsx (+test)
 D frontend/src/entities/account/lib/phone-taken.ts (+test)
?? backend/src/accounts/login-taken.exception.ts, login-key.sql.spec.ts
?? backend/src/common/login-username.spec.ts
?? frontend/src/entities/account/lib/taken-errors.ts (+test)
?? frontend/src/features/add-account/model/create-error.ts (+test)
?? frontend/src/shared/api/conflict-code.ts (+test)
```

---

## Проверка Minor из iter2

| # | Finding iter2 | Статус | Evidence |
|---|---|---|---|
| M1 | Невидимые символы в `LOGIN_TRIM_CHARACTERS` | ✅ | `backend/src/common/login-username.ts:26-27` — `'\t\n\v\f\r    …     　﻿'`; спек `login-username.spec.ts` сверяет набор со всеми кодами 0..0xFFFF, на которых JS `trim()` срезает символ. Набор совпадает с ECMAScript WhiteSpace+LineTerminator. |
| M2 | Дубль разбора тела 409 | ✅ | `shared/api/conflict-code.ts` — `conflictCode(error): string \| null` + `hasConflictCode` поверх него; `entities/submission/model/conflict.ts` зовёт `conflictCode` и сужает через прежний `isConflictCode` (поведение то же: не-строковый код раньше тоже отсеивался). Экспорт через публичный `shared/api/index.ts`. Тесты `conflict-code.test.ts` (409 с кодом / без кода / нестроковый / другой статус / не ApiError). |
| M3 | Ветка LOGIN_TAKEN в add-account не покрыта | ✅ | `features/add-account/model/create-error.ts` — чистая `createAccountErrorText` (PHONE_TAKEN → LOGIN_TAKEN → 409 без кода → raw), форма только переводит ключ; `create-error.test.ts` покрывает все четыре ветки, включая «LOGIN_TAKEN — не "уже в списке"». FSD: features/model → entities/shared, вверх не импортирует. |

---

## Files Reviewed (свежий проход)

| File | Что проверено |
|---|---|
| `accounts.service.ts` | `create` (проверка ключа до `saveOnPosition`/`ensureLogin`, опции), `update` (проверка после in-memory `username`, до остальных полей и записи), `linkTelegramChat` (проверка до присвоения полей), `linkTelegramChatToAccount` (только chat id), `assertLoginKeyFree` (`Raw` параметризован, обе ветки where, `exceptAccountId`); все вызовы `linkTelegramChat*` (grep: 3 внутренних + approve + бот) |
| `login-taken.exception.ts` | 409 `{code: 'LOGIN_TAKEN'}` |
| `submissions.service.ts` | approve: `create(..., { allowDisabledLogin: false })` → `linkTelegramChatToAccount(created, chatId)` → пароль на ключ карточки |
| `telegram-bot.service.ts` | `/start <token>` (`ok:false` не уходит в handshake), `message:contact` (`contact.user_id === from.id`), `message:text` (ничего не привязывает), `awaitingLogin` удалён полностью |
| `telegram-commands.service.ts` | `linkByToken`/`linkByPhone` ловят только `LoginTakenException`, прочее пробрасывают; `handleAdd` — LoginTaken раньше общей 409 |
| `login-key.sql.spec.ts` | реальный PostgreSQL; CI поднимает `postgres:17` с `control_like_test` (`.github/workflows/deploy.yml`), конвенция `*.sql.spec.ts` уже есть в 9 местах |
| Frontend | `conflict-code.ts`, `taken-errors.ts`, `create-error.ts`, `add-account-form.tsx`, `edit-account-row.tsx`, `submissions-review.tsx`, `conflict.ts`, локали, тесты edit-account-row и submissions-review |
| Docs | grep устаревших имён (`phone-taken`, `awaitingLogin`, `completeRegistration`, `linkTelegramChatByUsername`) вне MEMORY-истории — нет |

---

## Security — что проверено и чисто

- **Telegram chat:** привязка только своим контактом или живым токеном; текст после неудачи ничего не пишет; токен при отказе не гасится (`save` не вызывается). Approve переносит лишь chat id своего же хендшейка на только что созданную карточку.
- **Ключ логина (вход по номеру, Mini App, `/newpassword`):** все писатели (`create`, `update`, `linkTelegramChat`) проверяют до записи; публичный approve не перевыдаёт отключённый логин; JS-ключ и SQL-ключ режут один набор символов.
- **FE коды:** LOGIN_TAKEN после PHONE_TAKEN и до общей 409 во всех трёх формах; ru/ky паритет `fields.loginTaken`, `submissions.duplicate`.
- Гонка проверка→запись, наследование истории на админском пути, `remove()`/`findByLoginUsername` — в Risks/Out of scope плана, не переподнимается.

---

## Minor Findings
_(не блокируют APPROVE)_

- **M1** `STRUCTURE.md:760` и `:306` — после фиксов iter2 карта отстала: строка `shared/api/conflict-code.ts` описывает только `hasConflictCode` (нет `conflictCode`, которым теперь пользуется и `entities/submission/model/conflict.ts`), а новый сегмент `features/add-account/model/create-error.ts` (`createAccountErrorText`) не упомянут нигде (CLAUDE.md §2 «обнови STRUCTURE.md при изменении структуры»). Дописать одну-две строки.

---

## Hard Rules Violations

Нет. NO FALLBACKS: отказы явные, catch только по `LoginTakenException`. Новый UI-текст — ключами в ru и ky. Тесты на security-свойства есть (mock + PostgreSQL + FE). TODO/FIXME/any нет. FSD-направление импортов соблюдено.

---

## Blast Radius Analysis

Все писатели ключа логина и все пути привязки Telegram. Фиксы iter3 — чисто рефакторинг FE (общий парсер 409, вынос маппинга ошибки) и запись константы escape-последовательностями; поведение не меняется, покрыто тестами.

---

## Verdict Rationale

Три Minor iter2 закрыты и подтверждены кодом и тестами. Свежий проход по всему diff не нашёл путей привязать Telegram-чат, вход по номеру, Mini App или `/newpassword` к чужому логину/карточке. Осталась одна документационная мелочь в STRUCTURE.md.

---

## Next Action

- **APPROVE** → flow продолжает в verify-ui / finalize.
