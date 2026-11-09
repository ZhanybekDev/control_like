# Plan Review — remove-pin-phone-login (iter2)

**Timestamp:** 2026-11-08 18:10:00
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** HIGH
**Plan source:** .claude/plans/remove-pin-phone-login.md
**Files touched (по плану):** ~110
**Probed assumptions:** 24
**Failed assumptions:** 0
**Applied fixes:** 6

Код проверялся по `origin/main` (4102e2e). Принятые решения (ПИН удаляется и в контрактах вместе с проверкой пересечений; дубли телефона — в коде; пароль 123456 вне рамок; C6 — бот отклоняет не-+996) не пересматривались. Исправленное в iter1 не повторяется.

---

## Original Plan (snapshot)

```
# Plan: Удаление ПИНа сотрудников, вход по номеру телефона

**Goal:** ПИН сотрудника исчезает из БД, API, интерфейса, бота и документации; вход — номер `+996 (XXX) XX-XX-XX` + пароль; дата рождения вводится отдельным полем везде, где раньше выводилась из ПИНа.

**Context:** Сейчас вход только по ПИНу (`auth.service.ts:107-113`), у части людей ПИН временный (`00`+телефон, миграция `1785800000000`), мастер первого входа заставляет вводить настоящий ПИН, регистрация берёт дату рождения из цифр ПИНа. Телефон обязателен у каждой карточки (`account.entity.ts:75-76`) и уже лежит в каноническом виде `+996XXXXXXXXX`, поэтому он становится единственным идентификатором входа. Своих средств маски хватает (`formatKgPhoneInput`, `caretAfterDigits`, `InputGroup`) — **Research: skipped** (новая библиотека не нужна).

**Total estimate:** 5–6 часов (одна сессия Claude Code), все три фазы обязательны.

**Решения пользователя (закрытые вопросы):** (1) ПИН удаляется и в срочных контрактах — Phase 3 обязательна, модуль ПИНа (`parsePin` и всё остальное) удаляется целиком на бэкенде и фронте; (2) дубли телефонов — проверка в коде, без уникального индекса; (3) пароль `123456` у не входивших — вне рамок задачи, записан в Risks.

**Ветка и рабочее место.** В `~/Desktop/ССИ/control_like` лежат незакоммиченные правки Instagram (`feature/instagram-graph-comments`) — их не трогать, `git stash`/`checkout` не делать. Работать в отдельном worktree: `git fetch origin && git worktree add ../control_like-remove-pin -b feature/remove-pin-phone-login origin/main`, затем `npm ci` в `backend/` и `frontend/`, скопировать `backend/.env`. Миграции гонять на `control_like_test` (`DB_DATABASE=control_like_test`), а не на общей `control_like`: удаление колонки `pin` уронит любой бэкенд, запущенный на коде `main` против общей базы.

---

## Phase 1: Вход по номеру телефона с маской

**Estimate:** 1.5–2 часа

**What changes:**
- `backend/src/auth/dto/login.dto.ts` — поле `username` → `phone`: `@Transform(normalizePhone)` + `@Matches(KYRGYZSTAN_PHONE_REGEX)`.
- `backend/src/auth/auth.service.ts` — `resolveLogin(phone)` → `accounts.findLoginUsernameByPhone`; одинаковый 401 на «не найден / неоднозначен / неверный пароль»; проверка лимита попыток до `ensureLoginUser`.
- `backend/src/auth/login-attempt-limiter.ts` (новый, провайдер `AuthModule`) — счётчик неудачных попыток по номеру в памяти процесса: 10 неудач за 15 минут → 429 «Слишком много попыток входа. Попробуйте через 15 минут.» до конца окна; успешный вход сбрасывает счётчик; часы инжектируются для тестов. Считаются и неизвестные номера, поэтому при каждой записи из `Map` удаляются записи с истёкшим окном — иначе перебор чужих номеров растит карту без предела.
- `backend/src/auth/auth.controller.ts` — `dto.phone`.
- `backend/src/accounts/accounts.service.ts` — `findLoginUsernameByPhone(phone)`: только `isActive = true`, ровно одно совпадение, иначе `null` (та же fail-closed форма, что у `findActiveByTelegramChatId`, `:510`). `assertPhoneIsFree(phone, exceptId?)` → `PhoneTakenException` (наследник `ConflictException`, «Этот номер уже у другого действующего сотрудника»). Вызывается в `create` (если карточка активна), в `update`/`updateMyProfile` — когда меняется телефон или карточку включают.
- `backend/src/telegram/telegram-commands.service.ts:112-121` — `/add`: на `PhoneTakenException` отвечать про номер, а не «@x уже в списке».
- `frontend/src/shared/lib/phone.ts` — `formatKgPhoneInput` отдаёт `+996 (XXX) XX-XX-XX`; `996` срезается только когда цифр **12 и больше** (вставка `+996509311322`), ведущий `0` — только когда цифр ровно **10** и первая `0` (вставка `0509311322`); иначе просто обрезка до 9. Правило «больше 9» не годится: десятая цифра, набранная в заполненное поле с номером оператора на `996…`, срезала бы `996` и превращала номер в мусор (`996123456`+`7` → `1234567`). Сохранённые черновики анкеты CV в старом виде `+996 509 311 322` (12 цифр) приводятся тем же правилом. Комментарии в `phone.ts` (`:5`, `:44`) — под новый вид.
- `frontend/src/shared/lib/masked-input.ts` (новый) — сюда переезжают `caretAfterDigits`/`digitsBeforeCaret` из `shared/lib/pin.ts:132-147`; `digitsBeforeCaret` считает цифры через `/\D/g`, без `normalizePin`; экспорт через `shared/lib/index.ts` (из блока `./pin` их убрать).
- `frontend/src/shared/ui/phone-input.tsx` (новый) — `InputGroup` с неизменяемым аддоном `+996`, в поле — `(XXX) XX-XX-XX`, `type="tel"`, `inputMode="tel"`, каретка держится на той же цифре; API `value`/`onChange(formatted)`; экспорт в `shared/ui/index.ts`.
- Замена ручного `formatKgPhoneInput` на `PhoneInput`: `features/login/ui/login-form.tsx`, `features/submit-account/ui/submit-account-form.tsx`, `features/add-account/ui/add-account-form.tsx`, `features/edit-account/ui/edit-account-row.tsx:478`, `features/edit-my-profile/ui/edit-my-profile-dialog.tsx:297`, `features/submit-cv/ui/section-data.tsx:216`.
- `frontend/src/features/login/ui/login-form.tsx` — поле «Телефон», `autoComplete="username"`, кнопка активна при `isValidKgPhone && password`, отправка `{ phone: normalizeKgPhone(value), password }`.
- `frontend/src/entities/session` — тип `LoginPayload` (`phone`) и `session-api.ts`.
- `frontend/src/shared/i18n/locales/{ru,ky}.json` — `login.pin`/`login.pinPlaceholder` → `login.phone`; `login.wrongCredentials` «Неверный номер или пароль.» (ky — без «ЖИН»); новый `login.tooManyAttempts` («Слишком много попыток входа. Попробуйте через 15 минут.» + перевод). Форма на 429 показывает `t('login.tooManyAttempts')`, а не текст сервера: серверная строка только русская, а новый текст интерфейса по правилу CLAUDE.md — ключом в оба каталога.
- `frontend/e2e/smoke.spec.ts` — ищет поле «Телефон».

**Acceptance criteria:**
- [ ] `POST /api/auth/login {phone:"+996 (509) 31-13-22", password}` → 200 для единственной активной карточки с этим номером.
- [ ] Номер двух активных карточек, номер только у выключенной карточки, неизвестный номер, неверный пароль → одинаковый 401 с одним текстом.
- [ ] 11-я неудачная попытка по одному номеру за 15 минут → 429; другой номер не задет; успешный вход сбрасывает счётчик.
- [ ] Создание/правка/включение карточки с номером другого действующего сотрудника → 409; правка прочих полей карточки-дубликата не падает.
- [ ] Поле входа: `+996` стоит сразу и не стирается, ввод `509311322` показывает `(509) 31-13-22`, десятая цифра не появляется (в том числе у номера `996123456` — он остаётся `(996) 12-34-56`), правка середины номера не уводит каретку в конец, вставка `+996509311322` и `0509311322` даёт тот же вид.
- [ ] 429 в форме входа показывается текстом `login.tooManyAttempts` на обоих языках.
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
- Unit (Jest, дополнительно): `login-attempt-limiter.spec.ts` — истёкшие записи вычищаются.
- Unit (Vitest): `phone.test.ts` (новый формат, вставка 12/10 цифр, десятая цифра у `996…` не срезает код, черновик в старом виде), `masked-input.test.ts`, `phone-input.test.tsx` (аддон, каретка, лимит 9 цифр), `login-form.test.tsx` (payload `phone`, блокировка кнопки, 401 → `wrongCredentials`, 429 → `tooManyAttempts`), обновить под новый вид `edit-account-row.test.tsx:91`, `submit-cv/model/schema.test.ts:22`, `submit-cv/ui/submit-cv-draft.test.tsx:203`, `shared/ui/whatsapp-link.test.tsx`.
- Manual: локальный вход в браузере по номеру тестовой карточки (`control_like_test`), 401/429 видны в форме.

---

## Phase 2: ПИН сотрудника удалён, дата рождения — отдельное поле

**Estimate:** 2–2.5 часа

**What changes:**
- `backend/src/migrations/1793400000000-RemoveEmployeePin.ts` (метка позже Instagram-миграции `1793300000000` из соседней ветки):
  - `up`: (1) выбрать `account` и `account_submission`, где `birthDate IS NULL` и `pin ~ '^[12][0-9]{13}$'`; разобрать дату в TS копией правила `parsePin` внутри файла миграции (не импортом — модуль удаляется), проставить `birthDate` только реальным датам ≥1900 и не в будущем; существующие `birthDate` не перезаписываются; (2) `ALTER TABLE "account" DROP CONSTRAINT "UQ_account_pin"`, `DROP COLUMN "pin"`; (3) `ALTER TABLE "account_submission" DROP COLUMN "pin"`; (4) `CREATE INDEX "IDX_account_phone_active" ON "account" ("phone") WHERE "isActive"`.
  - **Единственный экспорт файла — класс миграции.** Правило разбора — `public static birthDateOfLegacyPin(pin: string, today: Date): string | null` внутри класса, а не отдельная `export function`: TypeORM (`DirectoryExportedClassesLoader`) берёт из файлов по маске `migrations/*.{ts,js}` (`config/typeorm.config.ts:23`) **каждую** экспортированную функцию как миграцию и падает на «migration name is wrong» — это уронило бы `registration.sql.spec.ts` (он гоняет `runMigrations()`), CI и старт контейнера на проде. По той же причине спека миграции лежит НЕ в `src/migrations/` (маска нерекурсивная, но файл в самой папке подхватился бы CLI на ts-node): `backend/src/accounts/remove-employee-pin.migration.spec.ts`, импортирует класс — как `config-options/subdivision-hierarchy.sql.spec.ts`.
  - `down`: `DROP INDEX`, вернуть обе колонки `varchar NULL` и `UQ_account_pin`. Значения ПИНов не восстанавливаются — это сказано в комментарии миграции.
- `backend/src/accounts/entities/account.entity.ts` — убрать `pin`; `@Index('IDX_account_phone_active', ['phone'], { where: '"isActive"' })`; комментарий у `phone`: ключ входа.
- `backend/src/submissions/entities/account-submission.entity.ts:44` — убрать `pin`.
- `backend/src/common/birth-date.validator.ts` (новый) — `@IsBirthDate()`: реальная ISO-дата (`isRealIsoDate`), не раньше 1900-01-01, не позже `todayIsoInAppZone()`. Применить в `CreateSubmissionDto` (обязательно), `CreateAccountDto`, `UpdateAccountDto`, `UpdateMyProfileDto`, `CompleteSetupDto` (необязательно) вместо голого `@Matches(BIRTH_DATE_REGEX)`.
- DTO: убрать `pin` из `create-account`, `update-account`, `update-my-profile`, `complete-setup`, `create-submission` (+ `birthDate` в заявке).
- `backend/src/accounts/accounts.service.ts` — удалить `findByPin`, `findLoginUsernameByPin`, `setPin`, `assertPinIsFree`, импорт `birthDateFromPin`, ветку `pin` в `create`/`update`/`updateMyProfile` (дата рождения пишется только из `dto.birthDate`); `ensureLogin` (`:147`) — без условия: телефон есть у каждой карточки, значит логин нужен каждой (иначе новым сотрудникам без Telegram нельзя назначить роль до первого входа); `findAllWithRoles` без параметра `withPin`.
- `backend/src/accounts/accounts.controller.ts` — `findAll` без `managesAccounts`, комментарии про ПИН убрать.
- `backend/src/auth/auth.service.ts` / `auth.types.ts` / `auth.controller.ts` — убрать `mustSetPin`, `isGenuinePin`, разбор ПИНа в `completeSetup` (`:141-150`); `birthDate` из DTO.
- `backend/src/submissions/submissions.service.ts` — `birthDate: dto.birthDate` в `requestCode` (`:167-169`) и `create` (`:191-192`); `requestCode` ищет переиспользуемую строку `awaiting_code` по `whatsapp`, а не по `pin` (`:145`, ключ кулдауна); дубль заявки по номеру в `assertNotAlreadyApplied` (`:441-460`): `ALREADY_REGISTERED`, если номер у действующей карточки (новый `accounts.hasActiveWithPhone(phone)` — здесь достаточно ≥1 совпадения, в отличие от входа), `ALREADY_SUBMITTED` — если `whatsapp` в `awaiting_telegram`/`pending`; в `approve` (`:334`) не передавать `pin`; `buildApprovedMessage` (`:97-115`) вместо «ПИН: …» пишет «Вход по номеру: +996 (XXX) XX-XX-XX» (форматтер номера для бэкенда — в `common/phone.constants.ts`); комментарии `:56`, `:366`, `:435-440` — про номер.
- `backend/src/submissions/submissions.service.ts` `linkTelegram` (`:242`) + `telegram-commands.service.ts:296-310` — номер из «поделиться контактом» перезаписывает `whatsapp` и становится телефоном карточки, то есть **ключом входа**. Номер не `+996XXXXXXXXX` (иностранная SIM) → заявка остаётся `awaiting_telegram`, бот отвечает явно: «Подтвердить заявку можно только с кыргызского номера +996… — с ним вы будете входить в систему». Иначе одобренный человек получит карточку с номером, который в маску входа не вводится, и не войдёт вовсе (раньше его выручал ПИН). Тест — в `submissions.service.spec.ts` и `telegram-commands.service.spec.ts`.
- `backend/src/telegram/password-command.ts:53` — «по номеру телефона».
- `backend/src/common/pin.constants.ts` / `pin.validator.ts` в этой фазе ещё живы — их импортируют DTO контрактов (`contracts/dto/create-contract.dto.ts:5-6`, `update-contract.dto.ts:5-6`). Из сотрудничьих мест убираются все импорты; `birthDateFromPin` и `isGenuinePin` удаляются из модуля уже здесь (у контрактов их нет). Файлы модуля целиком удаляются в Phase 3 — иначе сборка после Phase 2 красная.
- Комментарии с ПИНом сотрудника: `users.service.ts:249,257,440`, `org/org.sql.ts:42`, `org/dto/org-node.dto.ts:12`, `org/position-resolver.ts:95`, `common/iso-date.constants.ts:19`, `accounts/entities/account.entity.ts:43`, `accounts/accounts.controller.ts:64-69,155`, `auth/auth.controller.ts:59-60`, `auth/auth.types.ts:42-50`, `submissions/submissions.controller.ts:66`, `auth/permissions.spec.ts:66,70`; `org/position-resolver.spec.ts:139-143` — пример «чужого» ограничения заменить с `UQ_account_pin` на живое (`UQ_account_username` или любое не-`ONE_HOLDER_PER_POSITION`).
- Frontend: из `shared/lib/pin.ts` в этой фазе убираются `birthDateFromPin`, `isGenuinePin`, `formatPinForDisplay` и их экспорты в `shared/lib/index.ts` (сотрудничьи потребители исчезают); сам файл с тестом удаляется в Phase 3 вместе с последним потребителем — `contract-form-dialog.tsx`.
- `features/submit-account/ui/submit-account-form.tsx` — поле ПИН → `DatePicker` «Дата рождения» (обязательное, будущая дата запрещена); `entities/submission/model/types.ts` — `birthDate` вместо `pin`.
- `features/account-setup/ui/account-setup-dialog.tsx` + `model/setup-draft.ts` — без `needsPin`/ПИН-поля; окно открывается при `mustChangePassword` или непустом `missingProfile`; дата рождения спрашивается, когда её нет (`asksBirthDate = missing.includes('birthDate')`); заголовок/описание по двум оставшимся случаям; неотменяемо только при временном пароле.
- `entities/session/model/types.ts`, `session-api.ts`, `mutations.ts` — без `mustSetPin`/`pin`.
- Удалить ПИН из `features/add-account`, `features/edit-account` (вместе с подсказкой «Временный ПИН»), `features/edit-my-profile`, `features/account-details` (`:195-197`), `pages/about-me/ui/profile-card.tsx:56-57`, `entities/account/model/types.ts`, комментарии `entities/account/*` (`api/accounts-api.ts:14`, `model/queries.ts:11`, `lib/birthdays.test.ts:14`), `widgets/app-sidebar/ui/sidebar-content.tsx:48`.
- Места, которых без правки не соберёт `tsc -b` (он проверяет и тесты — `tsconfig.app.json` включает весь `src`): `widgets/accounts-table/ui/accounts-table.tsx:81` (`account.pin` в строке поиска), `features/enable-web-push/ui/web-push-prompt.tsx:19` (`user.mustSetPin` — остаётся `mustChangePassword || missingProfile.length > 0`), `widgets/submissions-review/ui/submissions-review.tsx:224-226` (поле ПИН в карточке заявки; дата рождения там уже выводится), `shared/lib/test-utils.tsx:30,42` (`mustSetPin`).
- Фикстуры тестов с `pin`/`mustSetPin` (ts-jest и `tsc -b` падают на лишнем поле): backend — `birthdays/birthday-notifications.service.spec.ts:65`, `fund/fund-collection.service.spec.ts:76`, `users/users.service.spec.ts:347` (комментарий); frontend — `features/delete-account/ui/delete-account-button.test.tsx`, `features/filter-accounts/model/filters.test.ts`, `features/manage-users/ui/account-role-select.test.tsx`, `pages/about-me/ui/about-me-page.test.tsx`, `pages/calendar/ui/calendar-page.test.tsx`, `widgets/fund-status/ui/fund-panel.test.tsx`, `widgets/submissions-review/ui/submissions-review.test.tsx`, `features/enable-web-push/ui/web-push-prompt.test.tsx`, `edit-account-row.test.tsx:64,120,165-189`.
- i18n `ru`/`ky`: удалить `profile.pin`, `accounts.vremennyyPinSotrudnikZamenit`, `setup.pinCifr`; `register.alreadyRegisteredHint` — «Аккаунт с вашим номером телефона…» (ky — без «ЖИН»). `fields.pin`/`fields.pinPlaceholder` удаляются в Phase 3 вместе с формой контракта.
- `frontend/e2e/accounts-filters.spec.ts`, `calendar.spec.ts`, `fund.spec.ts`, `language.spec.ts`, `pagination-select.spec.ts`, `profile-instagram.spec.ts` — убрать `pin`/`mustSetPin` из фикстур и комментарии о входе.
- `scripts/dev-seed-cabinets.sql:57-62` — убрать `UPDATE … pin`; `scripts/export-logins.py` — удалить (рассылал временные ПИНы, их больше нет).
- Документация: `CLAUDE.md:233` (критичный flow «Вход»), `STRUCTURE.md` (login.dto, auth.controller/service, account.entity, submissions), `docs/ARCHITECTURE.md:33-63`, `docs/ONBOARDING.md:124-128`, `docs/REGISTRATION.md:5`, `docs/ROLES.md:83`, `.claude/skills/run-app/SKILL.md:81-90`, новая запись в `MEMORY.md` (что удалено, почему вход по телефону, fail-closed по дублям, pre-deploy проверка). Исторические записи (`MEMORY.md` прошлых дат, `docs/superpowers/specs/*`, `PROGRESS.md`, `WEB_PUSH.md`) не переписываются.

**Acceptance criteria:**
- [ ] `git grep -n -i -w -E "pin|pins|ПИН|ПИНа|ПИНу|ПИНом|ЖИН|ЖИНиңиз|mustSetPin|birthDateFromPin|isGenuinePin|needsPin|findByPin|setPin"` в `backend/src`, `frontend/src`, `frontend/e2e`, `scripts`, живых документах находит только исторические миграции, новую миграцию и ещё не тронутые контракты (`contracts/*`, `common/pin.*`, `shared/lib/pin.ts`, `manage-contracts`, `contracts-table`, `employment-contract`) — их закрывает Phase 3. (`-w` обязателен: `\b` в `git grep -E` на macOS не работает и молча пропускает `account.pin`; «ЖИН» — кыргызский каталог; ложные «spinner/pinned/MapPin/pinToBottom» отсеять глазами.)
- [ ] Миграция на `control_like_test`: `migration:run` → `migration:revert` → `migration:run` без ошибок; после `up` нет колонок `pin` в `account`/`account_submission`, есть `IDX_account_phone_active`; пустой `birthDate` при настоящем ПИНе заполнен, заполненный не изменён.
- [ ] `/register`: поле «Дата рождения» обязательно, будущая дата и 1899 год → 400 с сервера; повтор с номером действующего сотрудника → экран «Вы уже зарегистрированы».
- [ ] Мастер первого входа не показывает ПИН; при отсутствующей дате рождения показывает выбор даты; `/auth/me` не содержит `mustSetPin`.
- [ ] Карточка, профиль, таблица, детали, «Обо мне» — без ПИНа; дата рождения редактируется как раньше.
- [ ] Сообщение бота об одобрении и `/password` не упоминают ПИН.
- [ ] Новая карточка без Telegram сразу получает логин (роль можно назначить до первого входа).
- [ ] Подтверждение заявки контактом с не-кыргызским номером отклоняется ботом с понятным текстом, заявка остаётся `awaiting_telegram`; повторная подача с номером из `awaiting_code` переиспользует ту же строку (кулдаун работает).
- [ ] Тесты написаны и проходят; lint / build зелёные.

**Implementation outline:**
1. Миграция + сущности; прогон run/revert/run на `control_like_test`.
2. `IsBirthDate` + DTO; сервисы accounts/auth/submissions (включая `requestCode` и `linkTelegram`); бот; из `common/pin.*` убрать `birthDateFromPin`/`isGenuinePin` (файлы удаляет Phase 3).
3. Frontend: регистрация, мастер, админские формы и просмотр, типы, i18n, e2e-фикстуры.
4. Скрипты, документация, `MEMORY.md`.
5. Гейты, grep из критериев, self-review.

**Test strategy:**
- Unit (Jest): `accounts/remove-employee-pin.migration.spec.ts` на правило разбора (настоящая дата, 31.02, 1899, будущее, `00…` не трогается) — через `RemoveEmployeePin1793400000000.birthDateOfLegacyPin`, без отдельного экспорта из файла миграции; `birth-date.validator.spec.ts`; `accounts.service.spec.ts` (нет pin-веток, `ensureLogin` без Telegram, `birthDate` из DTO); `auth.service.spec.ts` (`completeSetup` без ПИНа, `toSessionUser` без `mustSetPin`); `submissions.service.spec.ts` (`birthDate`, дубли по номеру, текст одобрения); `create-submission.dto.spec.ts`; `password-command` спека; `registration.sql.spec.ts` (PostgreSQL, гоняет все миграции) — фикстуры на `birthDate`.
- Unit (Vitest): `submit-account-form.test.tsx`, `register-page.test.tsx`, `account-setup-dialog.test.tsx` (окно без ПИНа, дата рождения, отмена только без временного пароля), `account-details-dialog.test.tsx`, `accounts-page.test.tsx`, `edit-account-row.test.tsx`, `locales.test.ts` (паритет ru/ky).
- Manual: на `control_like_test` пройти регистрацию → одобрение → вход по номеру → мастер с датой рождения.

---

## Phase 3: ПИН из срочных контрактов и удаление модуля ПИНа (обязательна — решение пользователя 1 = B)

**Estimate:** 1–1.5 часа

**Что исчезает для пользователя:** поле «ПИН» в форме нового/правки контракта; колонка «ПИН» и метка «нет ПИН» в таблице `/contracts`; поиск по ПИНу в таблице (строка поиска ищет по ФИО, району, должности, номеру договора); ПИН в списке «не хватает данных» перед продлением; отказ сервера «сроки контрактов этого человека пересекаются» — его больше нет, два контракта с пересекающимися сроками сохраняются оба (единственным ключом человека был ПИН; ФИО в кадровом списке сокращены, сверять по ним нельзя).

**What changes:**
- `backend/src/migrations/1793410000000-RemoveContractPin.ts` — `up`: `DROP INDEX "employment_contract_pin_idx"` (имя из `1785300000000-ContractStandalone.ts:53`), `ALTER TABLE "employment_contract" DROP COLUMN "pin"`; `down`: `ADD COLUMN "pin" VARCHAR` + `CREATE INDEX "employment_contract_pin_idx" ON "employment_contract" ("pin")`, значения не восстанавливаются (комментарий в миграции). Единственный экспорт — класс.
- `contracts/entities/employment-contract.entity.ts:23-25,43-48` — колонка `pin` с `@Index()` и комментарии.
- `contracts/dto/create-contract.dto.ts:5-6,23-36`, `update-contract.dto.ts:5-6,28-31` — поле `pin` и импорты; `extend-contract.dto.ts:12` — комментарий.
- `contracts/contracts.constants.ts:43,53` — `CONTRACT_REQUIRED_FIELDS` без `pin` (продление проверяет оставшиеся поля).
- `contracts/contracts.service.ts`: `ContractView.pin` (`:46`) и `pin: row.pin` в представлении (`:330`); в `create` (`:94-110`), `update` (`:143-155`), `extend` (`:220-227`) — вызовы `lockPin`/`contractsWithPin`/`assertNoOverlap`; методы `lockPin` (`:282-298`), `contractsWithPin` (`:300-313`), `assertNoOverlap` (`:373…`) удаляются целиком. Транзакции в `update`/`extend` остаются (там же пишется история продлений).
- Удаляются файлы `backend/src/common/pin.constants.ts`, `pin.constants.spec.ts`, `pin.validator.ts`, `pin.validator.spec.ts` — после этой фазы у них нет ни одного импорта.
- Frontend: `features/manage-contracts/ui/contract-form-dialog.tsx:18-22,74-76,167-180` (поле, валидация, `pinValid` в условии кнопки, payload); `extend-contract-dialog.tsx:66` (комментарий); `widgets/contracts-table/ui/contracts-table.tsx:58` (строка поиска), `:229` (заголовок), `:274` (ячейка); `entities/employment-contract/lib/contract-completeness.ts:12,21`; `entities/employment-contract/model/types.ts:26,29,47,57,68`.
- Удаляются `frontend/src/shared/lib/pin.ts` и `pin.test.ts`, весь блок `./pin` в `shared/lib/index.ts`.
- i18n `ru`/`ky`: удалить `fields.pin`, `fields.pinPlaceholder`, `contracts.noPin`; `contracts.searchPlaceholder` без «ПИН»/«ЖИН».
- Тесты: `contracts.service.spec.ts` (кейсы пересечений и замка удаляются, добавляется «пересекающиеся сроки сохраняются оба»), `contract-notifications.service.spec.ts:75` (фикстура), `contract-form-dialog.test.tsx`, `contracts-table.test.tsx:20,63-98` (сообщение «Сначала заполните район…»), `extend-contract-dialog.test.tsx:66-73`, `contracts-page.test.tsx`, `shared/ui/searchable-select.test.tsx:99` (переименовать тест — пример с ПИНом).
- `MEMORY.md`/`STRUCTURE.md:601,676` — контракты без ПИНа, проверки пересечений больше нет.

**Acceptance criteria:**
- [ ] Контракт создаётся, правится и продлевается без ПИНа; колонки ПИН в таблице нет; поиск по таблице работает без ПИНа.
- [ ] Два контракта с пересекающимися сроками сохраняются без 409/400.
- [ ] Миграция run/revert/run на `control_like_test`; после `up` нет `employment_contract.pin` и `employment_contract_pin_idx`.
- [ ] grep из критериев Phase 2 по `backend/src`, `frontend/src`, `frontend/e2e`, `scripts`, живым документам находит только исторические миграции и две новые; файлов `common/pin.*` и `shared/lib/pin*` нет.
- [ ] Тесты обновлены и проходят; lint / build зелёные.

**Implementation outline:** миграция + сущность → DTO/константы/сервис без пересечений → удаление `common/pin.*` → фронт (форма, таблица, completeness, типы) → удаление `shared/lib/pin.ts` → i18n → тесты → документация → гейты и grep.

**Test strategy:** Jest `contracts.service.spec.ts` (создание без ПИНа, пересечения больше не отвергаются, продление требует оставшиеся поля); Vitest — форма, таблица (поиск), продление; `locales.test.ts` (паритет ru/ky); ручная проверка `/contracts`.

---

## Гейты (после каждой фазы, вывод читать целиком, без `| tail`)

- backend: `npm run lint`, `REDIS_URL=redis://localhost:6379 npm run test`, `npm run build`
- frontend: `npm run lint`, `npm run test`, `npm run build`
- миграции (фазы 2–3): `DB_DATABASE=control_like_test npm run migration:run && … migration:revert && … migration:run`

**Перед merge в `main` (автовыкатка, миграции применяются при старте контейнера):** попросить пользователя выполнить на проде только чтение:
`SELECT phone, count(*) FROM account WHERE "isActive" GROUP BY phone HAVING count(*) > 1;` и
`SELECT count(*) FROM account WHERE "isActive" AND phone = '+996000000000';` и
`SELECT id, "fullName", phone FROM account WHERE "isActive" AND phone !~ '^\+996[0-9]{9}$';` — найденные номера (дубли, заглушка, не кыргызский формат) войти не смогут, пока кадровик их не исправит в карточке. Миграция на них не падает намеренно.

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
| 16 | TypeORM грузит каждую экспортированную функцию файла миграции как миграцию | `config/typeorm.config.ts:23`, `node_modules/typeorm/util/DirectoryExportedClassesLoader.js:26`, `MigrationExecutor.js:434` | ✅ |
| 17 | Номер из Telegram-контакта без проверки формата становится телефоном заявки, а затем карточки | `submissions.service.ts:242,331` | ✅ |
| 18 | Индекс ПИНа контрактов — `employment_contract_pin_idx` | `1785300000000-ContractStandalone.ts:53` | ✅ |
| 19 | Pending-миграции TypeORM выбираются по имени, не по порядку меток — соседние `1793300000000`/`1793500000000` в любом порядке merge не мешают | `MigrationExecutor.js:152-160` | ✅ |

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

- Подтверждение первого входа через Telegram/SMS (решение пользователя 3 — вне рамок, см. Risks).
- Новый ключ пересечения контрактов (ФИО + дата рождения) — отдельная задача, если понадобится.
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
- **Пароль `123456` у тех, кто ни разу не входил** (решение пользователя: вне рамок). Зная номер коллеги, можно войти первым и сменить пароль. Так было и с временным ПИНом (`00`+номер), регрессии нет; но номер виден шире, чем был виден ПИН (`accounts.view`), и после этой задачи логин заводится каждой карточке при записи. Закрывается отдельной задачей — первый вход только после подтверждения через бота.
- **Пересечение сроков контрактов больше не проверяется** (решение пользователя 1 = B) → два договора одного человека на один период система примет; контроль — на кадровике.
- Заявитель с иностранным номером в Telegram не сможет подтвердить заявку (отказ бота с объяснением) — это осознанно: такой номер не ввести в маску входа.
- Уникального индекса на телефон нет (решение пользователя 2) → гонка двух одновременных записей одного номера возможна; вход при этом fail-closed, дубль виден в SELECT до merge.

---

## Golden Rule compliance

- ✅ Каждая фаза production-ready: Phase 1 — рабочий вход по телефону при живой колонке ПИНа; Phase 2 — ПИН сотрудника удалён (модуль ПИНа ещё обслуживает контракты, сборка зелёная); Phase 3 — ПИН контрактов и весь модуль ПИНа удалены. В `main` вливаются все три фазы вместе.
- ✅ Нет stub/MVP/placeholder паттернов
- ✅ Vertical slices: миграция живёт в той же фазе, что код, который её использует
- ✅ Тесты внутри каждой фазы
- ✅ Claude-scale эстимация (часы)
```

---

## Assumption Register (новые проверки iter2)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| A1 | Полный список совпадений `git grep -i -w -E 'pin|pins|ПИН…|ЖИН…'` + `parsePin/birthDateFromPin/isValidPin/pinProblem/formatPinInput/asksBirthDate/mustSetPin` по backend/src, frontend/src, frontend/e2e, scripts, живым докам покрыт шагами плана | `git grep -l` по origin/main, сверка файл-в-файл | ✅ (кроме трёх англ. ложных срабатываний — M2) |
| A2 | Совпадения с `_pin`/`Pin` в идентификаторах вне списка | case-sensitive scan | ✅ только `searchable-select.test.tsx:99` — уже в Phase 3 |
| A3 | `frontend/src/shared/lib/pin.test.ts` тестирует `caretAfterDigits`/`digitsBeforeCaret` из `./pin` | pin.test.ts:3-4,53-86 | ⚠ не покрыто Phase 1 → C1 |
| A4 | `pin.constants.spec.ts` и `pin.test.ts` импортируют `birthDateFromPin` | spec:1,15-24,41; test:8,100-105,124,133-135 | ⚠ не покрыто Phase 2 → C2 |
| A5 | `registration.sql.spec.ts` стабит AccountsService `findByPin` через `accountRepo.findOneBy({ pin })`, телефон фиксированный `+996509311322` | spec:60,73-80 | ⚠ → C3 |
| A6 | `ConflictException`, `EntityManager`, `effectiveEndOf`, `rangesOverlap` в contracts.service.ts используются только удаляемым кодом | contracts.service.ts:3,8,13-14,293,378-385 | ⚠ → C4 |
| A7 | backend ESLint = `recommendedTypeChecked` (no-unused-vars = error) | backend/eslint.config.mjs | ✅ |
| A8 | `rangesOverlap` больше нигде не используется | git grep | ✅ (только contract-status.spec.ts) |
| A9 | `validateCredentials` → `resolveLogin` → `ensureLoginUser` → bcrypt | auth.service.ts:49-89 | ✅ |
| A10 | Проект передаёт время параметром метода `now = new Date()` | accounts.service.ts `issueTelegramLinkToken`, contracts.service.ts `create(…, now)` | ✅ |
| A11 | Форма входа, smoke и `edit-account-row.test.tsx:91` находят поле телефона по `<Label htmlFor>` | login-form.tsx:42-44, smoke.spec.ts:9 | ✅ → M1 |
| A12 | `DatePicker`, `isRealIsoDate`, `todayIsoInAppZone`, `normalizePhone`, `KYRGYZSTAN_PHONE_REGEX`, `normalizeTelegramPhone` существуют | shared/ui/date-picker.tsx, common/*.ts | ✅ |
| A13 | Все 6 мест вызова записи карточки (`create`/`update`/`updateMyProfile`) учтены для `assertPhoneIsFree`; `completeSetup` телефон не меняет | git grep | ✅ |
| A14 | После 1785800000000 у всех старых карточек был ПИН → безусловный `ensureLogin` не меняет поведение для них | миграция + accounts.service.ts:147 | ✅ |
| A15 | Исторические миграции, читающие `pin` (1786500000000), отрабатывают до новой миграции | порядок меток | ✅ |

---

## Findings by Dimension

### D2. Cross-Component Pipeline / D11. Output Verification

#### C1. Phase 1 ломает `pin.test.ts` переносом каретных хелперов
- **Where:** Phase 1, `masked-input.ts`.
- **Problem:** `frontend/src/shared/lib/pin.test.ts` импортирует `caretAfterDigits`, `digitsBeforeCaret` из `./pin` (строки 3-4) и содержит `describe('caret helpers')` (53-86). После переноса — ошибка `tsc -b` (тесты входят в `tsconfig.app.json`) и падение Vitest. План создаёт `masked-input.test.ts`, но не убирает старые кейсы. Round-trip-тест (77-85) использует `formatPinInput`, который живёт до Phase 3.
- **Applied:** Yes — в Phase 1 добавлено: блок `caret helpers` переезжает в `masked-input.test.ts`, round-trip переписывается на `formatKgPhoneInput`, из `pin.test.ts` импорт и блок удаляются.

#### C2. Phase 2 ломает `pin.constants.spec.ts` и `pin.test.ts` удалением `birthDateFromPin`
- **Where:** Phase 2, пункты про `common/pin.*` и `shared/lib/pin.ts`.
- **Problem:** `backend/src/common/pin.constants.spec.ts` импортирует `birthDateFromPin` (стр. 1, кейсы 15-24, 41); `frontend/src/shared/lib/pin.test.ts` — тоже (стр. 8, кейсы 100-105, 124, 133-135). Удаление функции в Phase 2 без правки спек = красный ts-jest/`tsc -b`.
- **Applied:** Yes — кейсы переписываются на `parsePin(…)` (`{ ok: true, birthDate }`), импорт `birthDateFromPin` убирается; файлы спек удаляются в Phase 3, как и запланировано.

#### C3. `registration.sql.spec.ts` после Phase 2: стаб `findByPin` не компилируется, `hasActiveWithPhone` отсутствует, фиксированный телефон
- **Where:** Phase 2, test strategy («фикстуры на birthDate»).
- **Problem:** стаб `findByPin: (pin) => accountRepo.findOneBy({ pin })` — TS-ошибка после удаления `Account.pin`; `SubmissionsService.assertNotAlreadyApplied` начнёт вызывать `accounts.hasActiveWithPhone` — в стабе его нет → TypeError. Номер `+996509311322` — тот же, что везде в примерах; если в `control_like_test` есть действующая карточка с ним (Phase 1 manual предлагает заводить тестовые карточки там), тест получит `ALREADY_REGISTERED`. Раньше уникальность обеспечивал случайный ПИН.
- **Applied:** Yes — стаб `hasActiveWithPhone: (phone) => accountRepo.existsBy({ phone, isActive: true })`, `findByPin` убран, номер случайный `+996${randomInt(100000000, 999999999)}`, в payload `birthDate` вместо `pin`.

#### C4. Phase 3 оставляет неиспользуемые импорты в contracts.service.ts → красный lint
- **Where:** Phase 3, `contracts.service.ts`.
- **Problem:** `ConflictException` (стр. 3), `EntityManager` (8), `effectiveEndOf`, `rangesOverlap` (13-14) используются только в `lockPin`/`assertNoOverlap`. ESLint `recommendedTypeChecked` → `@typescript-eslint/no-unused-vars` = error. `rangesOverlap` после этого — экспорт без потребителей (только спека).
- **Applied:** Yes — шаг на чистку импортов, удаление `rangesOverlap` из `contract-status.ts` и его `describe` в `contract-status.spec.ts`.

### D6. Failure Mode / Security

#### C5. Место проверки лимита попыток не зафиксировано → оракул существования номера; часы через DI
- **Where:** Phase 1, `auth.service.ts` и `login-attempt-limiter.ts`.
- **Problem:** формулировка «проверка лимита до `ensureLoginUser`» допускает размещение после `resolveLogin`. Тогда для неизвестного/неоднозначного номера 401 возвращается раньше лимита, и после 10 попыток известный номер отвечает 429, а неизвестный — 401: это ровно то различие, от которого защищает «одинаковый 401». Отдельно: «часы инжектируются» конструктором без токена — Nest не разрешит параметр функционального типа (`Function` в metadata) → падение старта `AuthModule` и `auth.module.spec.ts`.
- **Applied:** Yes — лимит проверяется первым шагом `validateCredentials`, до `resolveLogin`; время передаётся параметром метода `now = new Date()` (как `issueTelegramLinkToken`, `contracts.create`); тест «неизвестный номер после 10 неудач тоже 429».

---

## Missing Steps (applied)

- **M1.** `PhoneInput` пробрасывает `id`, `autoComplete`, `aria-*`, `disabled`, `autoFocus` во внутренний `<input>` — иначе `<Label htmlFor>` не связывается, падают smoke (`getByLabel('Телефон')`), `edit-account-row.test.tsx:91`, `login-form.test.tsx`.
- **M2.** grep-критерий: к ложным срабатываниям добавлены английские комментарии `instagram-login.service.ts:35`, `whatsapp.service.ts:166`, `viral-video-card.tsx:113` — иначе критерий Phase 3 «только миграции» буквально невыполним.

---

## Applied Fixes (summary)

- **[C1]** Phase 1: каретные тесты переезжают из `pin.test.ts` в `masked-input.test.ts`.
- **[C2]** Phase 2: кейсы `birthDateFromPin` в `pin.constants.spec.ts`/`pin.test.ts` → `parsePin`.
- **[C3]** Phase 2: `registration.sql.spec.ts` — стаб `hasActiveWithPhone`, случайный номер, `birthDate`.
- **[C4]** Phase 3: неиспользуемые импорты contracts.service.ts, удаление `rangesOverlap`.
- **[C5]** Phase 1: лимит — первым шагом, время параметром `now`.
- **[M1]** `PhoneInput` пробрасывает `id` и атрибуты input.
- **[M2]** Ложные срабатывания grep дополнены.

---

## Unresolved (требует решения пользователя)

Нет.

---

## Verdict Rationale

Галлюцинаций нет; согласованность фаз после переноса удаления модуля ПИНа в Phase 3 соблюдена по коду (Phase 2 не зависит от отсутствия модуля, Phase 3 не требует ничего от Phase 2 сверх описанного). Но три спеки (`pin.test.ts` дважды, `pin.constants.spec.ts`, `registration.sql.spec.ts`) и lint Phase 3 были бы красными, а лимитер допускал размещение с оракулом существования номера. Всё исправлено точечными правками.

---

## Next Action

Перечитать diff плана и запускать /ship-it.
