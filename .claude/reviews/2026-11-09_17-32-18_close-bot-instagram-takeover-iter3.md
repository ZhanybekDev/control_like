# Plan Review — close-bot-instagram-takeover (iter3)

**Timestamp:** 2026-11-09 17:32:18
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** MEDIUM
**Plan source:** .claude/plans/close-bot-instagram-takeover.md
**Files touched (по плану):** ~20 (backend ~12, frontend +8 после iter3, docs 3)
**Probed assumptions:** 24
**Failed assumptions:** 0 (одна неполнота: «фронт не меняется» — опровергнуто, исправлено)
**Applied fixes:** 5

---

## Assumption Register

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | `loginUsernameOf` = `(tg ?? username).trim().toLowerCase()` | common/login-username.ts:10-15 | ✅ — previousLogin нормализован, регистр/пробелы старых строк ложную проверку не вызывают |
| 2 | `create` 353-399, `assertUsernameIsFree` :971 сравнивает только username | accounts.service.ts | ✅ |
| 3 | `update` 739-812: assertUsernameIsFree → saveOnPosition → syncLogin | accounts.service.ts | ✅ |
| 4 | `linkTelegramChat` :723 — save до syncLogin | accounts.service.ts:723-737 | ✅ |
| 5 | `linkTelegramChatByToken` гасит токен в памяти, save внутри linkTelegramChat | :701-721 | ✅ — отказ до save не сжигает токен |
| 6 | `renameLogin` 377-381 / 388-391; `ensureLoginUser` 332-333 идемпотентен, отключённый перевыдаёт | users.service.ts | ✅ |
| 7 | `renameLogin` бросает и на отключённый `taken` (findOne без фильтра disabledAt) | users.service.ts:388 | ✅ |
| 8 | `changePasswordFromTelegram` :510, Mini App :66-80 через loginUsernameOf | users.service.ts, miniapp-session.service.ts | ✅ |
| 9 | `ACCOUNT_OF_USER` lower(btrim(COALESCE)) | chat-directory.service.ts:12 | ✅ |
| 10 | `handleAdd` :93, create :125, PhoneTaken :132, Conflict :135 | telegram-commands.service.ts | ✅ |
| 11 | `linkByToken` возвращает `{ok,message}|null`, `linkByPhone` `{linked,message}` | :247-296 | ✅ |
| 12 | бот: awaitingLogin :52, `if (linked)` :390, лог :391, contact check :429, message:text :564 | telegram-bot.service.ts | ✅ |
| 13 | submissions.approve: create :370, linkTelegramChatByUsername :383, applyChosenPassword :397-401 | submissions.service.ts | ✅ |
| 14 | submission.telegramUsername всегда null | submissions.service.ts:195,217,285 | ✅ |
| 15 | CreateAccountDto.telegramUsername есть, нормализуется; UpdateAccountDto — нет | dto | ✅ |
| 16 | Логины создаются только под ключ карточки | ensureLoginUser вызывают accounts (create/sync), verifyLoginPassword (ключ из findLoginUsernameByPhone); + `POST /users` (accounts.manage) | ⚠️ `POST /users` заводит логин без карточки — в UI не используется (useCreateUser нигде не вызывается); добавлено в Risks |
| 17 | Сироты-логины старого кода отключены миграцией (кроме `admin`) | 1784700000000-AddUserDisabledAt.ts | ✅ |
| 18 | `disableLogin` зовёт только `remove()`; выключение карточки (isActive=false) логин не отключает | grep | ✅ |
| 19 | Фронт: 409 без PHONE_TAKEN → «дубликат» | add-account-form.tsx:61-66, edit-account-row.tsx:41-50, submissions-review.tsx:115-120 | ✅ но текст для LOGIN_TAKEN лживый (C1) |
| 20 | i18n: `fields.phoneTaken` в ru/ky, `accounts.add/edit.duplicate` | locales/ru.json:197,220,241; ky.json | ✅ |
| 21 | Фронт-тесты на 409 есть | edit-account-row.test.tsx:254-277, submissions-review.test.tsx, phone-taken.test.ts | ✅ |
| 22 | Веб-форма добавления не шлёт telegramUsername | add-account-form.tsx (только ConnectTelegramButton) | ✅ |
| 23 | STRUCTURE.md:406, REGISTRATION.md:31-34, MEMORY.md:2393/2957 | sed | ✅ |
| 24 | Ветка worktree | git branch → feature/remove-pin-phone-login | ✅ |

