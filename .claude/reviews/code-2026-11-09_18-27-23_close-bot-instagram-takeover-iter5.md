# Code Review — close-bot-instagram-takeover (iteration 5)

**Timestamp:** 2026-11-09 18:27:23
**Verdict:** `APPROVE`
**Iteration:** 5 (контрольный проход после фикса Minor iter4)
**Files reviewed:** 32 (22 modified + 2 deleted + 8 new, без .claude/)
**Lines changed:** +1192 / -305 (tracked) + 449 (new files)
**Blocking findings:** 0
**Critical findings:** 0
**Minor findings:** 1
**Hard Rules violations:** 0

Scope: только незакоммиченные изменения в worktree `control_like-remove-pin`
(ветка `feature/remove-pin-phone-login`); коммит 06e1d4e — контекст.
План: `.claude/plans/close-bot-instagram-takeover.md`.
Предыдущие ревью: `code-…-iter1..iter4.md`. Гейты (backend lint/build/1510 тестов,
frontend lint/1173 тестов/build) зелёные по словам вызывающего; после них менялись только docs.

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

---

## Проверка Minor из iter4

| # | Finding iter4 | Статус | Evidence |
|---|---|---|---|
| M1 | `docs/REGISTRATION.md` подразумевал, что одобрение заявки перевыдаёт отключённый логин | ✅ | Теперь: «Отключённый логин удалённого сотрудника перевыдаёт только администратор, заводя карточку сам (`POST /accounts` или `/add` …). Одобрение заявки, привязка и правка его не перевыдают и отказывают `LOGIN_TAKEN`». Совпадает с кодом: `create` по умолчанию `ADMIN_CREATE_OPTIONS {allowDisabledLogin:true}`; `submissions.service.ts` approve → `{allowDisabledLogin:false}`; `linkTelegramChat` и `update` → `allowDisabledLogin:false`. |

---

## Свежий проход — что проверено

| Область | Проверено |
|---|---|
| `accounts.service.ts` | `create`: `assertLoginKeyFree` после `assertUsernameIsFree`, до записи; тот же `dto.telegramUsername` идёт и в ключ, и в `accountsRepository.create` — ключ проверки = ключ записи. `update`: проверка после in-memory смены `username`, только при смене ключа, до `save`. `linkTelegramChat`: `nextLogin` до мутации, `exceptAccountId`, `allowDisabledLogin:false`. `linkTelegramChatByToken`: токен обнуляется в памяти, но при `LoginTakenException` save не вызывается → токен остаётся годным до TTL (совпадает с текстом бота «снова откройте ссылку»). `assertLoginKeyFree`: параметризованный `Raw` (`:loginKey`, `:loginTrimChars`), инъекции нет. |
| `submissions.service.ts` | approve: `create(…, undefined, {allowDisabledLogin:false})` → `linkTelegramChatToAccount(created, chatId)` (без хэндла → ключ не меняется, отказ после `create` невозможен) → пароль по ключу карточки. |
| `telegram-bot.service.ts` | `awaitingLogin` удалён целиком; `/start <token>`: `linkByToken` → `ok:false` отвечает и делает `return`, в ветку заявки не падает. `message:text` — только `kpdFollowup`. |
| `telegram-commands.service.ts` | `linkByPhone`/`linkByToken` ловят только `LoginTakenException`, прочее пробрасывают. `/add`: `LoginTakenException` до общей `ConflictException`, `telegramUsername` уже нормализован. |
| Остатки | `grep linkTelegramChatByUsername|completeRegistration|awaitingLogin|ASK_LOGIN|phone-taken` по `backend/src` и `frontend/src` — только `phone-taken.exception` (живой класс). |
| Frontend | `conflictCode`/`hasConflictCode` в shared/api; `taken-errors` в entities/account; `create-error` в features/add-account/model — направление импортов FSD соблюдено (features → entities → shared). Хардкод «Пользователь с таким username уже добавлен.» заменён на `t('submissions.duplicate')`. |
| i18n | `fields.loginTaken`, `submissions.duplicate` есть и в ru, и в ky (проверено через node). |
| Docs | STRUCTURE.md: записи `taken-errors.ts`, `create-error.ts`, `conflict-code.ts`, `login-taken.exception.ts`, `login-key.sql.spec.ts`, `linkTelegramChatToAccount`, `assertLoginKeyFree`, `linkByToken ok:false` — совпадают с кодом. MEMORY.md: верхняя запись точна; две старые записи (`/link`, «Регистрация — 2 шага») помечены «УСТАРЕЛО». Остальные исторические упоминания `linkTelegramChatByUsername` в журнале MEMORY — история, не ошибка. |
| Hard rules | TODO/FIXME/any/@ts-ignore/eslint-disable в изменённых файлах нет; исключения не глушатся; тесты на новые пути есть (unit + PostgreSQL + FE). |

---

## Minor Findings
_(не блокируют APPROVE)_

- **M1** `docs/REGISTRATION.md:39-45` — абзац перечисляет пути «привязка, заведение карточки (в том числе одобрение заявки и `/add`) и правка» и говорит: «Формы показывают … бот — просьбу сменить Telegram-username или обратиться к администратору». Для `/add` бот отвечает иначе — администратору «Логин @x уже занят другим сотрудником.» (`telegram-commands.service.ts`, ветка `LoginTakenException` в `/add`); просьба сменить username — только в привязке (`loginTakenMessage`). Можно уточнить: «бот при привязке — просьбу сменить Telegram-username…, на `/add` — «Логин @x уже занят»». Мелочь: поведение кода корректно, неточна только формулировка.

---

## Hard Rules Violations

Нет.

---

## Blast Radius Analysis

Изменения затрагивают все пути записи ключа логина (create/update/link/approve) и бот-привязку. Все отказы — явный 409 `LOGIN_TAKEN` до записи; побочных записей при отказе нет (подтверждено чтением и PostgreSQL-тестом). Принятые риски (гонка check→write, `remove()`/`findByLoginUsername` точным сравнением, перевыдача тем же `user.id` для админа) записаны в плане и не переподнимаются.

---

## Verdict Rationale

Minor iter4 исправлен корректно, формулировка совпадает с кодом. Свежий проход по коду, тестам, FSD, i18n и docs не нашёл ни Blocking, ни Critical, ни нарушений Hard Rules; единственная находка — неточность формулировки в docs, не влияющая на поведение.

---

## Next Action

**APPROVE** → flow продолжает в verify-ui / finalize. M1 — по желанию.
