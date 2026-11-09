# Plan Review — close-bot-instagram-takeover

**Timestamp:** 2026-11-09 17:17:58
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** MEDIUM
**Plan source:** /Users/mak/Desktop/ССИ/control_like-remove-pin/.claude/plans/close-bot-instagram-takeover.md
**Files touched (по плану):** ~14 (после правок: + `telegram-handle-taken.exception.ts`)
**Probed assumptions:** 14
**Failed assumptions:** 0 (утверждения плана подтвердились; найдена дополнительная дыра)
**Applied fixes:** 8

---

## Original Plan (snapshot)

```
# Plan: закрыть захват учётки через Instagram-логин в боте

**Goal:** привязать Telegram к карточке сотрудника можно только доказуемым путём — своим номером (контакт Telegram, `contact.user_id === from.id`) или одноразовым токеном; ввод Instagram-логина в боте больше ничего не привязывает.

**Context:** `message:contact` → `linkBySharedPhone`: если номер не найден или записан у нескольких, бот кладёт чат в `awaitingLogin` и следующим текстом вызывает `TelegramCommandsService.completeRegistration` → `AccountsService.linkTelegramChatByUsername(login)` без проверки владения. Злоумышленник делится своим (незаведённым) номером, пишет чужой Instagram-логин — его `telegramChatId` записывается в чужую карточку. Mini App авторизует по `telegramChatId` (чужой профиль), `/newpassword` доверяет каналу и меняет чужой пароль. Логины Instagram публичны. Ветка `feature/remove-pin-phone-login` (worktree `control_like-remove-pin`), т.к. здесь актуальная логика привязки по телефону.

**Research:** skipped (bugfix в существующем модуле).

**Total estimate:** 1 час.

---

## Phase 1: Удаление привязки по Instagram-логину

**What changes:**
- `backend/src/telegram/telegram-bot.service.ts` — убрать `awaitingLogin` и ветку в `message:text`; `linkBySharedPhone` при неудаче просто отвечает объяснением (без ожидания логина), лог без «awaiting login»; обновить комментарии (`message:contact`, `message:text`, `linkBySharedPhone`).
- `backend/src/telegram/telegram-commands.service.ts` — удалить `completeRegistration`; тексты `PHONE_NOT_FOUND_*` / `PHONE_AMBIGUOUS_*` переписать: не просить логин, а объяснить, что делать (номер не найден → попросить администратора записать этот номер в карточку и снова отправить /link; несколько карточек → администратор исправляет карточки, потом /link). Переименовать константы (без `ASK_LOGIN`). Обновить JSDoc `linkByPhone`.
- `backend/src/accounts/accounts.service.ts` — удалить `linkTelegramChatByUsername`; для одобрения заявки добавить публичный `linkTelegramChatToAccount(account, chatId, telegramUsername?)` (тонкая обёртка над приватным `linkTelegramChat`), чтобы не искать заново по Instagram-логину.
- `backend/src/submissions/submissions.service.ts` (`approve`) — привязывать chat к только что созданному `account` через `linkTelegramChatToAccount`; результат использовать как итоговый аккаунт (ключ логина мог смениться из-за `telegramUsername`, `loginUsernameOf(account)` ниже должен брать актуальный).
- Specs: `telegram-bot.contact.spec.ts` (неудача больше не ставит ожидание логина; текст после неудачной привязки не привязывает ничего — проверка, что `message:text` не вызывает привязку), `telegram-commands.service.spec.ts` (удалить `completeRegistration` блок; тексты неудачи не содержат просьбы прислать логин), `accounts.service.spec.ts` (заменить блок `linkTelegramChatByUsername` на `linkTelegramChatToAccount`), `submissions.service.spec.ts` (approve вызывает `linkTelegramChatToAccount` с созданным аккаунтом).
- Docs: `STRUCTURE.md` (строка telegram-commands), `MEMORY.md` (запись о закрытии дыры + пометка, что прежняя оговорка «для internal-tool ок» снята), `docs/` если где-то описан шаг «пришлите логин» (grep).

**Acceptance criteria:**
- [ ] В коде нет `awaitingLogin`, `completeRegistration`, `linkTelegramChatByUsername` (grep).
- [ ] После неудачной привязки по номеру любой текст боту ничего не привязывает.
- [ ] Одобрение заявки по-прежнему переносит chat id и Telegram-хэндл на созданный аккаунт; пароль заявки применяется к актуальному ключу логина.
- [ ] Тесты, lint, build backend зелёные.

**Implementation outline:**
1. Правки сервисов и бота.
2. Правки спеков, новый тест «текст после неудачи не привязывает».
3. grep по коду/докам на «Instagram-логин»/«логин в Instagram» в контексте бота, обновить формулировки.
4. Гейты: `npm run lint`, `npm run build`, `npm test` (backend).

**Test strategy:**
- Unit (jest): описано выше.
- Manual: не выполняется локально с боевым ботом (только @notify_test11_bot, если понадобится).

---

## Assumptions (проверено)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | Контакт принимается только свой | `telegram-bot.service.ts:429` `contact.user_id !== from.id` | ✅ |
| 2 | `linkTelegramChatByUsername` вызывается только в боте и `approve` | grep | ✅ |
| 3 | Токен-ссылка `/telegram/link` выдаётся только вошедшему | `telegram.controller.ts:54` | ✅ |
| 4 | Персональная (с токеном) кнопка в UI не используется: формы админа рисуют `ConnectTelegramButton` без `personal` — голый бот | `connect-telegram-button.tsx`, grep | ✅ — поэтому текст отсылает к администратору и /link, а не к сайту |

## Out of scope
- Ретроспективный аудит уже существующих привязок (нельзя отличить честную от захваченной по данным).

## Risks
- Сотрудник с незаполненным/неверным номером больше не привяжется сам — осознанно: только через администратора. Тексты бота говорят, что делать.
```