---

## Ответы на вопросы вызывающего

- **Перенаём сотрудника с отключённым логином.** `create` (allowDisabledLogin: true) — работает как раньше (ensureLoginUser перевыдаёт). `/link` с хэндлом, чей логин отключён, — отказ; но и сейчас `renameLogin` бросает 409 на отключённый `taken`, только после записи. Регрессии нет; не хватало описания пути админа — добавлено в Risks (C3).
- **Карточка, чей собственный логин уже под своим ключом.** Проверка только при `nextLogin !== previousLogin`; свой логин лежит под previousLogin; сравнение нормализованное. Ложных отказов нет.
- **Предзаведённый админом логин.** Единственный путь — `POST /users` без UI. Теперь новая карточка его не подхватывает (LOGIN_TAKEN). Неотличимо от посевного `admin` → осознанно, задокументировано (C4).
- **Существующие дубли ключей на проде.** `update` проверяет только при смене ключа, `linkTelegramChat` — тоже; миграции сервис не зовут. Не-ключевые правки «склеенных» карточек не падают. Тестом это не было закреплено — добавлено (C2).
- **Фронт.** Нужен (C1).

---

## Findings by Dimension

### D2 / D11. Cross-Component Pipeline + Output Verification

#### C1. Фронт показывает ложный текст на LOGIN_TAKEN
- **Where:** Phase 2, пункт «Фронт не меняется».
- **Problem:** план сам вводит ветку LoginTakenException в `/add`, «иначе ответ "@x уже в списке" врёт», но веб-формы отдают ровно ту же ложь: add → «Этот пользователь уже есть в списке.», approve → «Пользователь с таким username уже добавлен.» (литерал), edit → «username уже существует». Ключ обычно занят чужим Telegram-хэндлом/`admin` — карточки с таким Instagram-логином нет, админ не понимает, что делать. Ссылка плана на правку (`update`) в «фронт не меняется» вообще не упоминала `edit-account-row.tsx`. `PhoneTakenException` для этого и несёт `code` — «интерфейс показывает по ней свой текст на языке пользователя».
- **Fix applied:** `entities/account/lib/login-taken.ts` + тест, `fields.loginTaken` в ru/ky, три call site, кейсы в edit-account-row.test.tsx / submissions-review.test.tsx, acceptance, фронт-гейты.

#### C2. Нет теста на существующие дубли ключа
- **Where:** Phase 2 Specs.
- **Problem:** главный риск регрессии для прода (карточки, уже делящие ключ) — правка не-ключевых полей и повторная привязка тем же хэндлом. Логика верна, но тестом не закреплена.
- **Fix applied:** два кейса в accounts.service.spec.ts.

### D6. Failure Mode Analysis

#### C3. Перенаём с прежним Telegram-хэндлом — путь админа не описан
- **Problem:** бот советует «обратитесь к администратору», но веб-форма не имеет поля Telegram, `UpdateAccountDto` его не правит; при удалённой старой карточке `/link` упирается в отключённый логин. Рабочий путь существует только через `/add … @X` / `POST /accounts` на новую карточку после удаления старой.
- **Fix applied:** Risks.

#### C4. Предзаведённый через POST /users логин больше не подхватывается
- **Fix applied:** Risks (осознанно).

### Прочее
- **[M1]** Gates: фронт добавлен; оценка 2.5 → 3 ч.

