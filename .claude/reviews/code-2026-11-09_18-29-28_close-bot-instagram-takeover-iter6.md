# Code Review — close-bot-instagram-takeover (iteration 6)

**Timestamp:** 2026-11-09 18:29:28
**Verdict:** `APPROVE`
**Iteration:** 6 (контрольный проход после фикса Minor iter5)
**Files reviewed:** 32 (22 modified + 2 deleted + 8 new, без .claude/)
**Lines changed:** +1193 / -305 (tracked) + новые файлы
**Blocking findings:** 0
**Critical findings:** 0
**Minor findings:** 0
**Hard Rules violations:** 0

Scope: только незакоммиченные изменения в worktree `control_like-remove-pin`
(ветка `feature/remove-pin-phone-login`); коммит 06e1d4e — контекст.
План: `.claude/plans/close-bot-instagram-takeover.md`.
Предыдущие ревью: `code-…-iter1..iter5.md`. Гейты зелёные по словам вызывающего;
после них менялись только docs. Тесты/линт/сборку ревьюер не запускал (по правилам скилла).

---

## Git Diff Snapshot (список файлов)

```
 M MEMORY.md, STRUCTURE.md, docs/REGISTRATION.md
 M backend/src/accounts/accounts.service.ts (+spec)
 M backend/src/common/login-username.ts
 M backend/src/submissions/submissions.service.ts (+spec)
 M backend/src/telegram/telegram-bot.service.ts, telegram-commands.service.ts (+specs, telegram-bot.contact.spec.ts)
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

Фрагмент, ради которого итерация (docs/REGISTRATION.md):

```
Формы показывают «Этот логин уже занят другим сотрудником». Бот
при привязке просит сменить Telegram-username или обратиться к администратору, а
на `/add` отвечает «Логин @x уже занят другим сотрудником».
```

---

## Проверка Minor из iter5

| # | Finding iter5 | Статус | Evidence |
|---|---|---|---|
| M1 | `docs/REGISTRATION.md` приписывал боту просьбу сменить Telegram-username на любой `LOGIN_TAKEN`, включая `/add` | ✅ | Текст разделяет пути: привязка → просьба сменить username / к администратору (`loginTakenMessage`, `telegram-commands.service.ts`, зовётся из `linkByPhone` и `linkByToken`); `/add` → «Логин @x уже занят другим сотрудником» (ветка `LoginTakenException` в `/add`: `` `Логин @${telegramUsername ?? username} уже занят другим сотрудником.` ``). Совпадает с кодом. |

---

## Свежий проход — что проверено

| Область | Проверено |
|---|---|
| `accounts.service.ts` | `create`: `assertLoginKeyFree` после `assertUsernameIsFree`, до записи, ключ из того же `dto.telegramUsername`; по умолчанию `ADMIN_CREATE_OPTIONS {allowDisabledLogin:true}`. `update`: проверка только при смене ключа, `allowDisabledLogin:false`, до `save` (in-memory мутация при отказе не сохраняется). `linkTelegramChat`: `nextLogin` до мутации, `exceptAccountId`, `allowDisabledLogin:false`. `linkTelegramChatToAccount` переносит только chat id. `assertLoginKeyFree`: параметризованный `Raw` (`:loginKey`, `:loginTrimChars`), инъекции нет; ветка `username` только при `telegramUsername IS NULL` — зеркало `loginUsernameOf`. |
| `submissions.service.ts` | approve: `create(…, undefined, {allowDisabledLogin:false})` → `linkTelegramChatToAccount(created, chatId)` (ключ не меняется, отказ после `create` невозможен) → пароль по ключу карточки. |
| Telegram | `awaitingLogin`/`completeRegistration`/`linkTelegramChatByUsername` удалены полностью (grep по `backend/src/telegram`, `frontend/src`, `docs` — только поясняющие комментарии). `linkByPhone`/`linkByToken` ловят только `LoginTakenException`, прочее пробрасывают; `ok:false` не падает в ветку заявки. Пользовательских строк с просьбой прислать Instagram-логин не осталось. |
| Frontend / FSD | `conflictCode`/`hasConflictCode` в shared/api; `isPhoneTakenError`/`isLoginTakenError` в entities/account; `createAccountErrorText` в features/add-account/model; виджет и фичи импортируют вниз по слоям. Хардкод заменён на `t('submissions.duplicate')`. |
| i18n | `fields.loginTaken` и `submissions.duplicate` есть в ru и ky. Цитата в REGISTRATION.md («Этот логин уже занят другим сотрудником») — начало ru-строки, не противоречит. |
| Docs | STRUCTURE.md (`taken-errors.ts`, `create-error.ts`, `conflict-code.ts`, `login-taken.exception.ts`, `login-key.sql.spec.ts`, `linkTelegramChatToAccount`, `assertLoginKeyFree`, `linkByToken ok:false`, `/add` → «логин занят») — совпадает с кодом. MEMORY.md: верхняя запись совпадает с кодом; устаревшие записи (`/link`, «Регистрация — 2 шага», `ambiguous`) помечены. REGISTRATION.md: остальной текст (поиск незавершённой заявки по номеру и Instagram-логину) относится к заявкам, не к привязке — актуален. |
| Hard rules | TODO/FIXME/any/@ts-ignore/eslint-disable в изменённых файлах нет; исключения не глушатся (NO FALLBACKS); тесты на новые пути есть (unit + PostgreSQL + FE). |

Пункты из Risks/Out of scope плана (гонка check→write, `remove()`/`findByLoginUsername` точным сравнением, перевыдача тем же `user.id` админом, предзаведённый `POST /users` логин, bearer-токен ссылки) — приняты осознанно, не переподнимаются.

---

## Hard Rules Violations

Нет.

---

## Blast Radius Analysis

Затронуты все пути записи ключа логина (create/update/link/approve) и бот-привязка. Все отказы — явный 409 `LOGIN_TAKEN` до записи; побочных записей при отказе нет (подтверждено чтением и PostgreSQL-тестом из прошлых итераций). С iter5 менялись только docs — поведение кода не изменилось.

---

## Verdict Rationale

Minor iter5 исправлен, формулировка совпадает с кодом. Свежий проход по коду, тестам, FSD, i18n и docs не нашёл ни Blocking, ни Critical, ни Minor, ни нарушений Hard Rules.

---

## Next Action

**APPROVE** → flow продолжает в verify-ui / finalize.