---

## Assumption Register

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | `awaitingLogin` + ветка `message:text` → `completeRegistration` | `telegram-bot.service.ts:52,573-583,625` | ✅ |
| 2 | `completeRegistration` → `linkTelegramChatByUsername` без проверки владения | `telegram-commands.service.ts:207-238`, `accounts.service.ts:621-630` | ✅ |
| 3 | Контакт только свой | `telegram-bot.service.ts:429` | ✅ |
| 4 | `linkTelegramChatByUsername` — только бот и `approve` | grep `backend/src` | ✅ |
| 5 | `approve` ищет заново по `instagramUsername` | `submissions.service.ts:382-388` | ✅ |
| 6 | `linkTelegramChat` приватный, общий для phone/token | `accounts.service.ts:723-736` | ✅ |
| 7 | `/telegram/link` только для вошедшего | `telegram.controller.ts:47-56` (без `@Public`) | ✅ |
| 8 | `ConnectTelegramButton` только в формах админа | grep frontend: `add-account-form.tsx`, `edit-account-row.tsx` | ✅ |
| 9 | Mini App — подпись initData + свежесть | `auth/init-data.util.ts`, `miniapp-session.service.ts:56-70` | ✅ |
| 10 | Токен 24 байта, одноразовый, TTL 30 мин | `accounts.service.ts:116,119,701-721` | ✅ |
| 11 | `/newpassword` резолвит логин через `loginUsernameOf(account)` | `users.service.ts:510-529` | ✅ |
| 12 | `renameLogin` бросает 409 ПОСЛЕ сохранения карточки | `accounts.service.ts:729-735` + `users.service.ts:372-402` | ✅ (корень Phase 2) |
| 13 | Спеки существуют | `ls backend/src/{telegram,accounts,submissions}/*.spec.ts` | ✅ |
| 14 | Дыры есть и в `main` | `git show main:…` строки 601, 473/595, 698 | ✅ |

---

## Findings by Dimension

### D1. Domain Model Audit
Clean — все сущности/методы, упомянутые в плане, существуют с указанными сигнатурами.

### D2. Cross-Component Pipeline
- `linkByToken` возвращает `null`, если токен не наш → бот уходит в ветку заявки (`pendingHandshake`). Для нового отказа из Phase 2 нельзя возвращать `null`, иначе отказ превратится в «подтвердите заявку». Учтено в плане (`{ ok: false, message }`).

### D6. Failure Mode Analysis
- **C1 (Critical, новая дыра в том же потоке привязки).** `linkTelegramChat` сохраняет `telegramUsername = from.username` до `syncLogin`; `renameLogin` бросает 409 уже после записи. Сотрудник со своей карточкой ставит Telegram-username = ключ логина жертвы (Instagram-логин без TG-хэндла или освобождённый хэндл), делает `/link` + свой контакт → карточка остаётся с ключом жертвы. Дальше `/newpassword` меняет пароль логина жертвы, вход по своему номеру → сессия под логином жертвы (с её ролью, вплоть до админа), Mini App выдаёт JWT логина жертвы. Тот же путь через токен-ссылку. Insider-атака, но с эскалацией прав.
- Ограничения по Telegram-username (`[a-z0-9_]`, 5–32, с буквы) сужают, но не закрывают: многие Instagram-логины подходят.

### D7. Code Health Impact
- Комментарий над `message:photo` (`telegram-bot.service.ts:557-559`) говорит про «шаг 2 регистрации (Instagram-логин)» — устареет. Добавлено в план.

### D11. Output Verification
- План не уточнял, как в unit-тесте вызвать `message:text` (обработчик регистрируется внутри `registerCommands`). В проекте есть готовый приём `recordingBot` (`telegram-bot.miniapp.spec.ts:15-24`, `on: jest.fn()`). Добавлено конкретно.
- Тест `telegram-bot.contact.spec.ts` читает приватный `awaitingLogin` — после удаления поля упадёт на типах/значении; указано убрать.