### Проверено, не дыра
- Нормализация ключа: loginUsernameOf lower+trim, (b)-запрос lower(btrim) — ложных срабатываний на старых строках нет.
- Токен не сгорает при отказе (обнуление только в памяти).
- `/start <token>` с `ok:false` не уходит в pendingHandshake (`if (linked)`).
- approve: telegramUsername всегда null → linkTelegramChatToAccount не меняет ключ; коллизию ловит create до записи.
- Вне рамок, не дыра этой правки: у карточки B, делящей ключ X с A (A.tg=X, B.username=X), привязка B с новым хэндлом Y вызовет `renameLogin(X,Y)` и унесёт логин A — следствие уже существующих дублей; находится первым SQL из Out of scope.

---

## Hard Rules Violations

### H1 (входит в C1). Новый UI-текст — ключом в ru и ky
- **Rule:** CLAUDE.md:224 — «новый текст добавляется ключом в оба файла, а не литералом в компоненте».
- **Fix applied:** `fields.loginTaken` в ru.json/ky.json.

---

## Applied Fixes (summary)

- **[C1/H1]** Фронт: isLoginTakenError + fields.loginTaken (ru/ky) в add/edit/approve + тесты + acceptance.
- **[C2]** Тесты на существующие дубли ключа (update не-ключевых полей, повторная привязка тем же хэндлом).
- **[C3]** Risks: перенаём с прежним хэндлом и путь админа.
- **[C4]** Risks: POST /users-предзаведённый логин.
- **[M1]** Gates для frontend; оценка 3 ч.

---

## Unresolved

Нет.

---

## Verdict Rationale

Семантика assertLoginKeyFree легитимные потоки не ломает: проверка срабатывает только при смене ключа, сравнение нормализованное, перевыдача отключённого логина в create сохранена, регрессий относительно текущего поведения в link/update нет (там 409 бросался и раньше, но после записи). Пробел — фронт: план исправляет ложный текст в боте и оставляет тот же ложный текст в трёх веб-формах, вопреки собственному обоснованию и правилу i18n. Исправление однозначное (образец PHONE_TAKEN) — применено.

---

## Next Action

`/ship-it` по обновлённому плану.

---

## Original Plan (snapshot)

````markdown
# Plan: закрыть захват учётки через Instagram-логин в боте

**Goal:** привязать Telegram к карточке сотрудника можно только доказуемым путём — своим номером (контакт Telegram, `contact.user_id === from.id`) или одноразовым токеном; ввод Instagram-логина в боте больше ничего не привязывает. Никакая запись карточки — привязка Telegram, создание (в т.ч. одобрение заявки с сайта и `/add`), правка Instagram-логина админом — не может сделать ключом логина карточки уже занятый логин (Phase 2).

**Context:** `message:contact` → `linkBySharedPhone`: если номер не найден или записан у нескольких, бот кладёт чат в `awaitingLogin` и следующим текстом вызывает `TelegramCommandsService.completeRegistration` → `AccountsService.linkTelegramChatByUsername(login)` без проверки владения. Злоумышленник делится своим (незаведённым) номером, пишет чужой Instagram-логин — его `telegramChatId` записывается в чужую карточку. Mini App авторизует по `telegramChatId` (чужой профиль), `/newpassword` доверяет каналу и меняет чужой пароль. Логины Instagram публичны. Ветка `feature/remove-pin-phone-login` (worktree `control_like-remove-pin`), т.к. здесь актуальная логика привязки по телефону.

**Важно (review-plan):** обе дыры (Instagram-фолбэк и захват ключа логина из Phase 2) есть и в `main`, то есть на проде прямо сейчас (`main:backend/src/accounts/accounts.service.ts:601` `linkTelegramChatByUsername`, `main:backend/src/telegram/telegram-bot.service.ts:473/595` `awaitingLogin`, `main:…/accounts.service.ts:698` тот же `linkTelegramChat`). Пока эта ветка не влита, прод уязвим — см. Risks.

**Research:** skipped (bugfix в существующем модуле).

