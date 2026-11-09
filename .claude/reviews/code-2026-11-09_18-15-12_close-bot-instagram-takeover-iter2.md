# Code Review — close-bot-instagram-takeover (iteration 2)

**Timestamp:** 2026-11-09 18:15:12
**Verdict:** `APPROVE`
**Iteration:** 2 of max 2
**Files reviewed:** 30 (21 modified + 2 deleted + 7 new, без .claude/)
**Lines changed:** +1189 / -292 (tracked) + 368 (new files)
**Blocking findings:** 0
**Critical findings:** 0
**Minor findings:** 3
**Hard Rules violations:** 0

Scope: только незакоммиченные изменения в worktree `control_like-remove-pin`
(ветка `feature/remove-pin-phone-login`); коммит 06e1d4e — контекст.
План: `.claude/plans/close-bot-instagram-takeover.md`.
Предыдущее ревью: `.claude/reviews/code-2026-11-09_17-58-56_close-bot-instagram-takeover-iter1.md`.

---

## Git Diff Snapshot (список файлов)

```
 M MEMORY.md, STRUCTURE.md, docs/REGISTRATION.md
 M backend/src/accounts/accounts.service.ts        (+CreateAccountOptions, assertLoginKeyFree с btrim(col, :loginTrimChars), linkTelegramChatToAccount)
 M backend/src/accounts/accounts.service.spec.ts
 M backend/src/common/login-username.ts            (+LOGIN_TRIM_CHARACTERS)
 M backend/src/submissions/submissions.service.ts  (approve → create(..., { allowDisabledLogin: false }) → linkTelegramChatToAccount(created, chatId))
 M backend/src/submissions/submissions.service.spec.ts
 M backend/src/telegram/telegram-bot.service.ts    (-awaitingLogin, /start ok:false)
 M backend/src/telegram/telegram-bot.contact.spec.ts
 M backend/src/telegram/telegram-commands.service.ts (-completeRegistration, loginTakenMessage(handle, 'phone'|'token'))
 M backend/src/telegram/telegram-commands.service.spec.ts
 M frontend: entities/account/index.ts, add-account-form.tsx, edit-account-row.tsx(+test),
             shared/api/index.ts, submissions-review.tsx(+test), locales ru.json/ky.json
 D frontend/src/entities/account/lib/phone-taken.ts (+ .test.ts)
?? backend/src/accounts/login-taken.exception.ts, login-key.sql.spec.ts
?? backend/src/common/login-username.spec.ts
?? frontend/src/entities/account/lib/taken-errors.ts (+ .test.ts)
?? frontend/src/shared/api/conflict-code.ts (+ .test.ts)
```

---

## Проверка findings iter1

| # | Finding iter1 | Статус | Evidence |
|---|---|---|---|
| C1 | Одобрение заявки перевыдаёт отключённый логин (наследование задач/чатов/push) | ✅ Закрыт | `submissions.service.ts:376-388` — `create(dto, undefined, { allowDisabledLogin: false })`; `accounts.service.ts:375-396` — опция идёт в `assertLoginKeyFree`; дефолт `ADMIN_CREATE_OPTIONS` (true) только у контроллера `POST /accounts` и `/add` (grep `\.create(` — других вызовов нет). Тесты: `accounts.service.spec.ts:995` (отказ, `transaction`/`ensureLoginUser` не вызваны), `:1012` (свободный ключ создаётся), `submissions.service.spec.ts:839` (мок проверяет, что approve передаёт `false`; `applyChosenPassword` не вызван, заявка не approved), `login-key.sql.spec.ts:163,181` на PostgreSQL. Наследование для админского пути записано в Risks плана осознанно. |
| M1 | Копия phone-taken для login-taken | ✅ | `shared/api/conflict-code.ts` `hasConflictCode` + однострочные обёртки в `entities/account/lib/taken-errors.ts`; старый `phone-taken.ts` удалён, ссылок нет (grep). |
| M2 | Мёртвый хэндл в approve → отказ ПОСЛЕ create | ✅ | Хэндл заявки уходит в `create` (проверка ключа с ним до записи); `linkTelegramChatToAccount(account, chatId)` переносит только chat id → ключ не меняется, проверки и отказа после `create` нет (`accounts.service.spec.ts:549,564`). Старые строки заявок писали хэндл через `normalizeTelegramUsername` (git history), значит ключ проверки = ключ логина. |
| M3 | Текст токен-пути советовал /link | ✅ | `LOGIN_TAKEN_RETRY` по пути; тексты зафиксированы `telegram-commands.service.spec.ts:637` (phone) и `:689` (token). |
| M4 | Хрупкая проверка `objectLiteralParameters` | ✅ | `accounts.service.spec.ts:196-198` — `expect.objectContaining({ type: 'raw' })`. |
| M5 | `btrim` vs JS `trim` | ✅ | `btrim(col, :loginTrimChars)` параметром; набор сверен спеком по 0..0xFFFF (`login-username.spec.ts`), байты константы проверены вручную (\t\n\v\f\r, пробел, U+00A0, U+1680, U+2000–200A, U+2028/2029, U+202F, U+205F, U+3000, U+FEFF); `login-key.sql.spec.ts:141` — строка с `\t… \n` ловится реальной БД. |
| M6 | Литерал в submissions-review | ✅ | `t('submissions.duplicate')`, ключ в ru и ky внутри объекта `submissions` (проверено JSON-парсингом); тест `submissions-review.test.tsx` на 409 без кода. |
| M7 | `remove()`/`findByLoginUsername` точное сравнение | ✅ задокументирован | Plan → Out of scope (строка 104), не регрессия. |

---

## Files Reviewed

