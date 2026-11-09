# Code Review — close-bot-instagram-takeover (iteration 1)

**Timestamp:** 2026-11-09 17:58:56
**Verdict:** `NEEDS_FIX`
**Iteration:** 1 of max 2
**Files reviewed:** 23 (19 modified + 4 new, без .claude/)
**Lines changed:** +1021 / -229 (tracked) + 243 (new files)
**Blocking findings:** 0
**Critical findings:** 1
**Minor findings:** 7
**Hard Rules violations:** 0

Scope: только незакоммиченные изменения в worktree `control_like-remove-pin`
(ветка `feature/remove-pin-phone-login`); коммит 06e1d4e — контекст.
План: `.claude/plans/close-bot-instagram-takeover.md`.

---

## Git Diff Snapshot (список файлов)

```
 M MEMORY.md, STRUCTURE.md, docs/REGISTRATION.md
 M backend/src/accounts/accounts.service.ts            (+assertLoginKeyFree, linkTelegramChatToAccount, -linkTelegramChatByUsername)
 M backend/src/accounts/accounts.service.spec.ts
 M backend/src/submissions/submissions.service.ts      (approve → linkTelegramChatToAccount(created, …))
 M backend/src/submissions/submissions.service.spec.ts
 M backend/src/telegram/telegram-bot.service.ts        (-awaitingLogin, /start ok:false)
 M backend/src/telegram/telegram-bot.contact.spec.ts
 M backend/src/telegram/telegram-commands.service.ts   (-completeRegistration, LoginTaken → текст)
 M backend/src/telegram/telegram-commands.service.spec.ts
 M frontend: entities/account/index.ts, add-account-form.tsx, edit-account-row.tsx(+test),
             submissions-review.tsx(+test), locales ru.json/ky.json
?? backend/src/accounts/login-taken.exception.ts
?? backend/src/accounts/login-key.sql.spec.ts
?? frontend/src/entities/account/lib/login-taken.ts (+ .test.ts)
```

Ключевой код (`accounts.service.ts:1035-1051`):
```ts
const login = await this.users.findByUsername(key);
if (login && (!opts.allowDisabledLogin || login.disabledAt === null)) throw new LoginTakenException(key);
const sameKey = () => Raw((column) => `lower(btrim(${column})) = :loginKey`, { loginKey: key });
const holders = await this.accountsRepository.find({ select: { id: true },
  where: [{ telegramUsername: sameKey() }, { username: sameKey(), telegramUsername: IsNull() }] });
if (holders.some((h) => h.id !== opts.exceptAccountId)) throw new LoginTakenException(key);
```

---

## Files Reviewed

| File | Read imports / callers |
|---|---|
| `backend/src/accounts/accounts.service.ts` | целиком create/update/link*/remove/findByLoginUsername; `users.service.ts` (ensureLoginUser, renameLogin, verifyLoginPassword, changePasswordFromTelegram, applyChosenPassword); `miniapp-session.service.ts`; `common/login-username.ts`; `chat-directory.service.ts` (ACCOUNT_OF_USER) |
| `backend/src/submissions/submissions.service.ts` | linkTelegram (handshake), create, approve |
| `backend/src/telegram/telegram-bot.service.ts` | /start, message:contact, message:text, /link |
| `backend/src/telegram/telegram-commands.service.ts` | handleAdd, linkByToken, linkByPhone |
| `backend/src/accounts/login-taken.exception.ts` | по образцу phone-taken |
| Frontend 4 компонента + lib + i18n | все потребители useCreateAccount/useUpdateAccount/useApproveSubmission (toggle-account-switch и edit-my-profile ключ не меняют) |
| Specs (backend 5, frontend 3) | прочитаны добавленные кейсы |

Проверочные прогоны (read-only): `jest src/accounts src/submissions src/telegram` — 18 suites / 291 tests green (включая `login-key.sql.spec.ts` против PostgreSQL); `vitest` entities/account, edit-account, add-account, submissions-review — 8 files / 73 tests green. `grep awaitingLogin|completeRegistration|linkTelegramChatByUsername` по backend/src, frontend/src, docs, STRUCTURE.md — пусто.

---

## Что проверено и чисто (security)