**Total estimate:** 2.5 часа (Phase 2 расширена на `create`/`update`, review-plan iter2).

---

## Phase 1: Удаление привязки по Instagram-логину

**What changes:**
- `backend/src/telegram/telegram-bot.service.ts` — убрать `awaitingLogin` и ветку в `message:text`; `linkBySharedPhone` при неудаче просто отвечает объяснением (без ожидания логина), лог без «awaiting login»; обновить комментарии (`message:contact`, `message:text` — включая комментарий над `message:photo` про «шаг 2 регистрации (Instagram-логин)», `linkBySharedPhone`).
- `backend/src/telegram/telegram-commands.service.ts` — удалить `completeRegistration`; тексты `PHONE_NOT_FOUND_*` / `PHONE_AMBIGUOUS_*` переписать: не просить логин, а объяснить, что делать (номер не найден → попросить администратора записать этот номер в карточку и снова отправить /link; несколько карточек → администратор исправляет карточки, потом /link). Переименовать константы (без `ASK_LOGIN`). Обновить JSDoc `linkByPhone` (убрать «запасной путь… ждёт Instagram-логин»).
- `backend/src/accounts/accounts.service.ts` — удалить `linkTelegramChatByUsername`; для одобрения заявки добавить публичный `linkTelegramChatToAccount(account, chatId, telegramUsername?)` (тонкая обёртка над приватным `linkTelegramChat`, с той же проверкой из Phase 2), чтобы не искать заново по Instagram-логину.
- `backend/src/submissions/submissions.service.ts` (`approve`) — привязывать chat к только что созданному `account` через `linkTelegramChatToAccount`; результат использовать как итоговый аккаунт (ключ логина мог смениться из-за `telegramUsername`, `loginUsernameOf(account)` ниже должен брать актуальный). Примечание: `SubmissionsService.linkTelegram` всегда ставит `submission.telegramUsername = null`, поэтому на этом пути ключ логина не меняется и проверка Phase 2 не срабатывает — частичного состояния «аккаунт создан, привязка упала» не возникает. Коллизию ключа на этом пути ловит `create()` (Phase 2, `assertLoginKeyFree`) — до записи карточки, логина и пароля.
- Specs: `telegram-bot.contact.spec.ts` (неудача больше не ставит ожидание логина — проверку через приватный `awaitingLogin` убрать вместе с полем; текст после неудачной привязки не привязывает ничего: через приём `recordingBot` из `telegram-bot.miniapp.spec.ts` вызвать `registerCommands(bot)`, достать обработчик `'message:text'` из `bot.on.mock.calls`, прогнать `linkBySharedPhone` с `linked: false`, затем этот обработчик с текстом `victim.login` — ожидать, что ни один метод привязки `AccountsService`/`TelegramCommandsService` не вызван, а текст ушёл только в `kpdFollowup.handleText`; шапку-комментарий спека про «ждёт Instagram-логин» переписать), `telegram-commands.service.spec.ts` (удалить `completeRegistration` блок; тексты неудачи не содержат просьбы прислать логин), `accounts.service.spec.ts` (заменить блок `linkTelegramChatByUsername` на `linkTelegramChatToAccount`), `submissions.service.spec.ts` (approve вызывает `linkTelegramChatToAccount` с созданным аккаунтом; мок `linkTelegramChatByUsername` в `:62` убрать).
- Docs: `STRUCTURE.md:406` (строка telegram-commands: убрать `completeRegistration` и «ждёт Instagram-логин»), `docs/REGISTRATION.md:31-34` (абзац «…предлагает привязаться по Instagram-логину» → «отвечает, что привязка по номеру невозможна, и отсылает к администратору»), `MEMORY.md` (новая запись о закрытии обеих дыр; старые записи `MEMORY.md:2393` «для internal-tool ок» и `:2957` «/link → номер → Instagram-логин» явно пометить как устаревшие ссылкой на новую запись).

