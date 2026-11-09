# Plan Review — close-bot-instagram-takeover (iter2)

**Timestamp:** 2026-11-09 17:24:02
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** MEDIUM
**Plan source:** /Users/mak/Desktop/ССИ/control_like-remove-pin/.claude/plans/close-bot-instagram-takeover.md
**Previous review:** .claude/reviews/2026-11-09_17-17-58_close-bot-instagram-takeover.md
**Files touched (по плану):** ~14 (backend services, specs, docs) + 1 новый файл исключения
**Probed assumptions:** 24
**Failed assumptions:** 2 (Assumption 7 частично; «проверка в linkTelegramChat достаточна»)
**Applied fixes:** 8

---

## Original Plan (snapshot)

```
# Plan: закрыть захват учётки через Instagram-логин в боте

**Goal:** привязать Telegram к карточке сотрудника можно только доказуемым путём — своим номером (контакт Telegram, `contact.user_id === from.id`) или одноразовым токеном; ввод Instagram-логина в боте больше ничего не привязывает. Привязка не может сделать ключом логина своей карточки чужой логин (Phase 2).

**Context:** `message:contact` → `linkBySharedPhone`: если номер не найден или записан у нескольких, бот кладёт чат в `awaitingLogin` и следующим текстом вызывает `TelegramCommandsService.completeRegistration` → `AccountsService.linkTelegramChatByUsername(login)` без проверки владения. Злоумышленник делится своим (незаведённым) номером, пишет чужой Instagram-логин — его `telegramChatId` записывается в чужую карточку. Mini App авторизует по `telegramChatId` (чужой профиль), `/newpassword` доверяет каналу и меняет чужой пароль. Логины Instagram публичны. Ветка `feature/remove-pin-phone-login` (worktree `control_like-remove-pin`), т.к. здесь актуальная логика привязки по телефону.

**Важно (review-plan):** обе дыры (Instagram-фолбэк и захват ключа логина из Phase 2) есть и в `main`, то есть на проде прямо сейчас (`main:backend/src/accounts/accounts.service.ts:601` `linkTelegramChatByUsername`, `main:backend/src/telegram/telegram-bot.service.ts:473/595` `awaitingLogin`, `main:…/accounts.service.ts:698` тот же `linkTelegramChat`). Пока эта ветка не влита, прод уязвим — см. Risks.

**Research:** skipped (bugfix в существующем модуле).

**Total estimate:** 1.5 часа.

---

## Phase 1: Удаление привязки по Instagram-логину

**What changes:**
- `backend/src/telegram/telegram-bot.service.ts` — убрать `awaitingLogin` и ветку в `message:text`; `linkBySharedPhone` при неудаче просто отвечает объяснением (без ожидания логина), лог без «awaiting login»; обновить комментарии (`message:contact`, `message:text` — включая комментарий над `message:photo` про «шаг 2 регистрации (Instagram-логин)», `linkBySharedPhone`).
- `backend/src/telegram/telegram-commands.service.ts` — удалить `completeRegistration`; тексты `PHONE_NOT_FOUND_*` / `PHONE_AMBIGUOUS_*` переписать: не просить логин, а объяснить, что делать (номер не найден → попросить администратора записать этот номер в карточку и снова отправить /link; несколько карточек → администратор исправляет карточки, потом /link). Переименовать константы (без `ASK_LOGIN`). Обновить JSDoc `linkByPhone` (убрать «запасной путь… ждёт Instagram-логин»).
- `backend/src/accounts/accounts.service.ts` — удалить `linkTelegramChatByUsername`; для одобрения заявки добавить публичный `linkTelegramChatToAccount(account, chatId, telegramUsername?)` (тонкая обёртка над приватным `linkTelegramChat`, с той же проверкой из Phase 2), чтобы не искать заново по Instagram-логину.
- `backend/src/submissions/submissions.service.ts` (`approve`) — привязывать chat к только что созданному `account` через `linkTelegramChatToAccount`; результат использовать как итоговый аккаунт (ключ логина мог смениться из-за `telegramUsername`, `loginUsernameOf(account)` ниже должен брать актуальный). Примечание: `SubmissionsService.linkTelegram` всегда ставит `submission.telegramUsername = null`, поэтому на этом пути ключ логина не меняется и проверка Phase 2 не срабатывает — частичного состояния «аккаунт создан, привязка упала» не возникает.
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
Тот же путь у токен-ссылки (`linkTelegramChatByToken` → `linkTelegramChat`).

**What changes:**
- `backend/src/accounts/telegram-handle-taken.exception.ts` (новый, по образцу `phone-taken.exception.ts`) — `TelegramHandleTakenException extends ConflictException` с кодом и сообщением.
- `backend/src/accounts/accounts.service.ts` `linkTelegramChat` — до любой мутации посчитать будущий ключ `nextLogin = loginUsernameOf({ username: account.username, telegramUsername: telegramUsername ? normalizeTelegramUsername(telegramUsername) : account.telegramUsername })`. Если `nextLogin !== previousLogin`, отказать `TelegramHandleTakenException`, когда (а) `users.findByUsername(nextLogin)` существует (любой, включая отключённого), или (б) есть другая карточка (`id !== account.id`), чей ключ равен `nextLogin`: `telegramUsername = nextLogin` либо `username = nextLogin AND telegramUsername IS NULL`. Проверка — до присвоения полей и до `saveWithoutCabinet`, чтобы при отказе ничего не записалось и одноразовый токен не сгорел. Fail-closed, без «привяжем без хэндла» (NO FALLBACKS).
- `backend/src/telegram/telegram-commands.service.ts` — `linkByPhone` и `linkByToken` ловят именно `TelegramHandleTakenException` и возвращают явный текст: «Ваш Telegram-username @x совпадает с логином другого сотрудника, поэтому привязка не выполнена. Смените или уберите username в настройках Telegram и отправьте /link снова, либо обратитесь к администратору.» Для `linkByPhone` — `{ linked: false, message }`; для `linkByToken` — `{ ok: false, message }` (не `null`: иначе бот ушёл бы в ветку заявки с сайта); бот (`/start <token>`) на `ok: false` отвечает этим текстом и не кладёт токен в `pendingHandshake`. Прочие ошибки не глотаются.
- Specs: `accounts.service.spec.ts` — `linkTelegramChatByPhone`/`ByToken` с хэндлом, равным существующему логину другого → `TelegramHandleTakenException`, `save` не вызван, `renameLogin` не вызван, токен не погашен; хэндл, равный ключу другой карточки без логина → тот же отказ; собственный ключ не меняется (хэндл = свой текущий) → привязка проходит; без хэндла → привязка проходит без проверки. `telegram-commands.service.spec.ts` — оба метода превращают исключение в текст. `telegram-bot.*.spec.ts` — `/start <token>` при `ok: false` отвечает текстом и не ставит `pendingHandshake`.

**Acceptance criteria:**
- [ ] Привязка (по номеру, по токену, при одобрении заявки), меняющая ключ логина на занятый логином или чужой карточкой, отказывает без записи в БД.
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
| 7 | Заявка с сайта не может привязаться к существующей карточке: `approve` создаёт новую (`assertUsernameIsFree`, `assertPhoneIsFree`) | `accounts.service.ts:353-366` | ✅ (после Phase 1 привязка идёт к созданному объекту, без повторного поиска) |
| 8 | `/newpassword` и Mini App резолвят логин через `loginUsernameOf(account)` | `users.service.ts:510-529`, `miniapp-session.service.ts:75` | ✅ — поэтому Phase 2 обязательна |

## Out of scope
- Ретроспективный аудит привязок chat id, сделанных через Instagram-фолбэк (нельзя отличить честную от захваченной по данным).
- Ручная проверка после выкатки (делает пользователь, не ship-it; только чтение): карточки, чей ключ логина совпадает с ключом другой карточки, — признак уже сработавшего захвата из Phase 2:
  `SELECT lower(coalesce("telegramUsername","username")) AS k, array_agg(id) FROM account GROUP BY 1 HAVING count(*) > 1;`

## Risks
- Сотрудник с незаполненным/неверным номером больше не привяжется сам — осознанно: только через администратора. Тексты бота говорят, что делать.
- Привязка по номеру доверяет номеру в карточке: если там чужой/заглушечный номер, реально принадлежащий кому-то в Telegram, привязку получит владелец номера. Защита — корректные номера в карточках (вне рамок этой правки).
- Персональная ссылка с токеном — bearer-ключ на 30 минут (`TELEGRAM_LINK_TOKEN_TTL_MS`): кто её получил (пересланный скриншот), тот привяжется. Принято существующим дизайном.
- **Прод уязвим до мержа этой ветки** (дыры есть в `main`). Решено: фикс остаётся в этой ветке — пользователь выкатывает её на прод сразу после фикса вместе с `feature/instagram-graph-comments`, отдельный хотфикс не нужен.
```