- Бот: текст после неудачной привязки ничего не привязывает (обработчик `message:text` идёт только в `kpdFollowup`); тест через реальный `registerCommands`.
- Контакт принимается только свой (`contact.user_id !== from.id`), хендшейк заявки — отдельная ветка.
- `linkTelegramChat`: проверка до любой мутации; токен не гасится при отказе (поля обнуляются только в памяти, save не вызывается) — покрыто тестом; `/start <token>` с `ok:false` не падает в `pendingHandshake` — покрыто тестом.
- Нормализация: хэндл → `normalizeTelegramUsername` (trim, `@`, lower), ключ → `loginUsernameOf` (trim, lower), SQL → `lower(btrim(col))` — согласовано с `ACCOUNT_OF_USER`; строка с `@` в БД имеет ключ `@x`, и сравнение с `x` её корректно не ловит (её реальный ключ другой).
- `Raw` параметризован (`:loginKey`), инъекции нет; одинаковое имя параметра в двух ветках OR с одинаковым значением — корректно. SQL-спек на настоящей БД подтверждает `IS NULL`-ветку и ненормализованные строки.
- `update()`: проверка только при смене ключа, до `saveOnPosition`; склейки из старых данных не мешают правке прочих полей — покрыто.
- `create()`: проверка до транзакции и `ensureLoginUser`; путь одобрения заявки ловится тем же `create` — `applyChosenPassword` не вызывается, заявка не помечается approved — покрыто.
- Фронт: `LOGIN_TAKEN` проверяется после `PHONE_TAKEN` и до общей 409 во всех трёх формах; ru/ky ключ `fields.loginTaken` добавлен в оба файла; тесты различают `LOGIN_TAKEN` и 409 без кода.
- Mini App / `/newpassword` / вход по номеру резолвят логин через `loginUsernameOf(account)` — после фикса карточка не может получить ключ живого логина или чужой карточки ни одним из трёх писателей ключа (`create`, `update`, `linkTelegramChat`); других писателей `username`/`telegramUsername`/`telegramChatId` в backend/src нет (grep).
- Гонка «проверка → запись» осознанно принята в Risks плана; практической эксплуатации нет (Telegram-хэндл уникален, свежий ключ никому не принадлежит).

---

## Critical Findings

### C1. Заявка с сайта всё ещё может забрать логин удалённого сотрудника вместе с его историей (`allowDisabledLogin: true` в `create`)
- **Dimension:** 10 (Security) / 6 (Blast radius)
- **Severity:** Critical
- **Where:** `backend/src/accounts/accounts.service.ts:366-374` (create), `backend/src/submissions/submissions.service.ts:370-378` (approve → create), `backend/src/users/users.service.ts:333-345` (ensureLoginUser реанимирует ту же строку `user`)
- **Problem:** при заведении карточки отключённый логин считается свободным, и `ensureLoginUser` возвращает к жизни **ту же строку `user` (тот же `user.id`)**: сбрасывает пароль и роль, снимает `disabledAt`. Всё, что завязано на `user.id`, переходит к новому человеку: задачи и комментарии к задачам (`tasks/*.entity.ts`), предложения, договоры/продления, рассылки, уведомления, `chat_message`/`chat_read`, а также **push-подписки удалённого человека** (`notifications/push-subscription.entity.ts:19`; `web-push.service.ts:98` фильтрует только по `disabledAt IS NULL`) — уведомления нового владельца уходят на устройства прежнего. Путь без доступа к системе: публичная заявка (`POST /submissions`, Instagram-логин не подтверждается владением в `create`) с Instagram-логином ушедшего сотрудника (публичен), модератор видит обычную заявку и одобряет → заявитель получает идентичность удалённого (`applyChosenPassword` ложится на неё же). Это ровно класс «привязать себя к логину, которым не владеешь», который закрывает план, только на отключённых логинах. Дыра существовала и до правки (не регрессия), но диф её явно кодифицирует (`allowDisabledLogin: true` + тест `should_reissue_the_disabled_login_of_a_removed_employee`), а Risks плана описывает только «вернувшегося сотрудника», не наследование данных/push.
- **Evidence:**
  ```ts
  // accounts.service.ts:368
  await this.assertLoginKeyFree(loginUsernameOf({ username, telegramUsername: dto.telegramUsername ?? null }),
    { allowDisabledLogin: true });
  // users.service.ts:334
  if (existing) { await this.users.update({ id: existing.id }, { passwordHash: …, role: …, disabledAt: null }); return; }
  ```
- **Suggested fix (на выбор, нужно решение пользователя):**
  1. Минимально: путь одобрения заявки (и, по желанию, `/add`) зовёт `create` с запретом перевыдачи — например, параметр `create(dto, actor, { allowDisabledLoginReissue: false })` из `SubmissionsService.approve`; перевыдача остаётся только у админской формы `POST /accounts`, где админ видит, кого заводит. Тест: approve с Instagram-логином, равным отключённому логину без карточки → `LoginTakenException`, `ensureLoginUser`/`applyChosenPassword` не вызваны.
  2. Правильно по сути: перевыдача создаёт **новую** строку `user`, а отключённую переименовывает в надгробие (`<key>#deleted-<id>`), чтобы история и push-подписки остались за прежним человеком (отдельная правка с миграцией данных — тогда явно вынести в Out of scope/Risks плана).
  3. Если пользователь сознательно принимает — дописать в Risks плана наследование задач/чатов/push и снять finding.