**Acceptance criteria:**
- [ ] В коде нет `awaitingLogin`, `completeRegistration`, `linkTelegramChatByUsername` (grep по `backend/src`).
- [ ] После неудачной привязки по номеру любой текст боту ничего не привязывает (тест через зарегистрированный `message:text`).
- [ ] Одобрение заявки по-прежнему переносит chat id на созданный аккаунт; пароль заявки применяется к актуальному ключу логина.
- [ ] Тесты, lint, build backend зелёные.

**Implementation outline:**
1. Правки сервисов и бота.
2. Правки спеков, новый тест «текст после неудачи не привязывает».
3. grep по коду/докам на «Instagram-логин»/«логин в Instagram» в контексте бота, обновить формулировки.

**Test strategy:**
- Unit (jest): описано выше.
- Manual: не выполняется локально с боевым ботом (только @notify_test11_bot, если понадобится).

---

## Phase 2: Привязка не может присвоить чужой ключ логина (найдено review-plan)

**Дыра (проверено по коду):** ключ логина — `loginUsernameOf(account) = telegramUsername ?? username` (`common/login-username.ts:14`). `linkTelegramChat` (`accounts.service.ts:723`) пишет в карточку `telegramUsername = from.username` и **сначала сохраняет карточку** (`saveWithoutCabinet`), а **потом** `syncLogin` → `users.renameLogin`, который бросает `ConflictException`, если логин с новым именем уже есть (`users.service.ts:388-391`). Исключение прилетает уже после записи — карточка остаётся с чужим ключом. Сценарий: сотрудник A (своя карточка, свой номер) ставит в Telegram username, равный ключу логина жертвы V (Instagram-логин V, если у V нет Telegram-хэндла и логин подходит под `[a-z0-9_]{5,32}`, или освобождённый прежний хэндл V), шлёт `/link` + свой контакт. Дальше:
- `/newpassword` → `changePasswordFromTelegram` (`users.service.ts:510`) находит карточку A по chat id и меняет пароль **логина V** (`loginUsernameOf(A) === key_V`);
- вход по номеру A → `findLoginUsernameByPhone` → `key_V` → сессия под логином V со всеми его правами (в т.ч. админ/владелец);
- Mini App: `miniapp-session.service.ts:66-80` выдаёт JWT логина V.
Тот же путь у токен-ссылки (`linkTelegramChatByToken` → `linkTelegramChat`). Если у карточки A ещё нет логина под прежним ключом, `renameLogin` (`users.service.ts:377-381`) вообще не бросает, а зовёт `ensureLoginUser(newName)`, который на существующий активный логин молча ничего не делает (`users.service.ts:332-333`) — карточка A просто садится на логин V.

**Дыра 2b — те же коллизии в `create()` и `update()` (найдено review-plan iter2, проверено по коду).** Проверка только в `linkTelegramChat` не закрывает ключ логина: его меняют ещё два писателя.
- `create()` (`accounts.service.ts:353-399`): `assertUsernameIsFree` (`:971`) сравнивает только `account.username`; затем `saveOnPosition` и `ensureLogin` → `ensureLoginUser(key)`, идемпотентный — на существующий активный логин ничего не делает, и новая карточка делит чужой логин. Вызывают: `POST /accounts` (`accounts.manage`), бот `/add` (`telegram-commands.service.ts:125`, `handleAdd`), **одобрение заявки с сайта** (`submissions.service.ts:370`). Сценарий без доступа к системе: публичная заявка (`POST /submissions`, `@Public`, `instagramUsername` не проверяется) с `instagramUsername = v_tg` (Telegram-хэндл V, он же ключ его логина; формат Instagram это допускает) или `admin` (сидовый логин без карточки). Модератор видит обычный Instagram-логин и одобряет → `create` проходит (`account.username = 'v_tg'` ни у кого нет) → карточка делит логин V → `applyChosenPassword(loginUsernameOf(account))` (`submissions.service.ts:397-401`) **перезаписывает пароль V паролем заявителя**, а вход по номеру заявителя даёт сессию V.
- `update()` (`accounts.service.ts:739-812`): смена `username` у карточки без Telegram меняет ключ; проверяется только `assertUsernameIsFree`, потом `saveOnPosition`, потом `syncLogin` → `renameLogin` бросает 409 уже после записи (или, если прежнего логина нет, молча делит чужой). Админ (`accounts.manage`) так получает логин владельца (`isOwner`), которого код от админов явно защищает (`assertNotOwnerByUsername`); без умысла — опечатка склеивает двух людей на одном логине. `telegramUsername` через `update()` не меняется (в `UpdateAccountDto` поля нет), `updateMyProfile` ключ не трогает.