---

## Assumption Register

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | `loginUsernameOf = telegramUsername ?? username` | `common/login-username.ts:14` | ✅ |
| 2 | `linkTelegramChat` пишет до `syncLogin` | `accounts.service.ts:723-737` | ✅ |
| 3 | `renameLogin` бросает 409 при занятом новом имени | `users.service.ts:384-391` | ✅ |
| 4 | `renameLogin` без прежнего логина → `ensureLoginUser`, который молча делит существующий активный | `users.service.ts:377-381`, `:332-333` | ✅ (новое: ещё хуже — без исключения) |
| 5 | `changePasswordFromTelegram` по chat id → `loginUsernameOf` | `users.service.ts:510-537` | ✅ |
| 6 | Mini App → `loginUsernameOf` | `miniapp-session.service.ts:66-80` | ✅ |
| 7 | `create()` проверяет только `account.username` | `accounts.service.ts:353-399`, `:971-976` | ❌ для плана: коллизия ключа не ловится |
| 8 | `approve` → `create` → `applyChosenPassword(loginUsernameOf(account))` | `submissions.service.ts:370-401` | ✅ → перезапись чужого пароля |
| 9 | `POST /submissions` публичный, `instagramUsername` в direct-пути не проверяется | `submissions.controller.ts:28-33`, `submissions.service.ts:208-226` | ✅ |
| 10 | `update()` меняет ключ через `username`, проверяет только `assertUsernameIsFree`, пишет до `syncLogin` | `accounts.service.ts:739-812` | ❌ для плана: та же дыра |
| 11 | `UpdateAccountDto` без `telegramUsername` | `dto/update-account.dto.ts` | ✅ |
| 12 | `/add` зовёт `create` и мапит любой 409 в «уже в списке» | `telegram-commands.service.ts:93-139` | ✅ → нужен отдельный catch |
| 13 | Прочие писатели `telegramUsername` | grep: миграции, `submissions` (всегда `null`) | ✅ |
| 14 | `normalizeTelegramUsername` lower+trim+@ | `common/telegram.constants.ts:9-11` | ✅ |
| 15 | Бот `/start <token>`: любой не-null ответ → reply + return | `telegram-bot.service.ts:385-396` | ✅ (лог пишет «linked» и на отказ) |
| 16 | Фронт показывает 409 без кода как дубликат | `add-account-form.tsx:62-66`, `submissions-review.tsx:113` | ✅ |
| 17 | `spec` моки `accountsRepository.find/exists`, `users.findByUsername` есть | `accounts.service.spec.ts:77-111` | ✅ |
| 18-24 | Ссылки плана: `telegram-bot.service.ts:429/52/573/625`, `accounts.service.ts:116,119,701-721,723`, `STRUCTURE.md:406`, `REGISTRATION.md:31-34`, `MEMORY.md:2393/2957`, `phone-taken.exception.ts`, `user.entity` `isOwner/role/createdAt` | Read/grep | ✅ |

