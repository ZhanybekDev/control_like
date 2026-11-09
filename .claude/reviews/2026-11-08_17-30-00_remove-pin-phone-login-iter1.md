# Plan Review — remove-pin-phone-login

**Timestamp:** 2026-11-08 17:30:00
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** HIGH
**Plan source:** .claude/plans/remove-pin-phone-login.md
**Files touched (по плану):** ~110 (после правок)
**Probed assumptions:** 34
**Failed assumptions:** 0 (все упомянутые файлы/строки/колонки/ключи существуют на origin/main 4102e2e)
**Applied fixes:** 13

Код проверялся по `origin/main` (`git show` / `git grep`), рабочее дерево (ветка Instagram) не учитывалось.

---

## Original Plan (snapshot)

```
# Plan: Удаление ПИНа сотрудников, вход по номеру телефона

**Goal:** ПИН сотрудника исчезает из БД, API, интерфейса, бота и документации; вход — номер `+996 (XXX) XX-XX-XX` + пароль; дата рождения вводится отдельным полем везде, где раньше выводилась из ПИНа.

**Context:** Сейчас вход только по ПИНу (`auth.service.ts:107-113`), у части людей ПИН временный (`00`+телефон, миграция `1785800000000`), мастер первого входа заставляет вводить настоящий ПИН, регистрация берёт дату рождения из цифр ПИНа. Телефон обязателен у каждой карточки (`account.entity.ts:75-76`) и уже лежит в каноническом виде `+996XXXXXXXXX`, поэтому он становится единственным идентификатором входа. Своих средств маски хватает (`formatKgPhoneInput`, `caretAfterDigits`, `InputGroup`) — **Research: skipped** (новая библиотека не нужна).

**Total estimate:** 4–5 часов (одна сессия Claude Code); +1 час, если по вопросу 1 выбран вариант B.

**Ветка и рабочее место.** В `~/Desktop/ССИ/control_like` лежат незакоммиченные правки Instagram (`feature/instagram-graph-comments`) — их не трогать, `git stash`/`checkout` не делать. Работать в отдельном worktree: `git fetch origin && git worktree add ../control_like-remove-pin -b feature/remove-pin-phone-login origin/main`, затем `npm ci` в `backend/` и `frontend/`, скопировать `backend/.env`. Миграции гонять на `control_like_test` (`DB_DATABASE=control_like_test`), а не на общей `control_like`: удаление колонки `pin` уронит любой бэкенд, запущенный на коде `main` против общей базы.

---

## Phase 1: Вход по номеру телефона с маской

**Estimate:** 1.5–2 часа

**What changes:**
- `backend/src/auth/dto/login.dto.ts` — поле `username` → `phone`: `@Transform(normalizePhone)` + `@Matches(KYRGYZSTAN_PHONE_REGEX)`.
- `backend/src/auth/auth.service.ts` — `resolveLogin(phone)` → `accounts.findLoginUsernameByPhone`; одинаковый 401 на «не найден / неоднозначен / неверный пароль»; проверка лимита попыток до `ensureLoginUser`.
- `backend/src/auth/login-attempt-limiter.ts` (новый, провайдер `AuthModule`) — счётчик неудачных попыток по номеру в памяти процесса: 10 неудач за 15 минут → 429 «Слишком много попыток входа. Попробуйте через 15 минут.» до конца окна; успешный вход сбрасывает счётчик; часы инжектируются для тестов.
- `backend/src/auth/auth.controller.ts` — `dto.phone`.
- `backend/src/accounts/accounts.service.ts` — `findLoginUsernameByPhone(phone)`: только `isActive = true`, ровно одно совпадение, иначе `null` (та же fail-closed форма, что у `findActiveByTelegramChatId`, `:510`). `assertPhoneIsFree(phone, exceptId?)` → `PhoneTakenException` (наследник `ConflictException`, «Этот номер уже у другого действующего сотрудника»). Вызывается в `create` (если карточка активна), в `update`/`updateMyProfile` — когда меняется телефон или карточку включают.
- `backend/src/telegram/telegram-commands.service.ts:112-121` — `/add`: на `PhoneTakenException` отвечать про номер, а не «@x уже в списке».
- `frontend/src/shared/lib/phone.ts` — `formatKgPhoneInput` отдаёт `+996 (XXX) XX-XX-XX`; код страны и ведущий `0` срезаются только когда цифр больше 9 (вставка `+996509…`/`0509…`), чтобы набор номера оператора на `99x` не терялся.
- `frontend/src/shared/lib/masked-input.ts` (новый) — сюда переезжают `caretAfterDigits`/`digitsBeforeCaret` из `shared/lib/pin.ts:132-147`; экспорт через `shared/lib/index.ts`.
- `frontend/src/shared/ui/phone-input.tsx` (новый) — `InputGroup` с неизменяемым аддоном `+996`, в поле — `(XXX) XX-XX-XX`, `type="tel"`, `inputMode="tel"`, каретка держится на той же цифре; API `value`/`onChange(formatted)`; экспорт в `shared/ui/index.ts`.
- Замена ручного `formatKgPhoneInput` на `PhoneInput`: `features/login/ui/login-form.tsx`, `features/submit-account/ui/submit-account-form.tsx`, `features/add-account/ui/add-account-form.tsx`, `features/edit-account/ui/edit-account-row.tsx:478`, `features/edit-my-profile/ui/edit-my-profile-dialog.tsx:297`, `features/submit-cv/ui/section-data.tsx:216`.
- `frontend/src/features/login/ui/login-form.tsx` — поле «Телефон», `autoComplete="username"`, кнопка активна при `isValidKgPhone && password`, отправка `{ phone: normalizeKgPhone(value), password }`.
- `frontend/src/entities/session` — тип `LoginPayload` (`phone`) и `session-api.ts`.
- `frontend/src/shared/i18n/locales/{ru,ky}.json` — `login.pin`/`login.pinPlaceholder` → `login.phone`; `login.wrongCredentials` «Неверный номер или пароль.»
- `frontend/e2e/smoke.spec.ts` — ищет поле «Телефон».

**Acceptance criteria:**
- [ ] `POST /api/auth/login {phone:"+996 (509) 31-13-22", password}` → 200 для единственной активной карточки с этим номером.
- [ ] Номер двух активных карточек, номер только у выключенной карточки, неизвестный номер, неверный пароль → одинаковый 401 с одним текстом.
- [ ] 11-я неудачная попытка по одному номеру за 15 минут → 429; другой номер не задет; успешный вход сбрасывает счётчик.
- [ ] Создание/правка/включение карточки с номером другого действующего сотрудника → 409; правка прочих полей карточки-дубликата не падает.
- [ ] Поле входа: `+996` стоит сразу и не стирается, ввод `509311322` показывает `(509) 31-13-22`, десятая цифра не появляется, правка середины номера не уводит каретку в конец, вставка `+996509311322` и `0509311322` даёт тот же вид.
- [ ] Все поля телефона в приложении выглядят одинаково (`PhoneInput`).
- [ ] Тесты написаны и проходят; lint / build зелёные.

**Implementation outline:**
1. Worktree и ветка (см. выше).
2. Backend: DTO, `findLoginUsernameByPhone`, `assertPhoneIsFree` + `PhoneTakenException`, лимитер, сервис/контроллер, `/add`.
3. Frontend: форматтер, `masked-input.ts`, `PhoneInput`, форма входа, замена в пяти формах, i18n.
4. Тесты (ниже), гейты, правка e2e smoke.
5. Self-review: grep `username` в коде входа (`login-form`, `LoginDto`, `session-api`, `run-app`).

**Test strategy:**
- Unit (Jest): `auth.service.spec.ts` — переписать PIN-кейсы на телефон (успех, 0/2 активных, только выключенная, неверный пароль, порядок «лимит → ensureLoginUser»); `login-attempt-limiter.spec.ts` (окно, сброс, изоляция номеров, фейковые часы); `accounts.service.spec.ts` — `findLoginUsernameByPhone`, `assertPhoneIsFree` во всех трёх путях записи; `telegram-commands.service.spec.ts` — ответ `/add` на занятый номер; DTO-спека `LoginDto` (нормализация скобок/дефисов, 400 на мусор).
- Unit (Vitest): `phone.test.ts` (новый формат, вставка, 99x), `masked-input.test.ts`, `phone-input.test.tsx` (аддон, каретка, лимит 9 цифр), `login-form.test.tsx` (payload `phone`, блокировка кнопки, 401/429), обновить `edit-account-row.test.tsx`, `submit-cv/*`, `whatsapp-link.test.tsx` под новый вид.
- Manual: локальный вход в браузере по номеру тестовой карточки (`control_like_test`), 401/429 видны в форме.

---

## Phase 2: ПИН сотрудника удалён, дата рождения — отдельное поле

**Estimate:** 2–2.5 часа

**What changes:**
- `backend/src/migrations/1793400000000-RemoveEmployeePin.ts` (метка позже Instagram-миграции `1793300000000` из соседней ветки):
  - `up`: (1) выбрать `account` и `account_submission`, где `birthDate IS NULL` и `pin ~ '^[12][0-9]{13}$'`; разобрать дату в TS копией правила `parsePin` внутри файла миграции (не импортом — модуль удаляется), проставить `birthDate` только реальным датам ≥1900 и не в будущем; существующие `birthDate` не перезаписываются; (2) `ALTER TABLE "account" DROP CONSTRAINT "UQ_account_pin"`, `DROP COLUMN "pin"`; (3) `ALTER TABLE "account_submission" DROP COLUMN "pin"`; (4) `CREATE INDEX "IDX_account_phone_active" ON "account" ("phone") WHERE "isActive"`.
  - `down`: `DROP INDEX`, вернуть обе колонки `varchar NULL` и `UQ_account_pin`. Значения ПИНов не восстанавливаются — это сказано в комментарии миграции.
- `backend/src/accounts/entities/account.entity.ts` — убрать `pin`; `@Index('IDX_account_phone_active', ['phone'], { where: '"isActive"' })`; комментарий у `phone`: ключ входа.
- `backend/src/submissions/entities/account-submission.entity.ts:44` — убрать `pin`.
- `backend/src/common/birth-date.validator.ts` (новый) — `@IsBirthDate()`: реальная ISO-дата (`isRealIsoDate`), не раньше 1900-01-01, не позже `todayIsoInAppZone()`. Применить в `CreateSubmissionDto` (обязательно), `CreateAccountDto`, `UpdateAccountDto`, `UpdateMyProfileDto`, `CompleteSetupDto` (необязательно) вместо голого `@Matches(BIRTH_DATE_REGEX)`.
- DTO: убрать `pin` из `create-account`, `update-account`, `update-my-profile`, `complete-setup`, `create-submission` (+ `birthDate` в заявке).
- `backend/src/accounts/accounts.service.ts` — удалить `findByPin`, `findLoginUsernameByPin`, `setPin`, `assertPinIsFree`, импорт `birthDateFromPin`, ветку `pin` в `create`/`update`/`updateMyProfile` (дата рождения пишется только из `dto.birthDate`); `ensureLogin` (`:147`) — без условия: телефон есть у каждой карточки, значит логин нужен каждой (иначе новым сотрудникам без Telegram нельзя назначить роль до первого входа); `findAllWithRoles` без параметра `withPin`.
- `backend/src/accounts/accounts.controller.ts` — `findAll` без `managesAccounts`, комментарии про ПИН убрать.
- `backend/src/auth/auth.service.ts` / `auth.types.ts` / `auth.controller.ts` — убрать `mustSetPin`, `isGenuinePin`, разбор ПИНа в `completeSetup` (`:141-150`); `birthDate` из DTO.
- `backend/src/submissions/submissions.service.ts` — `birthDate: dto.birthDate`; дубль заявки по номеру: `ALREADY_REGISTERED`, если номер у действующей карточки, `ALREADY_SUBMITTED` — если `whatsapp` в `awaiting_telegram`/`pending`; в `approve` не передавать `pin`; `buildApprovedMessage` вместо «ПИН: …» пишет «Вход по номеру: +996 (XXX) XX-XX-XX».
- `backend/src/telegram/password-command.ts:53` — «по номеру телефона».
- Удалить `backend/src/common/pin.constants.ts`, `pin.validator.ts` и их спеки **или** (вопрос 1, вариант A) перенести в `backend/src/contracts/contract-pin.ts` только то, что нужно контрактам (`parsePin`, `normalizePin`, `IsPinWithBirthDate`), без `birthDateFromPin`/`isGenuinePin`.
- Комментарии с ПИНом сотрудника: `users.service.ts:249,440`, `org/org.sql.ts:42`, `org/dto/org-node.dto.ts:12`, `org/position-resolver.ts:95`, `common/iso-date.constants.ts:19`.
- Frontend: `shared/lib/pin.ts` (+тест) — удалить (или, при A, перенести нужное контрактам в `entities/employment-contract/lib/contract-pin.ts`); убрать экспорты из `shared/lib/index.ts`.
- `features/submit-account/ui/submit-account-form.tsx` — поле ПИН → `DatePicker` «Дата рождения» (обязательное, будущая дата запрещена); `entities/submission/model/types.ts` — `birthDate` вместо `pin`.
- `features/account-setup/ui/account-setup-dialog.tsx` + `model/setup-draft.ts` — без `needsPin`/ПИН-поля; окно открывается при `mustChangePassword` или непустом `missingProfile`; дата рождения спрашивается, когда её нет (`asksBirthDate = missing.includes('birthDate')`); заголовок/описание по двум оставшимся случаям; неотменяемо только при временном пароле.
- `entities/session/model/types.ts`, `session-api.ts`, `mutations.ts` — без `mustSetPin`/`pin`.
- Удалить ПИН из `features/add-account`, `features/edit-account` (вместе с подсказкой «Временный ПИН»), `features/edit-my-profile`, `features/account-details` (`:195-197`), `pages/about-me/ui/profile-card.tsx:56-57`, `entities/account/model/types.ts`, комментарии `entities/account/*`, `widgets/app-sidebar/ui/sidebar-content.tsx:48`.
- i18n `ru`/`ky`: удалить `profile.pin`, `accounts.vremennyyPinSotrudnikZamenit`, `setup.pinCifr`; `register.alreadyRegisteredHint` — «Аккаунт с вашим номером телефона…». `fields.pin`/`fields.pinPlaceholder` остаются только при варианте A (их использует форма контракта).
- `frontend/e2e/accounts-filters.spec.ts`, `calendar.spec.ts` — убрать `pin` из фикстур и комментарии о входе.
- `scripts/dev-seed-cabinets.sql:57-62` — убрать `UPDATE … pin`; `scripts/export-logins.py` — удалить (рассылал временные ПИНы, их больше нет).
- Документация: `CLAUDE.md:233` (критичный flow «Вход»), `STRUCTURE.md` (login.dto, auth.controller/service, account.entity, submissions), `docs/ARCHITECTURE.md:33-63`, `docs/ONBOARDING.md:124-128`, `docs/REGISTRATION.md:5`, `docs/ROLES.md:83`, `.claude/skills/run-app/SKILL.md:81-90`, новая запись в `MEMORY.md` (что удалено, почему вход по телефону, fail-closed по дублям, pre-deploy проверка). Исторические записи (`MEMORY.md` прошлых дат, `docs/superpowers/specs/*`, `PROGRESS.md`, `WEB_PUSH.md`) не переписываются.

**Acceptance criteria:**
- [ ] `git grep -n -i -E "\bpin\b|ПИН|mustSetPin|parsePin|birthDateFromPin|isGenuinePin|formatPinInput|asksBirthDate.*needsPin"` в `backend/src`, `frontend/src`, `frontend/e2e`, `scripts`, живых документах находит только исторические миграции и (при A) модуль контрактов.
- [ ] Миграция на `control_like_test`: `migration:run` → `migration:revert` → `migration:run` без ошибок; после `up` нет колонок `pin` в `account`/`account_submission`, есть `IDX_account_phone_active`; пустой `birthDate` при настоящем ПИНе заполнен, заполненный не изменён.
- [ ] `/register`: поле «Дата рождения» обязательно, будущая дата и 1899 год → 400 с сервера; повтор с номером действующего сотрудника → экран «Вы уже зарегистрированы».
- [ ] Мастер первого входа не показывает ПИН; при отсутствующей дате рождения показывает выбор даты; `/auth/me` не содержит `mustSetPin`.
- [ ] Карточка, профиль, таблица, детали, «Обо мне» — без ПИНа; дата рождения редактируется как раньше.
- [ ] Сообщение бота об одобрении и `/password` не упоминают ПИН.
- [ ] Новая карточка без Telegram сразу получает логин (роль можно назначить до первого входа).
- [ ] Тесты написаны и проходят; lint / build зелёные.

**Implementation outline:**
1. Миграция + сущности; прогон run/revert/run на `control_like_test`.
2. `IsBirthDate` + DTO; сервисы accounts/auth/submissions; бот; удаление `common/pin.*` (или перенос в contracts по ответу на вопрос 1).
3. Frontend: регистрация, мастер, админские формы и просмотр, типы, i18n, e2e-фикстуры.
4. Скрипты, документация, `MEMORY.md`.
5. Гейты, grep из критериев, self-review.

**Test strategy:**
- Unit (Jest): спека миграции на правило разбора (настоящая дата, 31.02, 1899, будущее, `00…` не трогается) — функция разбора экспортируется из файла миграции; `birth-date.validator.spec.ts`; `accounts.service.spec.ts` (нет pin-веток, `ensureLogin` без Telegram, `birthDate` из DTO); `auth.service.spec.ts` (`completeSetup` без ПИНа, `toSessionUser` без `mustSetPin`); `submissions.service.spec.ts` (`birthDate`, дубли по номеру, текст одобрения); `create-submission.dto.spec.ts`; `password-command` спека; `registration.sql.spec.ts` (PostgreSQL, гоняет все миграции) — фикстуры на `birthDate`.
- Unit (Vitest): `submit-account-form.test.tsx`, `register-page.test.tsx`, `account-setup-dialog.test.tsx` (окно без ПИНа, дата рождения, отмена только без временного пароля), `account-details-dialog.test.tsx`, `accounts-page.test.tsx`, `edit-account-row.test.tsx`, `locales.test.ts` (паритет ru/ky).
- Manual: на `control_like_test` пройти регистрацию → одобрение → вход по номеру → мастер с датой рождения.

---

## Phase 3: ПИН из контрактов (только при ответе B на вопрос 1)

**Estimate:** 1 час

**What changes:**
- `backend/src/migrations/1793410000000-RemoveContractPin.ts` — `DROP INDEX` по `pin` и `DROP COLUMN "pin"` в `employment_contract`; `down` возвращает колонку и индекс.
- `contracts/entities/employment-contract.entity.ts:46-48`, DTO create/update, `contracts.constants.ts:53` (`CONTRACT_REQUIRED_FIELDS` без ПИНа), `contracts.service.ts:94-97,282-310` — замок и поиск пересечений по человеку удаляются вместе с ключом; `contract-pin.ts` удаляется.
- Frontend: `contract-form-dialog.tsx:167-180`, `contracts-table.tsx:58,229,274` (колонка, поиск, «нет ПИН»), `entities/employment-contract/lib/contract-completeness.ts:21`, типы, i18n `fields.pin*`, `contracts.noPin`, `contracts.searchPlaceholder`.
- `MEMORY.md`/`STRUCTURE.md:601,676` — контракты без ПИНа, проверки пересечений больше нет.

**Acceptance criteria:**
- [ ] Контракт создаётся, правится и продлевается без ПИНа; колонки ПИН в таблице нет.
- [ ] Миграция run/revert/run на `control_like_test`.
- [ ] Тесты `contracts.service.spec.ts`, `contract-form-dialog.test.tsx`, `contracts-table.test.tsx`, `extend-contract-dialog.test.tsx`, `contracts-page.test.tsx` обновлены и проходят; lint / build зелёные.

**Implementation outline:** миграция + сущность → сервис без пересечений → фронт → тесты → документация → гейты.

**Test strategy:** Jest `contracts.service.spec.ts` (создание без ПИНа, пересечения больше не отвергаются); Vitest — формы и таблица; ручная проверка `/contracts`.

---

## Гейты (после каждой фазы, вывод читать целиком, без `| tail`)

- backend: `npm run lint`, `REDIS_URL=redis://localhost:6379 npm run test`, `npm run build`
- frontend: `npm run lint`, `npm run test`, `npm run build`
- миграции (фазы 2–3): `DB_DATABASE=control_like_test npm run migration:run && … migration:revert && … migration:run`

**Перед merge в `main` (автовыкатка, миграции применяются при старте контейнера):** попросить пользователя выполнить на проде только чтение:
`SELECT phone, count(*) FROM account WHERE "isActive" GROUP BY phone HAVING count(*) > 1;` и
`SELECT count(*) FROM account WHERE "isActive" AND phone = '+996000000000';` — найденные номера войти не смогут, пока кадровик их не исправит в карточке. Миграция на дублях не падает намеренно.

---

## Assumptions (проверено)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | Вход сейчас только по ПИНу + пароль, логина по имени нет | `auth.service.ts:44-113` (origin/main) | ✅ |
| 2 | Вход по телефону был и удалён в пользу ПИНа | коммит `b917dae` | ✅ |
| 3 | `account.pin` — `varchar NULL UNIQUE`, ограничение `UQ_account_pin` | `account.entity.ts:45-46`, `1784100000000`, `pg_constraint` локальной БД | ✅ |
| 4 | `account.phone` NOT NULL, без уникальности, формат `+996XXXXXXXXX` | `account.entity.ts:75-76`, `common/phone.constants.ts` | ✅ |
| 5 | `birthDate` — своя колонка, ПИН её только заполнял | `account.entity.ts:50-51`, `accounts.service.ts:575-583`, `submissions.service.ts:167-169,191-192` | ✅ |
| 6 | Локально: 483 карточки, у 481 есть `birthDate`, 1 настоящий ПИН без даты, 2 группы дублей телефона (обе активные), 1 номер не `+996` | `psql` SELECT | ✅ |
| 7 | Отдельной страницы с вкладками нет: «Вход» — заголовок `/login` | `pages/login/ui/login-page.tsx:39`, `ru.json login.title` | ✅ |
| 8 | Маска строится своими средствами | `shared/lib/phone.ts` (`formatKgPhoneInput`), `pin.ts:132-147` (каретка), `shared/ui/input-group.tsx` | ✅ |
| 9 | Пер-IP лимит на входе опасен: `trust proxy` не настроен, все запросы идут с IP nginx | `main.ts`, `app.module.ts:40-48,96`, `frontend/nginx.conf:25-26` | ✅ |
| 10 | Логин заводится лениво при входе; `ensureLogin` при записи гейтится `telegramUsername \|\| pin` | `auth.service.ts:67`, `accounts.service.ts:147` | ✅ |
| 11 | Mini App входит по Telegram-чату только живых карточек, ПИН не участвует | `accounts.service.ts:510-514`, `miniapp-session.service.ts` | ✅ |
| 12 | Анкета CV ПИНа не содержит | `git grep` по `cv-applications`, `pages/cv*` | ✅ |
| 13 | ПИН есть у контрактов и служит ключом пересечений | `employment-contract.entity.ts:43-48`, `contracts.service.ts:94-97,282-310` | ✅ |
| 14 | Последняя миграция `main` — `1793141000000`, в соседней ветке — `1793300000000` | `git ls-tree origin/main`, рабочее дерево | ✅ |
| 15 | `/add` в боте ловит любой `ConflictException` как «уже в списке» | `telegram-commands.service.ts:112-121` | ✅ |

---

## Решения, принятые в плане

- **Идентификатор — номер, секрет — пароль.** Служебных логинов без карточки и сейчас войти нельзя (`MEMORY.md:2846`) — так и остаётся: учётке нужна карточка с телефоном.
- **Поиск только среди действующих карточек и ровно одно совпадение.** У вернувшегося сотрудника рядом остаётся старая карточка с тем же номером; брать «любую» = пустить в чужой профиль.
- **Без уникального индекса на телефон.** Дубли уже есть (локально — 2 группы), а миграция, падающая на данных, при автовыкатке кладёт прод. Вместо индекса: fail-closed при входе + 409 при записи + проверочный SELECT перед merge.
- **Лимит попыток — по номеру, в памяти процесса.** Пер-IP лимит сейчас фактически общий на всю организацию (утренний вход упёрся бы в него). Бэкенд один, сброс счётчика при перезапуске приемлем.
- **Маска — во всех полях телефона,** а не только на входе: человек регистрируется с номером и входит с ним же, вид должен совпадать.
- **Дата рождения из ПИНа сохраняется миграцией** там, где колонка пуста; дальше единственный источник — поле.

---

## Out of scope (явно не делаем)

- Подтверждение первого входа через Telegram/SMS (см. вопрос 2).
- `trust proxy` и пер-IP лимиты для остальных публичных маршрутов.
- Чистка дублей телефонов в прод-данных — делает кадровик через карточку по результатам SELECT.
- Переписывание исторических записей `MEMORY.md`, спек и `PROGRESS.md`.

---

## Risks / Unknowns

- Дубли и заглушка `+996000000000` на проде неизвестны → такие люди не войдут → SELECT до merge, правка в карточке.
- Выключенные карточки теряют веб-вход (раньше ПИН пускал) → совпадает с Mini App; при необходимости включить карточку.
- Злоумышленник может 10 неверными попытками заблокировать чужой номер на 15 минут → окно короткое, это цена защиты от перебора.
- Открытая вкладка со старым фронтом пришлёт `username` и получит 400 → после выкатки помогает перезагрузка.
- Общая локальная БД `control_like` разделяется с другой веткой → все прогоны миграций только на `control_like_test`.

---

## Open questions

1. **ПИН в срочных контрактах.** Контрактник в системе не заводится (`employment-contract.entity.ts:15-25`), ПИН там — реквизит кадрового документа и единственный ключ проверки пересечения сроков.
   - **A (рекомендую):** оставить в контрактах; общий модуль ПИНа сужается до `contracts/contract-pin.ts` и фронтового `employment-contract/lib/contract-pin.ts`. Phase 3 не выполняется.
   - **B:** удалить и там (Phase 3) — проверка пересечений контрактов одного человека исчезает.
   - **C:** заменить ключ контракта на дату рождения (ФИО + дата) — отдельная задача, ФИО в списке 2026 года сокращены до инициалов.
2. **Пароль `123456` у тех, кто ни разу не входил.** Зная номер коллеги, можно войти первым и сменить пароль. Так было и с временным ПИНом (`00`+номер), регрессии нет. **A (рекомендую):** оставить в этой задаче. **B:** отдельной задачей — первый вход только после подтверждения через бота.
3. **Уникальный индекс на телефон.** **A (рекомендую):** как в плане (fail-closed + 409, без индекса). **B:** после чистки прода добавить частичный уникальный индекс `WHERE "isActive"` — нужна гарантия, что дублей ноль на момент выкатки.

---

## Golden Rule compliance

- ✅ Каждая фаза production-ready: Phase 1 — рабочий вход по телефону при живой колонке ПИНа; Phase 2 — полное удаление; Phase 3 — независимое удаление в контрактах.
- ✅ Нет stub/MVP/placeholder паттернов
- ✅ Vertical slices: миграция живёт в той же фазе, что код, который её использует
- ✅ Тесты внутри каждой фазы
- ✅ Claude-scale эстимация (часы)
```

---

## Assumption Register

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | Вход только по ПИНу, `resolveLogin` 14 цифр | auth.service.ts:44-113 | ✅ |
| 2 | `ensureLogin` гейтится `telegramUsername \|\| pin` | accounts.service.ts:146-150 | ✅ (после 1785800000000 ПИН почти у всех → безусловный ensureLogin поведения не меняет) |
| 3 | `findActiveByTelegramChatId` fail-closed | accounts.service.ts:510-515 | ✅ |
| 4 | `UQ_account_pin` | 1784100000000 | ✅ |
| 5 | `employment_contract_pin_idx` | 1785300000000:53 | ✅ |
| 6 | Последняя миграция main 1793141000000; Instagram 1793300000000; likes 1793500000000/…100 | ls-tree, remove-likes-check.md | ✅ 1793400000000/1793410000000 не пересекаются |
| 7 | TypeORM pending по имени | MigrationExecutor.js:152-160 | ✅ |
| 8 | Exported function в migrations/* грузится как миграция | DirectoryExportedClassesLoader.js:26, MigrationExecutor.js:434 | ✅ → находка C1 |
| 9 | registration.sql.spec гоняет все миграции на control_like_test | registration.sql.spec.ts:22-36 | ✅ |
| 10 | CI поднимает Postgres → sql-спеки идут в CI | deploy.yml:29 | ✅ |
| 11 | normalizePhone/normalizeKgPhone срезают `[\s()-]` → маска нормализуется в +996XXXXXXXXX | phone.constants.ts, phone.ts | ✅ |
| 12 | formatKgPhoneInput: вызовы в edit-account-row:478, edit-my-profile:297, submit-account-form:145, section-data:216 | git grep | ✅ |
| 13 | ThrottlerGuard глобальный per-IP 120/мин, trust proxy нет | app.module.ts:40-48,96 | ✅ |
| 14 | `/auth/login` зовёт только session-api.ts | git grep | ✅ |
| 15 | /add ловит любой Conflict | telegram-commands.service.ts:112-121 | ✅ |
| 16 | password-command.ts:53 «по ПИНу» | ✅ | ✅ |
| 17 | buildApprovedMessage с ПИНом | submissions.service.ts:97-115 | ✅ |
| 18 | requestCode ищет awaiting_code по pin | submissions.service.ts:145 | ✅ → находка C5 (план не упоминал) |
| 19 | linkTelegram перезаписывает whatsapp номером Telegram без проверки | submissions.service.ts:242 | ✅ → находка C6 |
| 20 | DatePicker, isRealIsoDate, todayIsoInAppZone существуют | shared/ui/date-picker.tsx, iso-date.constants.ts:21, time.constants.ts:119 | ✅ |
| 21 | add/edit/edit-my-profile уже имеют поле даты рождения | grep DatePicker | ✅ |
| 22 | contracts.service: lockPin/contractsWithPin/assertNoOverlap используются только для ПИНа | :94-110,143-155,220-227,282-313,373 | ✅ |
| 23 | contract DTO импортируют common/pin.* | create-contract.dto.ts:5-6, update-contract.dto.ts:5-6 | ✅ → находка C2 |
| 24 | tsc -b включает тесты | tsconfig.app.json include ["src"] | ✅ → находки C3/C4 |
| 25 | ts-jest типизирует спеки | package.json jest transform | ✅ |
| 26 | ky.json использует «ЖИН» | ky.json:73-923 | ✅ → находка C8 |
| 27 | Ссылки на строки плана (account-details:195-197, profile-card:56-57, sidebar:48, dev-seed:57-62, contract-form:167-180, contracts-table:58,229,274, completeness:21, entity:46-48, submission entity:44) | git show | ✅ |
| 28 | Тестовые файлы плана существуют (telegram-commands.service.spec, password-command.spec, locales.test, login-form.test, smoke.spec) | cat-file | ✅ |
| 29–34 | Документы: CLAUDE.md:233, ARCHITECTURE.md:33-63, ONBOARDING.md:124-128, REGISTRATION.md:5, ROLES.md:83, run-app SKILL:81-90 | grep | ✅ |

---

## Findings by Dimension

### D1. Domain Model Audit / полнота удаления
- **C3** Не учтены продовые файлы, без которых `tsc -b` красный: `widgets/accounts-table/ui/accounts-table.tsx:81` (`account.pin` в поиске), `features/enable-web-push/ui/web-push-prompt.tsx:19` (`user.mustSetPin`), `widgets/submissions-review/ui/submissions-review.tsx:224-226` (`item.pin`), `shared/lib/test-utils.tsx:30,42`.
- **C4** Не учтены фикстуры тестов с `pin`/`mustSetPin` (ts-jest и tsc -b падают): backend `birthday-notifications.service.spec.ts`, `fund-collection.service.spec.ts`, `contract-notifications.service.spec.ts`; frontend `delete-account-button.test`, `filters.test`, `account-role-select.test`, `about-me-page.test`, `calendar-page.test`, `fund-panel.test`, `submissions-review.test`, `web-push-prompt.test`; e2e `fund/language/pagination-select/profile-instagram`; комментарии в `submissions.controller.ts:66`, `accounts.controller.ts:64-69,155`, `auth.controller.ts:59-60`, `accounts-api.ts:14`, `queries.ts:11`, `permissions.spec.ts`, `position-resolver.spec.ts:139-143`, `users.service.ts:257`.
- **C5** `submissions.service.requestCode` ищет строку `awaiting_code` по `pin` (`:145`, ключ кулдауна) — план не упоминал; ключ → `whatsapp`. ALREADY_REGISTERED требует метода `hasActiveWithPhone`.

### D2. Cross-Component Pipeline
- **C7** Правило форматтера «срезать 996/0, когда цифр больше 9»: в PhoneInput с фиксированным аддоном десятая цифра, набранная в заполненное поле номера `996…` (оператор 99x), даёт 10 цифр с префиксом 996 → срезается → номер искажается. Фикс: 996 — только при ≥12 цифрах, 0 — только при ровно 10.
- **C2** При решении B Phase 2 удаляет `common/pin.*` и `shared/lib/pin.ts`, а контракты (DTO, contract-form-dialog) их ещё импортируют до Phase 3 → гейты Phase 2 красные. Удаление файлов перенесено в Phase 3.

### D6. Failure Mode Analysis
- **C1** План предписывал экспортировать функцию разбора из файла миграции. TypeORM грузит из `migrations/*.{ts,js}` каждую экспортированную функцию как миграцию и бросает «migration name is wrong» → падение `registration.sql.spec.ts` (runMigrations), CI и `migration:run:prod` при старте контейнера. Фикс: `public static` метод класса миграции, спека вне `src/migrations/`.
- **C6** `linkTelegram` (`:242`) перезаписывает `whatsapp` номером из Telegram без проверки формата; после одобрения это телефон карточки = ключ входа. Иностранный номер → человек не может войти через маску +996 (раньше выручал ПИН). Применён дефолт: бот отклоняет не-кыргызский номер с объяснением. Плюс SELECT не-канонических номеров перед merge.
- **C9** Лимитер в памяти считает и неизвестные номера → карта растёт без предела при переборе. Фикс: чистка истёкших записей.

### D11. Output Verification
- **C8** Критерий grep `\bpin\b` не работает в `git grep -E` на macOS (пропускает `account.pin`, `pin:`), и не ловит кыргызское «ЖИН» (`ky.json`: `wrongCredentials`, `alreadyRegisteredHint`, `contracts.searchPlaceholder`). Заменён на `-w` + «ЖИН».

---

## Hard Rules Violations

### H1. i18n: новый текст интерфейса — ключом в оба каталога
- **Rule:** CLAUDE.md:224 («новый текст добавляется ключом в оба файла, а не литералом в компоненте»).
- **Where in plan:** Phase 1 — 429 «Слишком много попыток…» показывался бы как текст сервера (только по-русски), т.к. форма выводит не-401 ошибки дословно (`login-form.tsx:31-36`).
- **Fix applied:** ключ `login.tooManyAttempts` в ru/ky, форма на 429 показывает его; критерий и тест.

---

## Missing Steps (applied)

- M1. Решения пользователя (1=B, 2=A, 3=A) внесены в шапку; раздел Open questions удалён; Phase 3 обязательна и детализирована: что исчезает в UI/бэкенде контрактов, поиск по ПИНу в таблице убран, имя индекса `employment_contract_pin_idx`, удаление `lockPin`/`contractsWithPin`/`assertNoOverlap`, `ContractView.pin`, `CONTRACT_REQUIRED_FIELDS`, полное удаление `common/pin.*` и `shared/lib/pin.ts`.
- M2. Risks: пароль 123456 (вне рамок), отсутствие проверки пересечений контрактов, иностранные номера, гонка без уникального индекса.
- M3. Pre-merge SELECT номеров не в формате `+996XXXXXXXXX`.
- M4. Тесты форматов телефона с конкретными строками (`edit-account-row.test.tsx:91`, `schema.test.ts:22`, `submit-cv-draft.test.tsx:203`, `whatsapp-link.test.tsx`).
- M5. Assumption register плана дополнен строками 16–19.

---

## Applied Fixes (summary)

- **[C1]** Разбор ПИНа в миграции — static-метод класса, спека в `backend/src/accounts/`.
- **[C2]** Удаление модуля ПИНа перенесено в Phase 3 (сборка Phase 2 зелёная).
- **[C3]** accounts-table, web-push-prompt, submissions-review, test-utils.
- **[C4]** Полный список фикстур и комментариев (backend/frontend/e2e).
- **[C5]** requestCode по whatsapp; `hasActiveWithPhone` для ALREADY_REGISTERED.
- **[C6]** linkTelegram отклоняет не-+996 номер; SELECT перед merge.
- **[C7]** Правило среза 996 (≥12) / 0 (=10) в форматтере + тесты.
- **[C8]** grep-критерий с `-w` и «ЖИН».
- **[C9]** Чистка истёкших записей лимитера.
- **[H1]** `login.tooManyAttempts` ru/ky.
- **[M1–M5]** см. выше.

---

## Unresolved (требует решения пользователя)

- **[C6]** Политика для заявителей с иностранным номером Telegram. В план внесён дефолт «бот отклоняет, просит кыргызский номер». Альтернатива — не перезаписывать введённый в форме (уже провалидированный +996) номер Telegram-номером, если тот не кыргызский. Подтвердить дефолт или выбрать альтернативу.

---

## Verdict Rationale

Галлюцинаций нет: все файлы, строки, колонки, индексы, ключи i18n и эндпойнты подтверждены по origin/main. Но в исходном виде план давал красную сборку (C2–C4), падение миграций на проде/CI (C1), регрессию входа для части заявителей (C6) и искажение номера в маске (C7). Всё исправимо патчем — правки внесены.

---

## Next Action

Перечитать diff плана, подтвердить дефолт по C6, запускать /ship-it.