**What changes:**
- `backend/src/accounts/login-taken.exception.ts` (новый, по образцу `phone-taken.exception.ts`) — `LoginTakenException extends ConflictException`, `code: 'LOGIN_TAKEN'`, сообщение «Логин "<key>" уже занят другим сотрудником». Имя общее, а не про Telegram: отказ бывает и по Instagram-логину (`create`/`update`).
- `backend/src/accounts/accounts.service.ts` — один приватный `assertLoginKeyFree(key: string, opts: { exceptAccountId?: number; allowDisabledLogin: boolean })`, отказывает `LoginTakenException`, когда (а) `users.findByUsername(key)` существует и (`!allowDisabledLogin` или `disabledAt === null`), или (б) есть другая карточка (`id !== exceptAccountId`, любая, включая выключенные), чей ключ равен `key` — одним `accountsRepository.find({ select: { id: true }, where: [{ telegramUsername: <lower(btrim) = key> }, { username: <lower(btrim) = key>, telegramUsername: IsNull() }] })` через `Raw` (сравнение без учёта регистра и пробелов — та же формула, что `ACCOUNT_OF_USER` в `chat-directory.service.ts:12`, на случай ненормализованных старых строк), затем фильтр по `id`. Вызовы:
  - `linkTelegramChat` — до любой мутации посчитать `nextLogin = loginUsernameOf({ username: account.username, telegramUsername: telegramUsername ? normalizeTelegramUsername(telegramUsername) : account.telegramUsername })`; если `nextLogin !== previousLogin` → `assertLoginKeyFree(nextLogin, { exceptAccountId: account.id, allowDisabledLogin: false })` (как `renameLogin`, который отказывает и на отключённый). До присвоения полей и до `saveWithoutCabinet`, чтобы одноразовый токен не сгорел. Fail-closed, без «привяжем без хэндла» (NO FALLBACKS).
  - `create()` — сразу после `assertUsernameIsFree`, ключ `loginUsernameOf({ username, telegramUsername: dto.telegramUsername ?? null })`, `allowDisabledLogin: true` (отключённый логин удалённого человека `ensureLoginUser` перевыдаёт с нуля намеренно — не ломаем этот дизайн; карточку-держателя ключа ловит пункт (б)). До `saveOnPosition`.
  - `update()` — после применения `dto.username`, до `saveOnPosition`: если `loginUsernameFor(account) !== previousLogin` → `assertLoginKeyFree(next, { exceptAccountId: account.id, allowDisabledLogin: false })`.
