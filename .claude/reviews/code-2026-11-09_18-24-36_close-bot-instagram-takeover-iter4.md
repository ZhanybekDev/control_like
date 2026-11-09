# Code Review — close-bot-instagram-takeover (iteration 4)

**Timestamp:** 2026-11-09 18:24:36
**Verdict:** `APPROVE`
**Iteration:** 4 (контрольный проход после фикса Minor iter3)
**Files reviewed:** 32 (22 modified + 2 deleted + 8 new, без .claude/)
**Lines changed:** +1189 / -305 (tracked) + ~450 (new files)
**Blocking findings:** 0
**Critical findings:** 0
**Minor findings:** 1
**Hard Rules violations:** 0

Scope: только незакоммиченные изменения в worktree `control_like-remove-pin`
(ветка `feature/remove-pin-phone-login`); коммит 06e1d4e — контекст.
План: `.claude/plans/close-bot-instagram-takeover.md`.
Предыдущие ревью: `code-…-iter1.md`, `code-…-iter2.md`, `code-2026-11-09_18-22-21_…-iter3.md`.

---

## Git Diff Snapshot (список файлов)

```
 M MEMORY.md, STRUCTURE.md, docs/REGISTRATION.md
 M backend/src/accounts/accounts.service.ts (+spec)
 M backend/src/common/login-username.ts
 M backend/src/submissions/submissions.service.ts (+spec)
 M backend/src/telegram/telegram-bot.service.ts, telegram-commands.service.ts (+specs)
 M frontend/src/entities/account/index.ts
 M frontend/src/entities/submission/model/conflict.ts
 M frontend/src/features/add-account/ui/add-account-form.tsx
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

## Проверка Minor из iter3

| # | Finding iter3 | Статус | Evidence |
|---|---|---|---|
| M1 | STRUCTURE.md без `conflictCode` и `features/add-account/model/create-error.ts` | ✅ | `STRUCTURE.md` (frontend-карта): строка `shared/api/conflict-code.ts conflictCode(error) — body.code отказа 409 или null; hasConflictCode(error, code) поверх него (isPhoneTakenError / isLoginTakenError, submissionConflictCode)`; в блоке entities/features добавлена строка `features/add-account/model/create-error.ts — createAccountErrorText: … PHONE_TAKEN → fields.phoneTaken, LOGIN_TAKEN → fields.loginTaken, прочий 409 → accounts.add.duplicate`. Совпадает с кодом (`create-error.ts`, `conflict-code.ts`). |

---

## Files Reviewed (свежий проход)

| File | Что проверено |
|---|---|
| `accounts.service.ts` | `create` — `assertLoginKeyFree` после `assertUsernameIsFree`, до `assertPhoneIsFree`/`saveOnPosition`/`ensureLogin`; `options` по умолчанию `{allowDisabledLogin: true}`. `update` — `previousLogin` до правок, проверка после in-memory `username`, только при смене ключа, до записи. `linkTelegramChat` — `nextLogin` до мутации полей, проверка с `exceptAccountId`, `allowDisabledLogin: false`; токен не гасится при отказе (save не вызывается). `linkTelegramChatToAccount` — только chat id. `assertLoginKeyFree` — `Raw` с параметрами `:loginKey`/`:loginTrimChars` (нет интерполяции значений), обе ветки where. Вызовы: `allowDisabledLogin` / `linkTelegramChatToAccount` — только `submissions.service.ts:387,395` вне сервиса. |
| `submissions.service.ts` | approve: `create(…, undefined, {allowDisabledLogin:false})` → `linkTelegramChatToAccount(created, chatId)` → пароль на `loginUsernameOf(account)`. |
| `telegram-bot.service.ts` | `awaitingLogin` удалён полностью; `message:text` → только `kpdFollowup`; `/start <token>` `ok:false` → `warn` + reply, без handshake. |
| `telegram-commands.service.ts` | `linkByPhone`/`linkByToken` ловят только `LoginTakenException`; `handleAdd` — LoginTaken до общей 409; тексты `PHONE_NOT_FOUND_MESSAGE`/`PHONE_AMBIGUOUS_MESSAGE` не просят логин. |
| `login-taken.exception.ts`, `login-username.ts` | 409 `{code:'LOGIN_TAKEN'}`; набор trim-символов = ECMAScript WhiteSpace+LineTerminator. |
| Frontend | `conflict-code.ts`, `taken-errors.ts`, `create-error.ts`, три формы (порядок PHONE → LOGIN → общая 409), `submission/model/conflict.ts` (поведение прежнее). FSD: features/model → entities/shared, entities → shared. |
| i18n | `fields.loginTaken` и `submissions.duplicate` есть и в ru, и в ky. |
| Docs | grep `awaitingLogin\|completeRegistration\|linkTelegramChatByUsername\|phone-taken\|ASK_LOGIN` по backend/frontend/docs/STRUCTURE — остались только импорты `phone-taken.exception` (существующий бэкенд-файл, корректно). MEMORY.md: новая запись + пометки «УСТАРЕЛО» на двух старых. |
| Tests | accounts.service.spec: отказ по логину / по ключу карточки / по отключённому логину на привязке, свой ключ, без хэндла, двойник из старых данных; create (Telegram-ключ чужой карточки, живой логин, перевыдача, запрет перевыдачи, свободный ключ); update (занятый ключ, ключ карточки, ключ не меняется, двойник). |

---

## Findings by Dimension

### D12. Maintainability (docs accuracy)
См. M1.

Остальные dimensions — чисто.

---

## Minor Findings
_(не блокируют APPROVE)_

- **M1** `docs/REGISTRATION.md:39-46` — абзац сначала относит к «заведению карточки» и одобрение заявки («заведение карточки (в том числе одобрение заявки и `/add`)»), а последней фразой говорит: «Отключённый логин удалённого сотрудника при заведении карточки перевыдаётся, при привязке и правке — нет». Прочитанное буквально, это утверждает, что одобрение заявки перевыдаёт отключённый логин, — код делает обратное (`submissions.service.ts:387` `{ allowDisabledLogin: false }`), и именно это — security-свойство из плана (code review iter1 C1: заявитель не наследует задачи/чаты/push ушедшего). Поправить фразу: «…при заведении карточки администратором (`POST /accounts`, `/add`) перевыдаётся; при одобрении заявки, привязке и правке — нет (заявка получает 409 `LOGIN_TAKEN`)».

---

## Hard Rules Violations

Нет. NO FALLBACKS: отказы явные, catch только по `LoginTakenException`, прочее пробрасывается. Новый UI-текст — ключами в ru и ky. TODO/FIXME/any/закомментированного кода нет. FSD-направление импортов соблюдено. Тесты на новые пути есть (mock + PostgreSQL + FE).

---

## Blast Radius Analysis

Все писатели ключа логина (`create`, `update`, `linkTelegramChat`) и все пути привязки Telegram (контакт, токен, одобрение заявки). Изменения с iter3 — только STRUCTURE.md; код не менялся. Единственное расхождение — формулировка в docs/REGISTRATION.md, на поведение не влияет, но может ввести в заблуждение того, кто будет решать, перевыдаётся ли логин при одобрении заявки.

---

## Verdict Rationale

Minor iter3 закрыт. Свежий проход по всему diff не нашёл способа привязать Telegram-чат или сесть на чужой ключ логина (вход по номеру, Mini App, `/newpassword`); i18n-паритет, FSD, тесты в порядке. Осталась одна неточность в docs/REGISTRATION.md — Minor, APPROVE не блокирует.

---

## Next Action

- **APPROVE** → flow продолжает в verify-ui / finalize (M1 — по желанию, одна фраза в доке).