| File | Read imports / callers |
|---|---|
| `backend/src/accounts/accounts.service.ts` | целиком create/update/linkTelegramChat*/assertLoginKeyFree/ensureLogin/syncLogin; `users.service.ts` (ensureLoginUser, renameLogin, verifyLoginPassword); все вызовы `create` (controller, `/add`, approve) и `linkTelegramChat` (3 внутренних); писатели `telegramChatId` (только `linkTelegramChat` и хендшейк заявки) |
| `backend/src/common/login-username.ts` | побайтово константа + spec |
| `backend/src/submissions/submissions.service.ts` | approve, linkTelegram (история записи хэндла) |
| `backend/src/telegram/*.service.ts` | /start token, message:contact, message:text, handleAdd, linkByToken, linkByPhone |
| Frontend | add-account-form, edit-account-row, submissions-review, taken-errors, conflict-code; прочие потребители мутаций (toggle-account-switch, edit-my-profile) ключ не меняют |
| `entities/submission/model/conflict.ts` | дубликат парсинга кода 409 (см. M2) |

Прогоны (read-only): backend `jest src/accounts src/submissions src/telegram src/common` — 26 suites / 355 tests green (включая `login-key.sql.spec.ts` против PostgreSQL); frontend `vitest` shared/api, entities/account, edit-account, add-account, submissions-review, shared/i18n — 14 files / 107 tests green; `tsc -p tsconfig.app.json --noEmit` — без ошибок.

---

## Security — что проверено и чисто

- **Telegram chat:** бот привязывает только своим контактом (`contact.user_id === from.id`) или живым токеном; текст после неудачи ничего не привязывает (`message:text` → только `kpdFollowup`). `/start <token>` с `ok:false` отвечает и не уходит в `pendingHandshake`.
- **Ключ логина (вход по номеру, Mini App, `/newpassword` резолвят через `loginUsernameOf`):** все три писателя ключа (`create`, `update`, `linkTelegramChat`) проверяют до любой записи; публичный путь (approve) больше не перевыдаёт отключённый логин; живой логин без карточки и ключ другой карточки (включая выключенные и ненормализованные строки) отказывают всегда.
- **Check-before-write:** `create` — до `saveOnPosition`/`ensureLogin`; `update` — сразу после применения `username`, до прочих полей и `saveOnPosition`; `linkTelegramChat` — до присвоения полей; токен в `linkTelegramChatByToken` обнуляется только в памяти, `save` при отказе не вызывается.
- **Нормализация:** хэндл → `normalizeTelegramUsername`; ключ → `loginUsernameOf` (JS trim + lower); SQL → `lower(btrim(col, LOGIN_TRIM_CHARACTERS))` — один набор символов; `Raw` параметризован, инъекции нет.
- **FE:** `LOGIN_TAKEN` проверяется после `PHONE_TAKEN` и до общей 409 во всех трёх формах; ru/ky паритет `fields.loginTaken` и `submissions.duplicate`.
- Гонка проверка→запись и наследование истории на админском пути — осознанно в Risks плана, не переподнимается.

---

## Minor Findings
_(не блокируют APPROVE)_

- **M1** `backend/src/common/login-username.ts:26` — `LOGIN_TRIM_CHARACTERS` записана сырыми невидимыми символами (NBSP, U+2000–200A, U+2028/2029, U+FEFF и др.). Корректность держит спек, но строку нельзя прочитать глазами, а редактор/форматтер, «чистящий» BOM или нестандартные пробелы, тихо её испортит (поймает только тест). Лучше `   -…﻿` escape-последовательностями.
- **M2** `frontend/src/entities/submission/model/conflict.ts:16-24` — `submissionConflictCode` повторяет тот же разбор тела 409, что новый `hasConflictCode`. Можно вынести в `shared/api` функцию `conflictCodeOf(error): unknown` и построить на ней обе. Вне скоупа фикса.
- **M3** `frontend/src/features/add-account/ui/add-account-form.tsx:68-76` — ветка `LOGIN_TAKEN` в форме добавления не покрыта компонентным тестом (тестов у формы нет вообще; хелпер покрыт `taken-errors.test.ts`, аналогичные ветки — в edit-account-row и submissions-review).

---

## Hard Rules Violations

Нет. NO FALLBACKS: `linkByPhone`/`linkByToken` ловят только `LoginTakenException`, прочее пробрасывается; хэндл не отбрасывается молча. Новый UI-текст — ключами в ru и ky. Тесты на новую логику есть (mock + реальный PostgreSQL + FE). Триада MEMORY/STRUCTURE/REGISTRATION обновлена, устаревших ссылок (`phone-taken`, `awaitingLogin`, `completeRegistration`, `linkTelegramChatByUsername`) нет. TODO/FIXME нет.

---

## Blast Radius Analysis

Затронуты все писатели ключа логина: заведение из админки, `/add`, одобрение заявки, правка username, привязка Telegram по номеру/токену. Новый отказ `LOGIN_TAKEN` у честных людей (вернувшийся сотрудник подаёт заявку с прежним Instagram-логином; хэндл удалённого сотрудника) описан в Risks с путём для админа. Регрессий в тестах нет.

---

## Verdict Rationale

Все findings iter1 закрыты и подтверждены кодом и тестами: C1 — публичное одобрение больше не перевыдаёт отключённый логин, M1–M6 исправлены, M7 вынесен в Out of scope. Свежих дефектов в фиксах не найдено; путей привязать Telegram-чат, вход по номеру, сессию Mini App или `/newpassword` к чужому логину/карточке в изменённом коде не осталось (в пределах принятых в плане рисков). Остались три Minor.

---

## Next Action

- **APPROVE** → flow продолжает в verify-ui / finalize.