- `backend/src/telegram/telegram-commands.service.ts` `handleAdd` — ветка `LoginTakenException` перед общим `ConflictException` (иначе ответ «@x уже в списке» врёт): «Логин @<key> уже занят другим сотрудником.»
- Фронт не меняется: 409 без кода `PHONE_TAKEN` формы уже показывают как дубликат (`add-account-form.tsx:64-65`, `submissions-review.tsx:113`).
- `backend/src/telegram/telegram-commands.service.ts` — `linkByPhone` и `linkByToken` ловят именно `LoginTakenException` и возвращают явный текст: «Ваш Telegram-username @x совпадает с логином другого сотрудника, поэтому привязка не выполнена. Смените или уберите username в настройках Telegram и отправьте /link снова, либо обратитесь к администратору.» Для `linkByPhone` — `{ linked: false, message }`; для `linkByToken` — `{ ok: false, message }` (не `null`: иначе бот ушёл бы в ветку заявки с сайта); бот (`/start <token>`) на `ok: false` отвечает этим текстом и не кладёт токен в `pendingHandshake` (текущий `if (linked)` в `telegram-bot.service.ts:390` это уже делает для любого не-`null`), но лог `linked by token` (`:391`) пишется только при `linked.ok`, при `ok: false` — `warn` «отказ привязки по токену: логин занят». Прочие ошибки не глотаются.
- Specs: `accounts.service.spec.ts` — `linkTelegramChatByPhone`/`ByToken` с хэндлом, равным существующему логину другого → `LoginTakenException`, `save` не вызван, `renameLogin` не вызван, токен не погашен; хэндл, равный ключу другой карточки без логина → тот же отказ; хэндл в другом регистре/с `@` → тот же отказ (нормализация); собственный ключ не меняется (хэндл = свой текущий) → привязка проходит; без хэндла → привязка проходит без проверки. `create` — `username`, равный `telegramUsername` другой карточки → `LoginTakenException`, транзакция `saveOnPosition` и `ensureLoginUser` не вызваны; `username`, равный активному логину без карточки (`admin`) → отказ; равный отключённому логину без карточки → создаётся (перевыдача). `update` — смена `username` на занятый ключ → отказ до записи, `renameLogin` не вызван; смена `username` у карточки с Telegram (ключ не меняется) → проверки нет. `submissions.service.spec.ts` — `accounts.create` отклоняет `LoginTakenException` → `applyChosenPassword` не вызван, заявка не помечена `approved`. `telegram-commands.service.spec.ts` — `linkByPhone`/`linkByToken` превращают исключение в текст; `/add` на `LoginTakenException` отвечает про занятый логин, а не «уже в списке». `telegram-bot.*.spec.ts` — `/start <token>` при `ok: false` отвечает текстом и не ставит `pendingHandshake`.

**Acceptance criteria:**
- [ ] Привязка (по номеру, по токену, при одобрении заявки), меняющая ключ логина на занятый логином или чужой карточкой, отказывает без записи в БД.
- [ ] Создание карточки (`POST /accounts`, `/add`, одобрение заявки) и правка `username` админом с ключом, занятым активным логином или другой карточкой, отказывают 409 `LOGIN_TAKEN` до записи карточки, логина и пароля.
- [ ] Сотрудник получает в боте понятное объяснение, что делать.
- [ ] Тесты на отказ и на честные случаи зелёные.

---

## Gates (после обеих фаз)

`npm run lint`, `npm run build`, `npm test` (backend). Каждый запускать без пайпа в `tail`/`head` (иначе код выхода — от `tail`, красный гейт выглядит зелёным); при необходимости `set -o pipefail`.

---

## Assumptions (проверено)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | Контакт принимается только свой | `telegram-bot.service.ts:429` `contact.user_id !== from.id` | ✅ |
| 2 | `linkTelegramChatByUsername` вызывается только в боте и `approve` | grep | ✅ |
| 3 | Токен-ссылка `/telegram/link` выдаётся только вошедшему | `telegram.controller.ts:54` | ✅ |
| 4 | Персональная (с токеном) кнопка в UI не используется: формы админа рисуют `ConnectTelegramButton` без `personal` — голый бот | `connect-telegram-button.tsx`, grep | ✅ — поэтому текст отсылает к администратору и /link, а не к сайту |
| 5 | Mini App берёт личность только из подписанного `initData` (HMAC + `auth_date` ≤ 1 ч) | `auth/init-data.util.ts`, `auth/miniapp-session.service.ts:56-70` | ✅ |
| 6 | Токен персональной ссылки — 24 случайных байта, одноразовый, TTL 30 мин | `accounts.service.ts:116,119`, `:701-721` | ✅ |
| 7 | Заявка с сайта не может привязаться к существующей карточке: `approve` создаёт новую (`assertUsernameIsFree`, `assertPhoneIsFree`) | `accounts.service.ts:353-366` | ⚠️ к существующей карточке — нет, но к существующему ЛОГИНУ — да: `assertUsernameIsFree` не видит чужой Telegram-ключ и логины без карточек, `ensureLoginUser` идемпотентен → закрывается Phase 2 (`create`) |
| 9 | Ключ логина меняют только `linkTelegramChat`, `create`, `update` (`username`) | grep `telegramUsername` по `backend/src`: прочие писатели — миграции и `submissions` (всегда `null`); `UpdateAccountDto`/`UpdateMyProfileDto` без `telegramUsername` | ✅ |
| 8 | `/newpassword` и Mini App резолвят логин через `loginUsernameOf(account)` | `users.service.ts:510-529`, `miniapp-session.service.ts:75` | ✅ — поэтому Phase 2 обязательна |