---

## Hard Rules Violations

Нет. NO FALLBACKS соблюдён (исключения не глушатся: `linkByPhone`/`linkByToken` ловят только `LoginTakenException`, прочие пробрасываются — покрыто тестами); новый UI-текст — ключом в ru и ky; тесты на новую логику есть; триада MEMORY/STRUCTURE обновлена.

---

## Minor Findings

- **M1** `frontend/src/entities/account/lib/login-taken.ts` — побайтовая копия `phone-taken.ts` с другой константой. Третий код 409 породит третью копию; лучше общий `hasConflictCode(error, code)` в `shared/api` и две однострочные обёртки.
- **M2** `backend/src/submissions/submissions.service.ts:376,196` — в `create` и `linkTelegramChatToAccount` по-прежнему передаётся `submission.telegramUsername ?? undefined`, хотя `linkTelegram` всегда пишет `null`. Мёртвая ветка; если её когда-нибудь оживят, `LoginTakenException` из привязки прилетит ПОСЛЕ `create` — карточка заведена, заявка не одобрена, повтор упрётся в «username занят». Либо убрать параметр, либо проверять ключ с хэндлом до `create`.
- **M3** `telegram-commands.service.ts:87-98` `loginTakenMessage` — на пути токена (`/start <token>`) советует «отправьте /link снова», а /link ведёт в привязку по номеру, не по ссылке; точнее «смените username и снова откройте ссылку на сайте или отправьте /link».
- **M4** `accounts.service.spec.ts` `loginKeyQuery` — проверяет внутреннее поле TypeORM `objectLiteralParameters` у `FindOperator`; хрупко при апгрейде TypeORM. Реальное поведение покрывает `login-key.sql.spec.ts` — можно ослабить до `type: 'raw'`.
- **M5** `accounts.service.ts:1043` — `btrim()` в PG срезает только пробелы, JS `trim()` в `loginUsernameOf` — любой whitespace (таб, NBSP, перевод строки). Строка с табом в БД ускользнёт от пункта (б). На практике DTO валидируют regex — риск пренебрежимый, но формулы формально расходятся (как и в `ACCOUNT_OF_USER`).
- **M6** `frontend/src/widgets/submissions-review/ui/submissions-review.tsx:122` — в затронутом выражении остался литерал «Пользователь с таким username уже добавлен.» вместо ключа i18n (нарушение правила CLAUDE.md, но не внесено этим дифом). Удобно поправить заодно.
- **M7** `accounts.service.ts:441-461,980` (не в дифе, контекст) — `findByLoginUsername` сравнивает точным `telegramUsername = handle`, а новая проверка — `lower(btrim)`. В `remove()` `stillInUse` на ненормализованной строке-двойнике или на двух Telegram-двойниках (fail-closed → `null`) отключит логин, которым ещё пользуется живая карточка. Не регрессия; кандидат на отдельную правку с той же формулой.

---

## Blast Radius Analysis

Затронуты все писатели ключа логина (заведение карточки из админки, `/add`, одобрение заявки, правка username, привязка Telegram по номеру/токену). Ошибка в `assertLoginKeyFree` запирала бы заведение/привязку для всех — тесты (mock + реальный PostgreSQL) это исключают. Новый отказ `LOGIN_TAKEN` может впервые всплыть у честных людей: вернувшийся сотрудник с прежним хэндлом, логин, заранее заведённый через `POST /users` — описано в Risks плана. C1 касается только отключённых логинов удалённых сотрудников, но там утечка затрагивает задачи, чаты и push-уведомления.

---

## Verdict Rationale

Основные цели закрыты и подтверждены тестами: бот больше не привязывает по Instagram-логину, ни один из трёх писателей ключа не может посадить карточку на живой логин или ключ другой карточки, отказ происходит до записи, токен не сгорает, фронт различает `LOGIN_TAKEN`. Остаётся один путь захвата чужой идентичности — перевыдача отключённого логина удалённого сотрудника через одобрение публичной заявки (C1). Дыра не новая, но она в том же классе угроз и диф её закрепляет, поэтому NEEDS_FIX (или осознанное принятие с записью в Risks).

---

## Next Action

- **NEEDS_FIX** → ship-it iteration 2: закрыть C1 (вариант 1 — минимальный — или явное решение пользователя принять риск с записью в Risks плана); по желанию M1–M3, M6.