---

## Findings by Dimension

### D1 / D6 / D9. Phase 2 неполна — коллизия ключа логина в `create()` и `update()`

#### C1 (Critical). Одобрение заявки с сайта отдаёт заявителю чужой логин и перезаписывает его пароль
- **Where:** Phase 2 «What changes» (проверка только в `linkTelegramChat`); Phase 1 approve-заметка («проверка Phase 2 не срабатывает»).
- **Problem:** `create()` проверяет уникальность только `account.username`. Если `instagramUsername` заявки равен Telegram-ключу другой карточки (`v_tg`) или логину без карточки (`admin`), `ensureLoginUser` идемпотентно возвращается, новая карточка делит логин, `approve` зовёт `applyChosenPassword(loginUsernameOf(account))` и **ставит пароль заявителя на логин жертвы**; вход по номеру заявителя → сессия жертвы (вплоть до админа). Инициатор — аноним (`@Public` `POST /submissions`), модератору виден лишь «обычный Instagram-логин».
- **Evidence:** `accounts.service.ts:364,391`; `users.service.ts:332-333`; `submissions.service.ts:370-401`.
- **Recommendation / Applied:** Yes — общий `assertLoginKeyFree` вызывается в `create()` до `saveOnPosition` (`allowDisabledLogin: true`, чтобы не ломать перевыдачу отключённых логинов).