## Out of scope
- Ретроспективный аудит привязок chat id, сделанных через Instagram-фолбэк (нельзя отличить честную от захваченной по данным).
- Ручная проверка после выкатки (делает пользователь, не ship-it; только чтение): карточки, чей ключ логина совпадает с ключом другой карточки, — признак уже сработавшего захвата из Phase 2:
  `SELECT lower(coalesce("telegramUsername","username")) AS k, array_agg(id) FROM account GROUP BY 1 HAVING count(*) > 1;`
  Захват через одобрение заявки по логину без карточки (например `admin`) первым запросом не виден — второй, кандидаты на ручной разбор (логин заметно старше карточки; бывает и честно — перевыдача после удаления):
  `SELECT a.id, a.username, a."telegramUsername", u.username AS login, u."isOwner", u.role, u."createdAt" AS login_created, a."createdAt" AS card_created FROM account a JOIN "user" u ON u.username = lower(btrim(coalesce(a."telegramUsername", a.username))) WHERE u."createdAt" < a."createdAt" - interval '1 minute' ORDER BY a."createdAt" DESC;`

## Risks
- Сотрудник с незаполненным/неверным номером больше не привяжется сам — осознанно: только через администратора. Тексты бота говорят, что делать.
- Привязка по номеру доверяет номеру в карточке: если там чужой/заглушечный номер, реально принадлежащий кому-то в Telegram, привязку получит владелец номера. Защита — корректные номера в карточках (вне рамок этой правки).
- Персональная ссылка с токеном — bearer-ключ на 30 минут (`TELEGRAM_LINK_TOKEN_TTL_MS`): кто её получил (пересланный скриншот), тот привяжется. Принято существующим дизайном.
- Гонка «проверка → запись» в `assertLoginKeyFree` не закрыта блокировкой: два одновременных запроса, занимающих один и тот же ЕЩЁ НЕ существующий ключ, оба проходят проверку; проигравший в `linkTelegramChat`/`update` получит 409 от `renameLogin` уже после записи карточки, а в `create` `ensureLoginUser` проглотит unique violation и карточки разделят свежий логин. Практическая атака (ключ жертвы уже существует) проверкой закрыта; остаток требует попасть в миллисекундное окно чужого же действия. Принято осознанно — полное закрытие требует общей транзакции `account`+`user` через два сервиса или advisory-lock на ключ, это отдельная правка.
- `assertLoginKeyFree` в `linkTelegramChat` отказывает и на отключённый логин (как `renameLogin`), поэтому человек, получивший Telegram-хэндл удалённого сотрудника, не привяжется с этим хэндлом — получит текст «смените username или обратитесь к администратору». Осознанно: иначе `renameLogin` всё равно бросил бы 409 после записи.
- **Прод уязвим до мержа этой ветки** (дыры есть в `main`). Решено: фикс остаётся в этой ветке — пользователь выкатывает её на прод сразу после фикса вместе с `feature/instagram-graph-comments`, отдельный хотфикс не нужен.
````