---

## Hard Rules Violations

### H1. Документация названа неконкретно
- **Rule:** CLAUDE.md §2 «Завершение задачи: обнови STRUCTURE.md / MEMORY.md»; Golden Rule (без «если где-то»).
- **Where in plan:** Phase 1 → Docs.
- **Fix applied:** указаны `docs/REGISTRATION.md:31-34`, `STRUCTURE.md:406`, устаревшие записи `MEMORY.md:2393`, `:2957`.

### H2. Гейты и код выхода
- **Rule:** память проекта «Код выхода линтера в конвейере» — `npm run lint | tail` отдаёт код tail.
- **Where in plan:** Implementation outline, шаг 4.
- **Fix applied:** отдельная секция Gates с требованием без пайпа / `pipefail`.

---

## Critical Findings

### C1. Захват чужого ключа логина через Telegram-username при привязке
- **Dimension:** 6
- **Where:** `accounts.service.ts:723-736` (`linkTelegramChat`), затрагивает phone/token/approve.
- **Problem:** см. D6.
- **Recommendation:** проверка коллизии будущего ключа (users + другие карточки) до мутации и сохранения; типизированное исключение; явный текст в боте; fail-closed.
- **Applied:** Yes — новая Phase 2.

### C2. Прод уязвим до мержа большой ветки
- **Dimension:** 6
- **Where:** выбор ветки в Context.
- **Problem:** обе дыры есть в `main`; фикс в ветке `feature/remove-pin-phone-login` (159 файлов diff к main) доезжает до прода только вместе с ней. Плюс `git-branch.md`: «Один PR = одна тема».
- **Recommendation:** хотфикс отдельной веткой от `main`, затем подтянуть в эту.
- **Applied:** No — выбор процесса за пользователем; зафиксировано в Context и Risks.

### C3. Тест `message:text` без способа вызова
- **Dimension:** 11
- **Applied:** Yes — конкретный приём `recordingBot` + `bot.on.mock.calls`.

---

## Missing Steps (applied)

- M1. Правка комментария над `message:photo` — Phase 1.
- M2. Удаление мока `linkTelegramChatByUsername` в `submissions.service.spec.ts:62` — Phase 1.
- M3. Read-only SQL для поиска уже сработавших коллизий ключа логина (делает пользователь после выкатки) — Out of scope.
- M4. Риски: номер-заглушка в карточке, bearer-природа токен-ссылки (30 мин) — Risks.

---

## Applied Fixes (summary)

- **[C1]** Phase 2: проверка коллизии ключа логина до записи в `linkTelegramChat`, `TelegramHandleTakenException`, тексты в боте, тесты.
- **[C3]** Конкретная схема теста `message:text` через `recordingBot`.
- **[H1]** Конкретные пути документации и устаревшие записи MEMORY.md.
- **[H2]** Гейты без пайпа.
- **[M1]** Комментарий `message:photo`.
- **[M2]** Мок в `submissions.service.spec.ts`.
- **[M3]** Read-only SQL-проверка коллизий после выкатки.
- **[M4]** Дополнительные риски; уточнено, что `approve` не меняет ключ (handshake всегда `telegramUsername = null`).

---

## Unresolved (требует решения пользователя)

- **[C2]** Оставлять фикс в `feature/remove-pin-phone-login` или делать хотфикс от `main`, чтобы закрыть прод сразу.

---

## Проверено и признано не дырой (adversarial)

- `/link` перепривязка — только по своему номеру (`contact.user_id === from.id` + единственная действующая карточка).
- Токен-ссылка — выдаётся только авторизованному на свою карточку, 24 байта, одноразовая, 30 мин; при чужом токене жертва привяжет себя к карточке атакующего, а не наоборот.
- Handshake заявки — создаёт новую карточку (`assertUsernameIsFree`, `assertPhoneIsFree`), к существующей не цепляется; после Phase 1 привязка идёт к созданному объекту.
- Mini App — личность только из HMAC-подписанного `initData`, `auth_date` ≤ 1 ч; две живые карточки на один чат → отказ.
- Вне потока привязки (не трогали): `TELEGRAM_ALLOWED_USERNAMES` доверяет Telegram-username для `/add`/`/remove` — хэндл может перейти к другому человеку; стоит отдельно перевести whitelist на id.

---

## Verdict Rationale

Утверждения плана подтверждены кодом, Phase 1 корректно закрывает Instagram-фолбэк. Но тот же поток привязки (`linkTelegramChat`) позволяет сотруднику присвоить чужой ключ логина через Telegram-username и получить чужой логин целиком (`/newpassword`, вход, Mini App). Исправление однозначное и локальное — добавлено Phase 2. Блокирующих находок нет.

---

## Next Action

Пользователь решает по C2 (ветка), затем `/ship-it` по обновлённому плану.