#### C2 (Critical). `update()` username → тот же partial-write, эскалация админ → владелец
- **Where:** Phase 2.
- **Problem:** админ (`accounts.manage`) меняет `username` карточки без Telegram на логин владельца/другого человека → `saveOnPosition` пишет → `renameLogin` 409 после записи, либо (нет прежнего логина) молчаливое разделение. Код явно защищает владельца от админов (`assertNotOwnerByUsername`), здесь это обходится; без умысла — опечатка склеивает людей.
- **Applied:** Yes — `assertLoginKeyFree` в `update()` при смене ключа, до `saveOnPosition`.

#### C3. Сравнение ключа без нормализации
- **Problem:** план сравнивал `telegramUsername = nextLogin` точно; часть кода (`ACCOUNT_OF_USER`, `web-push`) использует `lower(btrim(...))` — значит, ненормализованные старые строки допускаются. Точное сравнение их пропустит.
- **Applied:** Yes — `Raw` с `lower(btrim(...))` по обоим полям + тест на регистр/`@`.

#### C4. `/add` на новый 409 соврёт «уже в списке»
- **Applied:** Yes — отдельная ветка `LoginTakenException`.

#### C5. Имя исключения `TelegramHandleTakenException` неверно для `create`/`update`
- **Applied:** Yes — `LoginTakenException`, `code: 'LOGIN_TAKEN'`.

### D6. Failure modes — гонка проверка→запись
- Проверка не атомарна с записью (сервисы `accounts`/`users` в разных репозиториях, `renameLogin`/`ensureLoginUser` вне транзакции карточки). Остаточное окно — только для одновременного захвата ЕЩЁ НЕ существующего ключа. Практическая атака (ключ жертвы уже есть) закрыта.
- **Applied:** Yes — явный пункт в Risks (осознанный остаток, полное закрытие — отдельная правка: общая транзакция или advisory-lock). Решение не за ship-it.

### D6. Отключённые логины
- `linkTelegramChat`/`update` отказывают на отключённый логин (иначе `renameLogin` всё равно 409 после записи); `create` разрешает (перевыдача по дизайну `ensureLoginUser`). Записано в Risks.

### D11. Output Verification
- Ретроспективный SQL из iter1 не видит захват через одобрение заявки по логину без карточки. **Applied:** второй read-only запрос (логин старше карточки).

### D11. Лог бота
- `/start <token>` при `ok: false` логировал бы «linked by token». **Applied:** лог по `linked.ok`.

---

## Hard Rules Violations

Нет. NO FALLBACKS соблюдён (fail-closed, без «привяжем без хэндла»), гейты без пайпа, ветка — решение пользователя (не переоткрывалось).

---

## Missing Steps (applied)

- M1. Specs для `create`/`update`/`approve`/`/add` с `LoginTakenException` — добавлены в Phase 2 Specs.
- M2. Acceptance criterion для `create`/`update` — добавлен.
- M3. Assumption 7 исправлен (⚠️), добавлен Assumption 9 (полный список писателей ключа).

---

## Applied Fixes (summary)

- **[C1]** `assertLoginKeyFree` в `create()` — закрывает захват через одобрение заявки (перезапись чужого пароля).
- **[C2]** `assertLoginKeyFree` в `update()` при смене `username`.
- **[C3]** Сравнение ключа через `lower(btrim)`.
- **[C4]** `/add` отвечает про занятый логин.
- **[C5]** `LoginTakenException` / `LOGIN_TAKEN` вместо `TelegramHandleTakenException`.
- **[D6]** Гонка и отключённые логины — в Risks.
- **[D11]** Второй SQL для ручной проверки; лог бота по `ok`.
- **[M1-M3]** Тесты, acceptance, assumptions; оценка 1.5 → 2.5 ч.

---

## Unresolved

Нет (остаток гонки зафиксирован как осознанный риск; если пользователь захочет закрыть полностью — отдельная задача).

---

## Verdict Rationale

Phase 1 и проверка в `linkTelegramChat` подтверждены кодом. Но на вопрос «достаточно ли проверки в `linkTelegramChat`» ответ — нет: `create()` (включая публично инициируемое одобрение заявки) и `update()` дают тот же захват ключа логина, причём через `approve` с перезаписью пароля жертвы. Исправление однозначное — один общий хелпер в трёх местах, — применено патчем. BLOCKING нет.

---

## Next Action

`/ship-it` по обновлённому плану.
