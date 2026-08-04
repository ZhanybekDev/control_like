# MEMORY.md — Control Like

Живой контекст проекта. Это внешняя память Claude между сессиями. Пополняется **в конце каждой задачи**, не в начале.

**Последнее обновление:** 2026-08-04

---

## Публичная анкета кандидата `/apply` + admin-страница «Анкеты» (2026-08-04)

Кандидат (не сотрудник) заполняет анкету из 7 разделов на публичной `/apply`; админ читает, фильтрует и триажит на `/cv`. Дизайн: `docs/superpowers/specs/2026-08-04-public-cv-questionnaire-design.md`, research: `.claude/research/cv-questionnaire.md`. Ветка `feature/cv-questionnaire`. **`/register` и `account_submission` не тронуты** — это отдельный поток, одобрение анкеты аккаунт НЕ создаёт.

- **Валидацию публичного POST пришлось звать руками, и это не стилистика.** Декларативный путь на этом эндпоинте молча не работает дважды: (а) глобальный `ValidationPipe` идёт **раньше** параметрических pipe'ов, поэтому pipe-парсер JSON не успевает — DTO применяется к сырой строке и валит все поля как отсутствующие; (б) у параметра кастомного декоратора **нет `metatype`**, а первый аргумент `createParamDecorator` — это `data`, а не pipe, поэтому прикреплённый `ValidationPipe` просто игнорируется. В варианте (б) публичный эндпоинт **принимал любой JSON**: лишнее поле, дубль ранга и `consent:false` проходили и записывались (поймано живым curl, не тестами). Сейчас `@CvPayload` сам делает `parseCvPayload` + `validateCvPayload` (`plainToInstance` + `validateSync` с общим `VALIDATION_PIPE_OPTIONS`), и это покрыто юнит-тестами на «лишнее поле → 400».
- **`VALIDATION_PIPE_OPTIONS` вынесены в `common/validation-pipe.options.ts`** — их читают и `main.ts`, и декоратор. Два литерала разъехались бы.
- **`select` для `cv_application` — только объектной формы.** У сущности есть колонка `shift`, а у массива есть `Array.prototype.shift`, и `FindOptionsSelect` читает его как конфликтующий ключ: массивная форма не компилируется (поймано `npm run build`, не тестами).
- **Форма хранения гибридная**: колонки — ровно то, по чему admin-список ищет/фильтрует/сортирует; всё остальное в `answers jsonb`. Правка формулировки вопроса = правка формы, не миграция. `city`/`vacancy`/`shift` — строки, не FK (picklist-семантика, как у `pssiName`).
- **Три новых категории `config_option` (`city`/`vacancy`/`shift`) сидируются ПУСТЫМИ** по требованию — заполняются на `/cv`. Следствие: пока список пуст, анкету отправить нельзя (поля обязательны). `/cv` показывает предупреждение, заглушек не придумываем.
- **Появились зависимости фронта:** `react-hook-form` 7.84 + `zod` 4.4.3 + `@hookform/resolvers` 5.7.1. Первая библиотека форм в проекте — 7 разделов, ~50 полей, 3 динамические таблицы и уникальность рангов на `useState` были бы велосипедом.
- **`shared/lib/image.ts`** — пайплайн HEIC→JPEG + даунскейл вынесен из `features/edit-account` и переиспользован анкетой.
- **Отступление от макетов, осознанное:** на скриншотах в разделе 1 красным помечены только «Город» и «Смена», а раздел 5 без ошибок. Обязательными сделаны также фамилия/имя/дата рождения/телефон/e-mail/вакансия и все 6 самооценок — резюме без имени и контакта бесполезно. Если нужно строго как на картинках — правится в `cvFormSchema` + DTO.
- **Проверено:** backend 524 теста, frontend 307, lint/build чисто с обеих сторон. Живой curl: 400 на лишнее поле / дубль ранга / `consent:false`, 201 на валидную анкету с нормализованным `+996509311322`, 401 на все admin-роуты без сессии, троттлинг 5/час срабатывает. Тестовые строки из БД удалены. **Admin-UI вживую не открывался** — локальный вход только по ПИН, из админов ПИН есть лишь у `zhanysh_dev`; браузерная проверка — отдельная сессия.

---

## Telegram-подтверждение заявки: сохраняем ТЕЛЕФОН, не @username (2026-07-26)

Раньше в web-form deep-link handshake (`/start <token>`) сервер сохранял `from.username` (Telegram @username) в `submission.telegramUsername`. Проблема: @username в Telegram опционален — у многих его нет. Теперь бот после `/start <token>` просит поделиться номером (кнопка `requestContact`), и на приход контакта завершает handshake, сохраняя **номер телефона** в `submission.whatsapp`, а `telegramUsername = null`.

- **`telegram-bot.service`**: новое состояние `pendingHandshake: Map<chatId, token>`. `/start <token>` кладёт token и шлёт кнопку «Поделиться номером» (НЕ завершает сразу). `message:contact` сперва проверяет pendingHandshake → `completeTelegramHandshake(token, chatId, contact.phone_number)`; иначе — старый bot-native flow (awaitingLogin).
- **`completeTelegramHandshake(token, chatId, phone)`** + `handshakePromptText()`. **`submissions.linkTelegram(token, chatId, phone)`** → `whatsapp = normalizeTelegramPhone(phone)` (добавляет `+` если нет), `telegramUsername = null`. На approve `account.phone = submission.whatsapp` = телефон из Telegram.
- **Scope**: изменён ТОЛЬКО web-form confirmation (что и просил юзер — «where users confirm»). Bot-native `completeRegistration` (share phone → Instagram-логин) и легаси-аккаунты с `telegramUsername` НЕ трогались — глобальное удаление @username это отдельный большой рефактор (login-derivation `telegramUsername ?? username`, @mentions, ensureLogin). Форма всё ещё собирает WhatsApp — он перезаписывается Telegram-номером при подтверждении.
- **Не проверено вживую**: локально Telegram-бот выключен (пустой токен, иначе 409 с продом). Логика покрыта unit-тестами (linkTelegram сохраняет phone+null username); реальный диалог бота нужно проверить на сервере/тест-ботом. Схема НЕ менялась (пишем в существующий `whatsapp`).
- **Проверено**: backend 365, lint/build чисто.

---

## Предложения (proposals) — app-wide кнопка + admin-ревью в «Конфигурации» (2026-07-26)

Любой авторизованный юзер оставляет предложение через плавающую кнопку «Оставить предложение» (fixed bottom-right, смонтирована в `AppLayout` → на всех авторизованных страницах). Модалка «Предложение» с одним полем «Описание» (textarea). Админ смотрит все на странице «Конфигурация» → плитка «Предложения» (модалка): описание, автор (ФИО), дата отправки, статус.

- **Бэкенд-модуль `proposals`**: таблица `proposal { id, description, status:'in_progress'(default)|'accepted'|'rejected', authorId FK user ON DELETE CASCADE, createdAt }`, миграция `1783900000000`. `POST /proposals` — любой авторизованный (`@CurrentUser` → authorId); `GET`/`PATCH :id` — `@Roles('admin')`. GET обогащает автора ФИО (join account по `telegramUsername ?? username`, как в findAssignable) — модуль импортит `forFeature([Proposal, Account])`.
- **Фронт entity `proposal`** (types/api/queries/mutations) + `PROPOSAL_STATUS_LABELS` (В работе/Принято/Отклонено). Фича `leave-proposal` (глобальная FAB + модалка с success-экраном). Фича `manage-proposals` (`ProposalsReview`) — список с цветной левой границей по статусу + `<select>` смены статуса; рендерится в модалке плитки на config-странице (плитка показывает счётчик `in_progress`).
- **`DashboardTile`/`TileMetric` вынесены в `shared/ui`** (из `pages/monitoring`) — переиспользуются config-страницей; monitoring обновил импорт. Config-страница стала плитками→модалка (по просьбе «как modal»).
- **Проверено:** backend 365, frontend 140, lint/build чисто. Live e2e (login по PIN → POST → admin GET с ФИО автора → PATCH статус) + браузер (FAB, 3 плитки, модалка ревью со статусом «Принято»).

---

## «Подразделение»/«Должность» — управляемые списки + новая страница «Конфигурация» (2026-07-26)

Поля `pssiName` («Название ПССИ» / «Подразделение») и `position` («Должность») были free-text во всех анкетах. Стали `<select>` из редактируемых списков; управление — на новой странице `/configuration` (admin-only).

- **Новый бэкенд-модуль `config-options`**: таблица `config_option { id, category:'subdivision'|'position', value, createdAt }`, unique(category,value). Миграция `1783800000000` + сид (`subdivision:'Центральный аппарат'`, `position:'Сотрудник'`) — иначе публичная регистрация (оба поля required) сломалась бы на пустом списке. `GET /config-options` **публичный** (регистрация читает списки до логина), `POST/PATCH/DELETE` — `@Roles('admin')`.
- **Picklist-семантика, не FK**: правка/удаление опции меняют только будущий выбор; аккаунты, уже сохранившие значение строкой, не трогаются. `pssiName`/`position` на account по-прежнему просто строки — бэкенд не валидирует их против списка (легаси-значения существуют; select-only обеспечивает фронт).
- **Фронт entity `config-option`**: api/queries/mutations + reused `ConfigOptionSelect` (грузит список, фильтрует по category, и **показывает текущее значение даже если его больше нет в списке** — легаси не теряется).
- **4 формы переведены на select**: регистрация (`submit-account`), admin add (`add-account`), admin edit (`edit-account-row`), self-профиль (`profile-card`).
- **Страница «Конфигурация»** (`/configuration`) — фича `manage-config-options` (`ConfigCategoryEditor`): список + add + inline-edit + delete с confirm. Пункт в сайдбаре теперь **admin-only** (`adminOnly` флаг + `useIsAdmin` фильтр).
- **Лейбл поля НЕ меняли** (осталось «Название ПССИ», не «Подразделение») — чтобы не расходиться с остальным UI; секция на config-странице названа «Подразделения (Название ПССИ)».
- **Проверено:** backend 360, frontend 136, lint/build чисто; публичный GET и 401 на admin-POST — вживую; combobox'ы в форме регистрации отрендерились с сид-опциями.

---

## Задания: выпадашка исполнителя показывает ФИО, не логин (2026-07-24)

`GET /users/assignable` отдавал `{id, username}` — в дропдауне «кому выдать» был Instagram-логин. ФИО живёт на `account.fullName`, а не на `user` (логин). Теперь эндпоинт отдаёт `{id, username, fullName}`, фронт рендерит `fullName ?? username`.

- **`UsersService` читает `Account` репозиторий напрямую** (не `AccountsService`!). `AccountsModule` импортит `UsersModule`, поэтому обратная зависимость сервисов = цикл. Решение: `UsersModule` регистрирует `TypeOrmModule.forFeature([User, Account])` (только entity/repo, не модуль — цикла нет), `findAssignable` джойнит логины с аккаунтами по `telegramUsername ?? username` (зеркало `loginUsernameFor`). Это read-only display-джойн — задокументировано в коде.
- **Fallback:** нет аккаунта/ФИО (напр. голый admin-логин) → `fullName=null` → UI показывает логин. Список сортируется по показываемому имени (`localeCompare 'ru'`).
- **Область:** только дропдаун создания задания (`create-task-dialog`). Карточки/деталка задания всё ещё показывают логин участников (берут из task-response DTO `{id, username}`) — не трогалось.
- **Проверено:** backend 352, frontend 128, lint/build чисто.

---

## Мониторинг: посты сортируются newest-first по дате публикации (2026-07-24)

Раньше список отслеживаемых постов шёл oldest→newest: бэк отдавал `lastCheckedAt DESC`, а виджет делал `.reverse()`. При «Обновить из Instagram» новые импортированные посты (у них `lastCheckedAt=null` → Postgres кладёт NULLS FIRST в DESC → наверх у бэка) после `.reverse()` падали ВНИЗ. Юзер хотел как в Instagram — новые сверху.

- **Прокси не работают, нужна реальная дата публикации.** Sync вставляет медиа Instagram newest-first (media[0]=новейший сохраняется первым), а ручное добавление — newest-last. Значит `createdAt`/`id` в любом направлении ломают один из двух потоков. Единственно верно — хранить `taken_at` Instagram и сортировать по нему.
- **Добавлена колонка `monitored_post.takenAt`** (timestamp, nullable; миграция `1783700000000`). `taken_at` (unix-секунды) берётся из `/feed/user` (sync) и `/media/{id}/info/` (ручное добавление через runCheck). Оба уже вызывались — добавлены поля в `RecentMediaItem`/`MediaMetadata` + `MediaInfoItem.taken_at`.
- **Sync бэкфиллит** `takenAt` у уже существующих постов с `takenAt=null` — старые строки постепенно встают на правильное место без ручной миграции данных.
- **Порядок:** `findAll` → `{ takenAt: {direction:'DESC', nulls:'LAST'}, createdAt:'DESC' }`. Легаси-строки без даты уходят вниз, среди них — недавно добавленные первыми. Фронт (`widgets/monitored-posts`) больше НЕ реверсит — рендерит как пришло.
- **Проверено:** backend 352 теста (capture на import + ручном add, backfill, порядок find), lint/build чисто; frontend 127 тестов, lint/build чисто.

---

## Вход сотрудников по ПИН (2026-07-24)

Сотрудник входит по 14-значному ПИН (ПИН паспорта КР) + пароль. Раньше логин `user` заводился **только** при наличии Telegram-username, и вход был по username — поэтому на проде входить могли лишь 3 админа, а ~40 сотрудников (у них ПИН, а не Telegram) не могли войти вообще. Планы+ревью: `.claude/plans/current-plan.md`, `.claude/reviews/*pin-login*` (4 прохода: 1 BLOCK → 3 APPROVE, 5 правок). Ветка `feature/pin-login` от `main`. Без миграции — колонка `account.pin` уже была.

- **Триггер провижининга логина сдвинут с «есть Telegram» на «есть Telegram ИЛИ ПИН».** `ensureLogin(account)` теперь зовёт `users.ensureLoginUser(loginUsernameFor(account))` при `telegramUsername || pin`. Метод `ensureForTelegramUsername` переименован в `ensureLoginUser` (он и так был generic — дефолтный пароль `123456` + `mustChangePassword`). Так админ, задавая ПИН (через `create`, одобрение заявки, или админ-`update`), автоматически создаёт логин без доп. проводки. Нет ПИН и нет Telegram → логина по-прежнему нет.
- **`updateMyProfile` (самоправка профиля) НЕ зовёт `ensureLogin`** — и это правильно: чтобы дойти до эндпоинта, нужна сессия, значит логин уже есть; а `loginUsernameFor` предпочитает существующий Telegram-логин.
- **`findLoginUsernameByPin` — fail-closed.** `pin` НЕ уникален, поэтому 0 или ≥2 совпадений → `null` (ПИН никогда не резолвится в произвольный аккаунт), ровно одно → `loginUsernameFor`. Это соблюдает NO FALLBACKS: явный отказ, а не подстановка.
- **Пробел в ПИН обязателен к стрипу в auth.** Регистрация хранит ПИН без пробелов (`normalizePin`), а UI учит вводить `"1234 5678 9012 34"` — но login-DTO триммит только края. Поэтому `validateCredentials` сперва `identifier.replace(/\s/g,'')`, потом `PIN_REGEX.test`. Без этого ПИН в том виде, как учит приложение, читался бы как username и давал 401.
- **Единое сообщение на все отказы.** Неизвестный/неоднозначный ПИН, неизвестный username, неверный пароль — все кидают один `UnauthorizedException('Invalid username or password')`. Тайминг-энумерация ПИН возможна (неизвестный ПИН отвечает до bcrypt) — но это **тот же паттерн**, что уже был для неизвестных username, нового класса утечки не вводится; заявлена только идентичность сообщения, не тайминг-безопасность.
- **`AuthModule` теперь импортит `AccountsModule`** (тот экспортит `AccountsService`). Цикла нет: `AuthModule` импортится только корневым `app.module.ts`, ничто из дерева `AccountsModule` его не тянет.
- **Username-вход УДАЛЁН — авторизация только по ПИН (2026-07-24, follow-up).** По требованию: `resolveLogin` больше не имеет username-ветки — не-ПИН ввод → `null` → generic 401. Форма логина «ПИН» без подсказки про админский логин, `inputMode="numeric"`, ошибка «Неверный ПИН или пароль». Проводной параметр всё ещё `username` (несёт ПИН). **Последствие: логины без ПИН заблокированы** — локально это `admin` (bare-логин без аккаунта) и `qa_nonadmin`; на проде админ-доступ держится на `zhanysh_dev`/`inter_500` (у их аккаунтов есть ПИН). Как минимум у одного админа обязан быть ПИН, иначе некому назначать ПИН остальным. **`admin`/`admin` больше не работает** — smoke-тест из скилла `run-app` (шаг с admin/admin) устарел. Проверено вживую: username-вход (admin/admin, zhanysh_dev, произвольная строка) → 401; ПИН-вход валидного аккаунта (raw и spaced) → 200, неверный пароль → 401 (сид через psql, затем очистка).
- **`AuthModule → AccountsModule` — DI-граф проверен рантайм-тестом.** Code-review (iter1) поймал, что новое ребро модуля с blast radius «весь API не поднимется» не бутается ни одним прогнанным тестом: unit-тесты мокают сервисы, а полный `AppModule` не поднять — `app.module` тянет `whatsapp.module` → `baileys`, а он **ESM-only и падает на дефолтном Jest-трансформе** (`SyntaxError: Cannot use import statement outside a module`). Это **pre-existing** ограничение: `test/app.e2e-spec.ts` не запускается в этом окружении независимо от наших правок. Обход: `auth.module.spec.ts` бутает **подграф** AuthModule (Auth→Accounts/Users + Instagram/Settings, все без whatsapp) с замоканными репозиториями и env-конфигом — `.compile()` инстанцирует весь граф, значит его успех = граф резолвится без цикла. Лежит в `src/`, поэтому гоняется обычным `npm run test`.
- **Проверено:** backend 348 тестов (incl. AuthModule wiring; auth-спеки переписаны под PIN-only) + lint/build чисто; frontend 125 тестов + lint/build чисто. Живой прогон на проде (задать ПИН тестовому аккаунту, войти по ПИН+`123456`, форс-смена, проверить админа и spaced-ПИН) — за человеком.

---

## Автовход в Instagram по логину и паролю (2026-07-22)

Логин/пароль/TOTP-семя хранятся в бэкенде, сервер сам входит в Instagram и обновляет cookie. Планы+ревью: `.claude/plans/current-plan.md`, `.claude/research/instagram-auto-login.md`, `.claude/reviews/*instagram-auto-login*` (6 проходов ревью, 46 правок). Ветка `feature/instagram-auto-login` (стек поверх `feature/task-board` — оттуда берётся `common/validation.ts`).

- **Ключ шифрования читается ЛЕНИВО**, в момент работы с секретом, а не в конструкторе. `deploy.sh` не пишет серверный `.env`, поэтому `getOrThrow` на старте уронил бы контейнер в краш-луп при первом же деплое. Сейчас: приложение стартует, все остальные роуты живут, а роуты учётных данных падают с 503, называя `INSTAGRAM_CRED_KEY`. **Проверено вживую** — сначала положил ключ только в корневой `.env` (его читает compose), а локальный бэкенд читает `backend/.env`, и получил ровно этот 503.
- **`enc_password` — настоящий `crypto_box_seal`.** `tweetnacl` не умеет sealed box (нужен BLAKE2b-24 для вывода nonce), поэтому `libsodium-wrappers`. Тест открывает печать локально сгенерированной парой ключей и расшифровывает пароль обратно — иначе «работает» нельзя отличить от `nacl.box` с выдуманным nonce.
- **otplib: взят v12, не v13.** v13 тянет ESM-only `@scure/base`, который Jest резолвит в исходники и падает. Отдельно: **otplib не валидирует seed** — генерирует код из чего угодно, включая `"!!!"` и пустую строку, поэтому кривое семя ловится только отказом Instagram (сообщение указывает на семя и часы сервера).
- **Отпечаток устройства вынесен в `instagram/device.constants.ts`** и импортируется и сервисом, и логином. Копия UA в двух файлах разъехалась бы при первом же обновлении — а на стабильности отпечатка держится вся защита от `checkpoint_required`. Логин шлёт сохранённые device-cookie, но НИКОГДА мёртвый `sessionid` и `X-IG-WWW-Claim`.
- **Троттлинг Instagram приходит как HTTP 200** с текстом «Please wait a few minutes», а не 429. Прочитать это как «неверный пароль» — отправить админа менять рабочие учётные данные. `user:false` проверяется ДО `authenticated:false` (Instagram шлёт оба ключа для несуществующего логина), а всё неопознанное — `unknown_response` со статусом, без подгонки к соседней причине.
- **Харвест берёт cookie из накопленного jar**, а не только из ответа логина: `csrftoken` ставится шагом `device` и не переприсылается логином, который его не менял. Иначе успешный вход падал бы как `harvest_failed` — и только на живом Instagram, потому что в тестах со «полными» ответами всё зелёное.
- **SSE через nginx требует отдельного `location`** (`proxy_buffering off`, `proxy_read_timeout 300s`): дефолты собрали бы чеклист в один кусок и рвали поток на 60с. Vite-прокси в деве стримит без настройки, поэтому баг проявился бы только в проде.
- **`GET /cookies` закрыт `@Roles('admin')`** — до этого любой авторизованный пользователь читал рабочий `sessionid` открытым текстом. Диалог подключения смонтирован глобально и открывается обработчиком ошибки, доступным не-админу, поэтому он теперь объясняет ситуацию вместо 403.
- **Гонка, найденная тестом:** `start()` и `fail()` писали одни и те же три ключа гварда fire-and-forget, и более ранняя запись могла лечь последней, стирая checkpoint-блок. Записи сериализованы в цепочку, и попытка не считается завершённой, пока гвард не сохранён.
- **Проверено вживую (реальный Instagram):** вход прошёл все семь шагов и вернул `@ssi.gp.bot`; cookie сохранены; повторный `POST /login` во время работы → 409; не-админ получает 403 на `/login` и на SSE-поток; SSE отдаёт шаги по одному с реплеем для позднего подписчика.

### ⚠️ Известная проблема, блокирующая самовосстановление

**`checkConnection()` не умеет отличать живую сессию от мёртвой.** Проба бьёт в `/api/v1/users/{ds_user_id}/info/`, а этот эндпоинт отдаёт публичный профиль и **возвращает 200 с username даже при полностью мёртвом `sessionid`** — проверено прямым curl в Instagram с мусорной сессией. Последствия:

1. Зелёный индикатор на дашборде может врать: сессия мертва, а статус `ok`.
2. **Phase 3 (самовосстановление) физически не срабатывает** — триггер завязан на `status === 'expired'`, а этот статус не наступает. Логика гварда (кулдаун, потолок отказов, sticky-блок на checkpoint, персист в `app_setting`) написана и покрыта тестами, но в проде её некому запустить.

Это **дефект, существовавший до этой работы**, а не регрессия. Чинится заменой пробы на эндпоинт, который реально требует сессию (например `/api/v1/accounts/current_user/`), но `checkConnection()` используется и like-check, и мониторингом — менять пробу вслепую нельзя, ложный `expired` начнёт дёргать логины. Вынесено на решение человека.

---

## Доска заданий «Задания» — мерж проекта hierarchy (2026-07-22, Phase 1)

Перенос полезной половины отдельного приложения `/Users/mak/Desktop/ССИ/hierarchy` (NestJS+React, 3441 строка) внутрь SSI как новой страницы `/tasks`. Планы+ревью: `.claude/plans/2026-07-22_task-board-merge.md`, `.claude/research/task-board-merge.md`, `.claude/reviews/2026-07-22_20-31-41_task-board-merge.md`. Ветка `feature/task-board` от `main`.

- **Это переписывание, а не копипаст.** Из 3441 строки переносимы ~1200: `tasks/*` на бэке и часть UI. Всё остальное — второй логин, своя таблица `employees`, свой API-клиент, UI-кит на Base UI, Tailwind v3, `synchronize: true` — выброшено. uuid→int, Bearer→httpOnly-cookie, `isAdmin`→`@Roles('admin')`, Base UI `render=`→Radix `asChild`, плоские папки→FSD, `useState/useEffect`→TanStack Query.
- **Три участника задания, все NOT NULL:** `assigneeId` (исполнитель), `createdById` (кто завёл), `assignedById` (кто выдал — владелец результата). Источник хранил `assignedById` nullable и читал как `assignedById ?? createdById` — это (а) fallback, запрещённый правилами, и (б) дыра: при `ON DELETE SET NULL` удаление выдавшего молча передавало права приёмки исполнителю, который в сценарии «мне выдали» и есть `createdById`. Теперь **NOT NULL + CASCADE на всех трёх FK**, выдавший = `assignedById`, никаких `??`.
- **Только две формы создания достижимы:** «я выдаю» (`createdById=assignedById=actor`) и «мне выдали» (`createdById=assigneeId=actor`). Указать выдавшего для чужого задания → 400. Иначе можно было выдумать задание между двумя посторонними и попасть к одному из них в «Выданные мной».
- **`box` обязателен** (`inbox|outbox`) — источник молча считал inbox'ом всё, что не `outbox`. Неизвестное значение → 400.
- **Ответ — DTO, не сущность.** С загруженными relations сырой `Task` отдал бы `role` и `mustChangePassword` каждого участника всем остальным. `toTaskResponse` оставляет `{id, username}`.
- **`GET /users/assignable`** (без `@Roles` → любой авторизованный) — выпадашка исполнителя не может требовать админа, а `GET /users` остаётся admin-only. Отдаёт только `{id, username}`. Компромисс осознанный: список логинов становится видим всем авторизованным.
- **Сообщения исключений — русские**, как во всём бэкенде (план ошибочно требовал английские; код следует кодовой базе).
- **Проверено (Phase 1):** backend 212 тестов + lint/build чисто, миграция `1783500000000` применена и откатывается; frontend 67 тестов + lint/build/typecheck чисто.

### Phase 2 — карточка задания (`/tasks/:id`)

- **Права разделены по группам полей, потому что контент и статус едут в одном PATCH.** Контент (`title/description/deadline`) — только владельцам; `status` — по машине состояний. Смешанный payload от того, кто имеет право лишь на одну группу, отклоняется **целиком** (никогда частично).
- **«Владелец» = `createdById ∨ assignedById`.** Первый черновик плана давал редактирование только выдавшему — ловушка: в сценарии «мне выдали» выдавший это другой человек, и тот, кто сам завёл задание, не мог исправить в нём опечатку. Приёмка при этом осталась только за выдавшим — иначе завёдший принимал бы собственную работу.
- **Машина состояний:** «Принято» терминально и **замораживает PATCH целиком**, включая контент (остаётся только удаление владельцем). «Принято» ставит только выдавший и только из «Выполнено» (проверка порядка: сначала «не выполнено», потом «не выдавший» — так сообщение понятнее). Остальные три статуса — свободное множество: исполнитель ходит между ними в любом порядке, включая назад (преждевременное «Выполнено» можно откатить).
- **`entities/task/lib/permissions.ts`** зеркалит серверные предикаты; UI рендерит кнопки только из них, поэтому фронт и бэк не расходятся. Покрыт отдельным тестом на все роли.
- **Проверено (Phase 2):** backend 231 тест, frontend 81 тест, lint/build/typecheck обеих сторон чисто.

### Phase 3 — обсуждение задания

- **Комментарии открыты и на принятом задании** — задание заморожено для правок, но не для разговора о том, что произошло.
- **Удаление комментария скоупится по `taskId`, а не только по `commentId`** — иначе участник одного задания мог бы удалить комментарий в другом, угадав id. Не свой комментарий → 403, чужой taskId → 404.
- **Каскады вместо ручных транзакций:** источник удалял комментарии вручную внутри транзакции при удалении задания. Здесь `FK_task_comment_task ON DELETE CASCADE` + `FK_task_comment_author ON DELETE CASCADE` — задание уносит обсуждение, пользователь уносит свои комментарии.
- **Опрос 15с через `refetchInterval`** вместо `setInterval` из источника; текст в composer живёт в локальном стейте, поэтому фоновый рефетч его не стирает (покрыто тестом).
- **Порядок роутов:** `@Get(':id')` остаётся последним объявлением в контроллере — все `:id/comments` выше. Иначе литеральные пути проглатываются.
- **Проверено (Phase 3):** backend 236 тестов + lint/build чисто, миграция `1783600000000` применена и откатывается; frontend 87 тестов + lint/build/typecheck чисто, полный прогон трижды подряд стабилен.

### Код-ревью и правки после него (2026-07-22)

Полный adversarial-ревью диффа нашёл **ноль дыр в авторизации и ноль утечек полей** (проверено построчно), но три реальных бага вокруг null и устаревшего состояния формы:

- **`{"deadline": null}` молча писал 1970-01-01.** `@IsOptional()` в class-validator пропускает явный `null` без валидации, а сервис считал поле присутствующим → `new Date(null)`. Задание навсегда становилось «просрочено». Тот же корень давал 500 на `{"title": null}` и `{"status": null}` (null доезжал до Postgres). Лечение: свой декоратор `WhenPresent()` (`ValidateIf(value !== undefined)`) вместо `@IsOptional()`, а `deadline` принимает `null` осознанно — это единственный способ снять срок. Покрыто `update-task.dto.spec.ts`.
- **Снять срок из UI было невозможно:** пустое поле даты → `new Date('').toISOString()` → `RangeError` в обработчике клика, без ErrorBoundary в проекте (диалог просто замирал). Теперь пустая дата шлёт `null`.
- **Диалог редактирования держал снимок задания с момента монтирования** и на сохранении молча откатывал чужие правки. Теперь форма пересеивается при каждом открытии.
- Плюс: индекс на `task_comment.authorId` (каскадный FK без индекса), ошибка удаления комментария больше не молчит, фильтр статусов поднят на уровень страницы (Radix размонтирует неактивную вкладку и сбрасывал его), удалён мёртвый экспорт `isParticipant`, `!me` показывает лоадер вместо пустой страницы.
- **Тесты усилены:** `list`-тесты проверяли форму аргументов мока, а не результат; тест «one query» проходил бы при любой реализации; тест на удаление не отличал «нужно владение» от «чужак и так не участник». Добавлены `update-task.dto.spec.ts`, `findAssignable`, `edit-task-dialog.test.tsx`, `task-status-actions.test.tsx`.
- **Второй проход ревью (APPROVED) добавил ещё три правки:** (1) **бейдж «просрочено» загорался на сутки раньше** — `<input type="date">` даёт день, а `new Date('2026-08-01')` — UTC-полночь, то есть НАЧАЛО дня сдачи; плюс западнее UTC отображалась вообще предыдущая дата. Появился `entities/task/lib/deadline.ts`: срок = конец выбранного дня по локальному времени, конвертация туда-обратно локальная (тесты гоняются в двух таймзонах). (2) Пробельный `title` («   ») проходил `@IsNotEmpty()` — добавлен общий `TrimmedString()`, `WhenPresent()` вынесен в `dto/when-present.ts` и применён и к `CreateTaskDto`. (3) Диалог редактирования теперь помечает **тронутые пользователем поля**, а не диффит против живого задания — иначе правка соседа, приехавшая рефетчем при ОТКРЫТОМ диалоге, откатывалась при сохранении.
- **Проверено после правок:** backend 250 тестов, frontend 106 тестов, lint/build/typecheck обеих сторон чисто. **Живой прогон API** (curl, два реальных аккаунта): полный цикл статусов, приёмка только выдавшим, заморозка принятого, 403 не-участнику, каскад при удалении пользователя (2 задания/2 комментария → 1/0), очистка срока через `null`, отказ на `null` в title/status.

---

## Instagram viral-Reels scraper — новая вкладка «Виральные видео» (2026-07-20)

Порт функциональности «Instagram viral-video scraper» из соседнего проекта `sale_scout/ss-video-analysis` (NestJS+Mongo+Bull+Redis+WS+AntD) на **нативный стек SSI** — без Redis/Bull/очередей/WebSocket/Mongo/AntD. Планы+ревью: `.claude/plans/current-plan.md`, `.claude/research/instagram-viral-scraper.md`, `.claude/reviews/*instagram-viral-scraper*`.

- **Ключ переиспользования:** тяжёлая IG-инфраструктура уже в `InstagramService` (cookies/wwwClaim/web+mobile заголовки/401-`INSTAGRAM_SESSION_EXPIRED`/reel-детект). Добавлен только `searchHashtagReels(hashtag, maxId?)` — `POST /api/v1/tags/<tag>/sections/` (`tab=clips`), `ensureWwwClaim()` + `webXhrHeaders` (Sec-Fetch, XHR-эндпоинт) + mobile fallback, native `fetch`. Остальное новое — доменная логика + чистые утилиты.
- **Стек-маппинг:** Mongo→TypeORM (`ScrapeTask`+`ScrapedVideo`, миграция `1783300000000`); Bull/Redis→**in-process** `runTask` (fire-and-forget, статус/прогресс в БД); WebSocket→**TanStack polling** (`useScrapeTask` `refetchInterval` пока running/pending); AntD→FSD+Tailwind/shadcn+Lucide.
- **Crash-safety (критично):** `runTask` полностью обёрнут — НИКОГДА не реджектит (любая ошибка → `status='failed'`+`error`), detached-вызов заканчивается `.catch()`. Иначе unhandledRejection → Node ≥15 роняет весь бэкенд (и like-check/monitoring). `reconcileStuckTasks` (OnModuleInit) переводит осиротевшие `running`→`failed` после рестарта.
- **Session-safety:** скрапер бьёт по ЕДИНОЙ орг-IG-сессии (той же, что like-check/monitoring). Лимиты: `MAX_PAGES=10`, `MAX_REELS=100`, задержка 2с между страницами; на 401 падает ТАСК, а не сессия.
- **Уникальность:** `UNIQUE(taskId, videoId)`, НЕ глобально по videoId — иначе один reel «прилипает» к первой задаче и не виден в других. `views/likes/comments` — bigint (виральные ролики > int) → строки в TS/фронте.
- **previewUrl** — сырой IG CDN URL (`image_versions2.candidates[0].url`), в карточке обычный `<img>` + `onError`-плейсхолдер (НЕ authed-blob как AccountAvatar). +эвристики `isViral`/`isAd`/`isKyrgyzstan` (KG-гео релевантен SSI).
- **Права:** создание задачи — admin (`@Roles`), просмотр — любой авторизованный; вкладка в сайдбаре видна всем.
- **Проверено:** backend 202 теста + lint/build чисто; миграция применена; **живой скрап `#bishkek` → completed, 100 реальных Reels отсортированы по viralScore** (curl через прокси). Frontend 54 теста + lint/build чисто. Браузерный скриншот страницы не снимал (компоненты покрыты unit-тестами + API проверен вживую) — открыть `/scraper` для визуала (есть готовая задача #bishkek с данными).

---

## Self-service профиль на главной (about-me) (2026-07-20)

Любой авторизованный пользователь может редактировать СВОЙ профиль на главной странице. Editable — только безопасные личные поля: ФИО, Название ПССИ, Должность, ПИН, Дата рождения, WhatsApp. НЕ editable: Instagram-логин, Telegram, роль, статус активности, фото (всё read-only или admin-only).

- **Backend:** `GET/PATCH /accounts/me` (без `@Roles` → RolesGuard пропускает любого авторизованного). **Объявлены ВЫШЕ `@Get(':id')`** — иначе `ParseIntPipe` на `:id` даёт 400 на литерал "me". Аккаунт резолвится ТОЛЬКО из JWT (`@CurrentUser().username`), никогда из запроса → нельзя тронуть чужой (no IDOR).
- **Резолв login→account** (`findByLoginUsername`): обратный к `loginUsernameFor = telegramUsername ?? username`. `telegram===login`, иначе `username===login И telegramUsername IS NULL`. **Гард `IS NULL` критичен** — иначе аккаунт, чей Instagram совпал с login, но чей реальный login — другой telegram-хендл, был бы неверно зарезолвлен (stale-логины от telegram-переименований делают это реальным).
- **Граница безопасности = DTO.** `UpdateMyProfileDto` содержит ТОЛЬКО 6 полей; глобальный `ValidationPipe` — `forbidNonWhitelisted`, поэтому запрос с `username`/`telegramUsername`/`isActive`/`role` → **400** (проверено curl). Плюс `updateMyProfile` физически не трогает эти поля.
- **hasAvatar подвох:** `AccountAvatar` рендерит фото только если `account.hasAvatar` (account-avatar.tsx:16). Это ВЫЧИСЛЯЕМОЕ поле (`findAllWithRoles`), у сырого entity его нет → `GET /accounts/me` обязан отдавать аккаунт с `hasAvatar: Boolean(account.avatarMime)` (getMyProfile), иначе своё фото никогда не показывается. `useUpdateMyAccount` делает `invalidateQueries(me())`, НЕ `setQueryData` — ответ PATCH сырой (без hasAvatar), перезапись стерла бы флаг.
- **Нет привязанного аккаунта** (напр. seeded `admin`): `GET /me` → `null`(200) — легитимное состояние, `apiGet` мапит пустое тело в `null` (client.ts:62). Страница показывает карточку логина + «Профиль не привязан». `PATCH /me` без аккаунта → 404. Роль-бейдж берётся из `useMyProfile().role`, НЕ из аккаунта (там role отсутствует на non-list ответах).
- **Тесты:** backend accounts.service.spec (findByLoginUsername incl. IS NULL-гард, getMyProfile hasAvatar, updateMyProfile 404); frontend about-me-page.test (linked→edit шлёт только 6 полей, no-account состояние, нет photo-контролов). Гейты: backend 181 + frontend 52 зелёные, lint/build чисто, curl-смоук (me→null/400/404/401).

---

## Регистрация: подтверждение через Telegram-бот вместо ввода @username (2026-07-20)

Публичная форма заявки больше не спрашивает Telegram-логин руками — вместо этого после отправки заявитель уходит к боту и подтверждает нажатием Start; identity ловится автоматически. Одобрение админом осталось (bio-code flow не удалён, а заморожен рядом).

- **Flow:** `POST /api/submissions` (@Public) паркует заявку в новый статус `awaiting_telegram` + генерит токен (`randomBytes(24).hex`) и возвращает `{ token, telegramLink: https://t.me/<TELEGRAM_BOT_USERNAME>?start=<token> }`. Фронт (`TelegramStep`) показывает кнопку «Открыть Telegram» и **поллит** `GET /api/submissions/status/:token` (@Public, hook `useSubmissionStatus`, `refetchInterval` останавливается как только статус ≠ `awaiting_telegram`). Бот `/start` с payload-токеном → `TelegramCommandsService.completeTelegramHandshake` → `SubmissionsService.linkTelegram` ловит `telegramChatId`+`telegramUsername`, ставит `pending`. `approve()` переносит `telegramChatId` на аккаунт (`linkTelegramChatByUsername`) — напоминания работают сразу.
- **Ключевое решение — токен НЕ обнуляется при линковке.** Он нужен фронту для polling'а; защита от replay — фильтр `status='awaiting_telegram'` в `linkTelegram` (после линковки строка `pending` → не находится). Если обнулять токен — poll получит 404 ровно тогда, когда должен показать успех. НЕ переобнулять «для чистоты».
- **NO FALLBACKS:** `TELEGRAM_BOT_USERNAME` обязателен — `createAndAwaitTelegram` кидает, если пусто (не строит `t.me/undefined`). Реальный бот проекта — **`@ssi_gp_kg_bot`** (тем же токеном поллит прод). Локально в `.env` уже `TELEGRAM_BOT_USERNAME=ssi_gp_kg_bot` (бот выключен, ссылка инертна, но корректная). **Деплой-шаг:** добавить `TELEGRAM_BOT_USERNAME=ssi_gp_kg_bot` в прод-`.env` (он вне git).
- **Верификация:** бот на localhost поднять нельзя (прод держит `TELEGRAM_BOT_TOKEN`, второй поллер = 409-краш) → сам handshake проверяется только на проде. Локально прогнаны unit-тесты (backend 173, frontend 50) + сквозной smoke curl (POST→deep-link, status→`awaiting_telegram`, unknown→404). Миграция `1783200000000-AddSubmissionTelegramHandshake` (колонки `telegramChatId bigint`, `telegramDeepLinkToken varchar`) применена локально.
- **Столбцы `Record<SubmissionStatus,…>`** в `widgets/submissions-review` — exhaustive, добавлен `awaiting_telegram` (как `awaiting_code`, фильтруется на бэке, в списке модерации не появляется). DTO `create-submission` — `telegramUsername` убран (был добавлен и тут же откачен в этой же задаче).

---

## Страница «Аккаунты» переверстана в таблицу (2026-07-16)

Карточки-сетка заменена на таблицу — чтобы все поля показывались корректно, плюс поиск/фильтры/пагинация.

- **Новый виджет** `widgets/accounts-table` вместо удалённого `widgets/accounts-grid`. Колонки: Аккаунт (@username + ФИО + TG-ник строкой), ПССИ (переносится), Телефон, ПИН, Дата рождения (`formatBirthDate` → ДД.ММ.ГГГГ), Подписка (компактный `AccountSubscription` — бейдж + «Обновить»), Статус (`ToggleAccountSwitch`), Действия (карандаш→`EditAccountDialog`, корзина→delete). 8 колонок влезают в `max-w-5xl` без горизонтального скролла (Telegram сложен в ячейку аккаунта, статус — только свитч без текстового бейджа, ПССИ переносится).
- **Фильтры** (client-side, сброс на стр.1 в обработчиках, НЕ в useEffect — правило `react-hooks/set-state-in-effect`): поиск по username/ФИО/ПССИ/телефону/TG/ПИН + два `<select>` (статус: все/активные/выключенные; подписка: любая/подписаны/не подписаны/не проверено).
- **Пагинация** client-side по 20 (бэкенд отдаёт весь список `findAll`, без limit/offset — для текущих объёмов ок; если вырастет — нужен серверный пейджинг). Футер «A–B из T» + «Стр. X из N» + prev/next.
- **Удалено** как мёртвый код: `accounts-grid`, `entities/account/ui/account-row.tsx` (`AccountIdentity`) + его экспорт. `AccountSubscription` перекроен из карточного (border-t/pt-3) в компактный инлайн.
- **Клик по строке → полная инфа:** ячейка «Аккаунт» — это `<button>`, открывает `features/account-details/AccountDetailsDialog` (read-only `dl` со всеми полями: ФИО, Instagram, ПССИ, ПИН, дата рождения, телефон, Telegram, статус, подписка + когда проверено, добавлен/обновлён — даты через `toLocaleString` в `APP_TIME_ZONE`).
- **Проверено вживую** (Playwright + системный Chrome, admin/admin): 40 аккаунтов, стр.1 «1–20», next→«21–40», поиск «nurzat»→1 строка, фильтр «не подписаны»→«1–8 из 8», клик по @gula3206 → диалог полной инфы. Скриншоты подтвердили вёрстку. Гейты: frontend lint+build+**39 тестов** зелёные (accounts-page.test работает без правок — таблица рендерит `@username`).

**Локальный визуальный прогон:** Playwright-браузер не установлен (`ms-playwright` пуст) → используй `chromium.launch({ channel: 'chrome' })` (в системе есть Google Chrome). Логин `#username`/`#password` = admin/admin, страница `/accounts`.

---

## Новые поля аккаунта: Название ПССИ, ПИН, Дата рождения (2026-07-16)

Аккаунтам добавлены три поля. Telegram-логин уже был (`telegramUsername`) — не дублировали.

- **Схема:** миграция `AddAccountPssiPinBirthYear1782300000000` (применена локально). `pssiName varchar NOT NULL DEFAULT 'Центральный аппарат'` (NOT NULL DEFAULT автоматически бэкфилит существующие строки центральным аппаратом), `pin varchar NULL`, `birthDate varchar NULL`. Дефолт ПССИ вынесен в `DEFAULT_PSSI_NAME` (экспорт из `account.entity.ts`). ПИН — 14 цифр, `common/pin.constants.ts` (`PIN_REGEX=/^\d{14}$/`, `normalizePin` срезает пробелы). **Дата рождения** (`birthDate`, НЕ город — исходно неверно прочитал «гор рождения») — 4-значный год, `common/birth-year.constants.ts` (`BIRTH_DATE_REGEX=/^\d{4}-\d{2}-\d{2}$/` (ISO YYYY-MM-DD), `normalizeBirthDate`). Фронт-зеркала `shared/lib/pin.ts` и `shared/lib/birth-date.ts` (`isValidPin`/`isValidBirthYear`, срезают не-цифры).
- **Дизайн-решение (важно):** новые поля **обязательны только на веб-формах** (client-side), а в DTO — `@IsOptional` + формат-валидация. Причина: `AccountsService.create()` вызывается ещё из бота `/add` (`telegram-commands.service.ts:95`) и одобрения заявок (`submissions.service.ts:181`) — они передают частичный объект напрямую (минуя ValidationPipe) и не знают ПИН/дата рождения. Сделать поля required в DTO → сломать компиляцию этих вызовов. Поэтому: DB permissive (pin/birthDate nullable, pssiName с дефолтом), сервис дефолтит (`pssiName ?? DEFAULT_PSSI_NAME`, `pin ?? null`, `birthDate ?? null`), «обязательность» — в `add-account-form` и `edit-account-row` (canSubmit/canSave). Это не NO-FALLBACKS-нарушение: дефолт ПССИ — прямое требование пользователя.
- **UX-следствие (ИСПРАВЛЕНО 2026-07-16):** сначала форма редактирования требовала ПИН/дату при любом сохранении → у старых аккаунтов (`pin/birthDate=null`) нельзя было поменять даже логин. Теперь на **редактировании** ПИН и дата рождения **необязательны**: пустое не блокирует сохранение и **не отправляется** в PATCH (значение остаётся как было), формат проверяется только если поле заполнено. `edit-account-row.tsx`: `pinValid = empty || isValidPin`, payload `pin: pin.trim() ? normalizePin(pin) : undefined`. На **создании** (add-форма) и в **регистрации** поля по-прежнему обязательны. Тест: edit-account-row «lets a legacy account save a login change».
- **Отображение:** `account-row.tsx` (`AccountIdentity`) показывает ПССИ всегда, дата рождения и ПИН — если заданы.
- **Гейты зелёные:** backend lint+build+**139 тестов** (accounts.service.spec: +2 create-теста на новые поля/дефолты), frontend lint+build+**39 тестов** (accounts-page: payload-ассерт нового POST-body + negative-тест «ПИН не 14 цифр → кнопка disabled»; edit-account-row: payload включает новые поля). Проверено вживую через API: бэкфилл существующих, создание с полями (ПИН нормализуется), невалидный ПИН → 400. Ревью: `.claude/reviews/code-2026-07-16_14-39-00_account-pssi-pin-birthcity-iter1.md` — APPROVE.

### Те же поля добавлены в форму регистрации + submission-поток (2026-07-16)

Продолжение: пользователь уточнил, что поля нужны **и в публичной форме `/register`** (сотрудник заполняет сам), не только в админке. Фраза из первой формулировки «Название ПССИ вместо подразделения» относилась именно к регистрации — там было поле «Подразделение».

- **Переименование:** в submission-потоке `department` → **`pssiName`** (миграция `RenameSubmissionDepartmentAddPssiFields1782400000000` — `RENAME COLUMN`, данные сохранены). «Должность» (`position`) оставлена. Добавлены `pin varchar NULL`, `birthDate varchar NULL`, `telegramUsername varchar NULL` в `account_submission`.
- **Валидация:** `CreateSubmissionDto` — публичный **непроверенный** ввод, поэтому серверная валидация строгая: `pssiName`/`position`/`birthDate` required, `pin` required 14 цифр (`normalizePin`), `telegramUsername` **optional** (по выбору пользователя). Это отличие от аккаунтов, где новые поля в DTO опциональны (там `create()` дёргают бот/заявки напрямую) — у submission единственный вызывающий это публичный контроллер, поэтому required безопасно и правильно.
- **Перенос в аккаунт:** `SubmissionsService.approve()` теперь передаёт `pssiName/pin/birthDate/telegramUsername` в `accounts.create()` (`pin/birthDate/telegram` через `?? undefined`, т.к. в submission они nullable). Раньше переносились только username/ФИО/телефон.
- **Фронт:** `submit-account-form.tsx` — «Подразделение»→«Название ПССИ», добавлены ПИН (14 цифр), Дата рождения, Telegram (необязательно). DRAFT_KEY бампнут на `-v2` (старые черновики с `department` не подхватываются). Админ-страница заявок `submissions-page.tsx` показывает ПССИ + условно ПИН/дата рождения/telegram (иконки Fingerprint/Calendar/Send).
- **Гейты зелёные:** backend lint+build+**139 тестов** (submissions.spec: dto-фикстура + approve-ассерт с новыми полями), frontend lint+build+**39 тестов** (register-page: fillForm + payload-ассерт; submissions-page: рендер новых полей). **Проверено вживую** end-to-end: публичная заявка (невалидный ПИН→400, валидная→201, ПИН/telegram нормализуются) → видна админу со всеми полями → одобрение создаёт аккаунт с перенесёнными полями. Тестовые данные удалены.

### UX-правки полей ввода (2026-07-16, доработка по фидбэку)

- **ПИН** — только цифры, максимум 14: `inputMode="numeric"` + onChange `replace(/\D/g,'').slice(0,14)` (не `type=number` — тот не держит maxLength и пускает `e/-/.`). Так «только цифры, ≤14» гарантировано на вводе.
- **Дата рождения** — не текст, а нативный `<input type="date">` (календарь, значение ISO `YYYY-MM-DD`, на телефоне нативный пикер). Никаких зависимостей. Отображение через `formatBirthDate` → `DD.MM.YYYY`. Бэкенд: `birthDate varchar` (не date-тип — избегаем 500 на кривой дате, DTO-regex `^\d{4}-\d{2}-\d{2}$` — граница). Поле прошло путь **город → год → дата** (дважды переименовывал по уточнениям; миграции не были в проде → правил на месте через revert/rerun, не плодя rename-миграции).
- **Telegram + Instagram/Username** — визуальный `@`-префикс (компонент `shared/ui/PrefixedInput`, `@` — декорация, НЕ часть значения) + фильтр ввода только латиница/цифры/разрешённые символы (`filterInstagramInput` = `[a-zA-Z0-9._]`, `filterTelegramInput` = `[a-zA-Z0-9_]`) — кириллица и `@` не вводятся. Применено в add/edit аккаунта и в форме регистрации.

**⚠️ Локальный dev-грабли:** НЕ запускать `npm run build` в `backend/`, пока работает `npm run start:dev` (watch) — параллельный `nest build` бьёт `dist/`, watcher падает с `Cannot find module './whatsapp.util'` / EADDRINUSE. **Также следи за залипшими watcher'ами из прошлых сессий** (`ps -Ao pid,command | grep 'nest start'`) — старый процесс держит :3000 и отвечает УСТАРЕВШИМ кодом (симптом: DTO ругается «property X should not exist» на новое поле). Лечение: `lsof -tiTCP:3000 -sTCP:LISTEN | xargs kill -9` + убить все `nest start` по PID → `rm -rf dist` → один свежий `start:dev`. Для проверки типов при активном watch используй `tsc --noEmit`, а не `build`.

---

## Локальный запуск конфликтует с прод-ботом (2026-07-15)

Рецепт запуска вынесен в проектный skill **`.claude/skills/run-app/SKILL.md`** — там env-правки, старт, kill по PID и smoke-проверки. Ключевое, что стоит помнить и без него:

- **`TELEGRAM_BOT_TOKEN` локально должен быть пустым.** Тем же токеном поллит прод (`control-like.ssi-dev.com`, живой). Telegram допускает один `getUpdates` на токен → второй инстанс ловит `409 Conflict`, и grammY роняет **весь** NestJS-процесс, а не только бота. При пустом токене `TelegramBotService` штатно пишет `Telegram bot is disabled` — предусмотренная ветка. Локально теряются только команды бота, веб-часть цела. Нужен бот локально → сначала гаси прод-бэкенд.
- **`WHATSAPP_ENABLED=false`** локально: сессия Baileys разлогинена, просит новый QR. Не фатально, только шум в логах; WhatsApp всё равно legacy (напоминания на Telegram).
- `.env` не в git → на свежей машине оба грабля повторятся.
- Локальный админ — `admin`/`admin` (на проде другой пароль). Таблица юзеров называется **не** `users`.
- Подтверждение живой работы (2026-07-15): логин 200, `/api/accounts` под кукой отдаёт реальные записи, `/api/monitoring` 200, без токена 401.

---

## Деплой через Docker Compose — self-hosted на одном хосте (2026-07-13)

Задача: запустить проект на домашнем Windows-ПК как сервере, управлять с мака. Выбрано: **Ubuntu Server + Docker** на ПК (не Docker-on-Windows — родная среда для контейнеров), доступ откуда угодно через **Tailscale**, управление по **SSH**. Шаг ① (контейнеризация) сделан; шаги ②–⑤ (установка Ubuntu, SSH/Tailscale/Docker, git clone, `up`) — на стороне пользователя по инструкции.

- **Файлы (корень):** `docker-compose.yml` (postgres:17-alpine + backend + frontend), `.env.example` (деплойный шаблон), `backend/Dockerfile` + `docker-entrypoint.sh` + `.dockerignore`, `frontend/Dockerfile` + `nginx.conf` + `.dockerignore`. Карта — в [STRUCTURE.md].
- **Backend Dockerfile** — multi-stage `node:24-bookworm-slim`: стадия `deps` ставит `python3 make g++` для нативных `bcrypt@6`/`baileys` (npm 11 блокирует lifecycle-скрипты, но bcrypt тянет prebuilt через `node-gyp-build` — проверено, грузится). `builder` → `nest build`. `runtime` = prod node_modules + dist.
- **Миграции** (`synchronize:false`): entrypoint гоняет `typeorm migration:run -d dist/config/typeorm.config.js` (чистый node, без ts-node) перед `node dist/main`. Добавлен скрипт `migration:run:prod`. **Проверено end-to-end** — все 14 миграций применились против postgres в compose-сети.
- **Frontend** — `vite build` → `nginx:1.27-alpine`. nginx отдаёт SPA (`try_files … /index.html`) и проксирует `/api/` → `backend:3000` (бэк сохраняет свой префикс `/api`). Значит фронт и API same-origin → CORS не мешает; `FRONTEND_ORIGIN` в `.env` = URL, по которому заходят (localhost / tailscale-адрес).
- **env-модель:** ОДИН корневой `.env` (gitignored) — и для интерполяции compose (`${DB_*}`), и как `env_file` бэка. `DB_HOST/DB_PORT` принудительно переопределены в compose на `postgres:5432`, поэтому тот же `.env` не конфликтует с локальной разработкой.
- **Volumes:** `pgdata` (данные БД), `wa_auth` (сессия Baileys). `restart: unless-stopped` + healthcheck'и (postgres `pg_isready`, backend `/api/health`).
- **Проверка (на маке, Docker Desktop):** оба образа собраны, нативные модули грузятся, миграции прошли, compose-конфиг валиден. Тестовый стенд снесён (`down -v`), временный `.env` удалён — пользователь создаёт свой.

### LIVE-развёртывание на физическом сервере (2026-07-14)

Проект **развёрнут и работает** на домашнем ПК под Ubuntu Server 24.04.4 LTS. Управление — с мака по SSH.

- **Сервер:** hostname `mak` (и tailscale-имя `control-like`), пользователь `mak`, passwordless sudo (`/etc/sudoers.d/mak-nopasswd`). LAN IP `10.80.10.128`. 12 ядер, 7.4 ГБ RAM, диск 913 ГБ (весь под LVM root).
- **Доступ:** SSH по ключу (`ssh mak@10.80.10.128` в LAN или `ssh mak@100.112.211.42` через Tailscale откуда угодно). Пароль на маке иногда не совпадал (раскладка) — вход по ключу это обошёл.
- **Tailscale:** аккаунт `zhanybek.dev@`. Сервер `control-like` = `100.112.211.42` / `control-like.tail2fff2e.ts.net`. Мак `zhanybek` = `100.119.130.94`. Приложение откуда угодно: `http://100.112.211.42`.
- **Проект на сервере:** `~/control_like` (залит `rsync` с мака, НЕ git clone — рабочее дерево с Docker-файлами). Обновление = повторный `rsync` + `docker compose up -d --build`.
- **Секреты:** `.env` (chmod 600) скопирован с локального `backend/.env` мака, адаптирован: `NODE_ENV=production`, `DB_HOST=postgres`, `FRONTEND_ORIGIN=http://10.80.10.128`, `WHATSAPP_ENABLED=false` (отключён для чистого старта; включается 1 строкой + рестарт, потребует скан QR из логов), `COOKIE_SECURE=false`.
- **Правка в коде (нужно закоммитить в репо):** `auth.controller.ts` — флаг Secure у auth-куки вынесен в env `COOKIE_SECURE` (было жёстко `NODE_ENV==='production'`). Причина: при доступе по HTTP на LAN/Tailscale-IP без TLS браузер отбрасывал Secure-куку → логин «не проходил». Задокументировано в `.env.example`. NO FALLBACKS-безопасно: трафик шифрует туннель Tailscale.
- **Логин в приложение:** сид-аккаунт из миграции `CreateUser` — **`admin`/`admin`** (локальные юзеры на сервер не переносятся, БД чистая). ⚠️ Пароль admin/admin ещё НЕ сменён — сделать перед реальным использованием.
- **Автозапуск:** `restart: unless-stopped` + Docker enabled → переживает перезагрузку ПК.
- **Публичный доступ (Cloudflare Tunnel):** домен `ssi-dev.com` (регистратор+DNS Cloudflare, аккаунт zhanybek). Постоянный именованный туннель `control-like` (UUID `2d598399-...`), конфиг `/etc/cloudflared/config.yml` (ingress `control-like.ssi-dev.com` → `http://localhost:80`), запущен как systemd-служба `cloudflared` (active+enabled, автозапуск). **Прод-адрес: `https://control-like.ssi-dev.com`** — стабильный HTTPS, доступен всем без Tailscale. Поддомен меняется легко (route dns + config). Один домен → много проектов через поддомены. (Ранее был временный quick-туннель trycloudflare — снят.)
- **admin-пароль:** сменён с `admin`/`admin` на `198237645abc` (по просьбе пользователя; я предупредил, что для публичного доступа он слабоват — рекомендовал заменить на крепкий). UI смены пароля в проекте нет — менял через bcrypt+pg в backend-контейнере (параметризованный UPDATE по username='admin').
- **COOKIE_SECURE=false** оставлен (доступ смешанный: HTTPS публично + HTTP по LAN/Tailscale). Опция: включить `true` для прод-HTTPS, но тогда вход по HTTP на LAN/Tailscale сломается.

## Telegram-команда `/comments` — тег не оставивших комментарий в группе (2026-07-10)

Бота добавляют в Telegram-группу сотрудников. Команда `/comments <ссылка>` по **сохранённому снимку** комментариев поста тегает `@tg_login` тех, кто не оставил комментарий, с просьбой прокомментировать. Данные — только из БД, **без запроса в Instagram** (по требованию «без обновления контента»). Spec/Plan: `docs/superpowers/specs/2026-07-10-telegram-group-comments-command-design.md`, `docs/superpowers/plans/2026-07-10-telegram-group-comments-command.md`.

- **Связь IG↔TG:** новое поле `Account.telegramUsername varchar null` (миграция `AddAccountTelegramUsername1782100000000`, применена). Хранится нормализованно (без `@`, lowercase). Общий хелпер `src/common/telegram.constants.ts` (`TELEGRAM_USERNAME_REGEX = /^[a-zA-Z0-9_]{5,32}$/`, `normalizeTelegramUsername`, `TELEGRAM_FORMAT_MESSAGE`). Зеркало на фронте — `shared/lib/telegram.ts`. Заполняется в вебе (формы add/edit аккаунта) и через бот: `/add <ig> <phone> [@tg]` (TG опционален, распознаётся по ведущему `@` у последнего токена); `/list` показывает TG-логин.
- **Backend-логика:** `MonitoringService.getNonCommenters(url)` — `extractShortcode` → `MonitoredPost` по shortcode → снимок `post.comments` (IG-логины комментаторов) → активные аккаунты, чьего username там нет = не прокомментировали. Возвращает `NonCommentersResult {postUrl, found, snapshotEmpty, everyoneCommented, nonCommenters[]}`. NO FALLBACKS: пост не найден → `found:false`; снимок пуст → `snapshotEmpty:true` (не выдаём за «все прокомментировали»); аккаунты без TG не выкидываются — идут отдельной строкой. `MonitoringModule` теперь **экспортит** `MonitoringService`.
- **Команда бота:** `TelegramCommandsService.handleComments` (инжектит `MonitoringService`) + `formatNonCommenters` в `telegram.formatter.ts`. Тег — обычный текст `@username` (Telegram уведомляет участника группы по публичному логину; числовой `text_mention` не нужен). `TelegramModule` импортит `MonitoringModule`. Циклов нет.
- **Авторизация бота переписана с глобального middleware на guard'ы уровня команд** (`telegram-bot.service.ts`): новый `TELEGRAM_ALLOWED_GROUP_IDS` (CSV id групп). `/comments` — любому участнику whitelisted-группы (или whitelisted-юзеру в личке); `/add /list /remove /check /start /help` — только личка + `TELEGRAM_ALLOWED_IDS`. Бот **не реагирует** на не-командные сообщения в группе (раньше глобальный `bot.use` спамил «⛔ Нет доступа» на каждое сообщение — это устранено).
- **Гейты зелёные:** backend lint+build+**130 тестов** (telegram.constants 5, accounts create+tg 2, monitoring getNonCommenters 4, telegram-commands handleComments 5 + /add tg 3), frontend lint+build+**38 тестов** (`shared/lib/telegram.test` 2). Живой прогон — **вне этой сессии**: пользователь вставит `TELEGRAM_BOT_TOKEN` + `TELEGRAM_ALLOWED_GROUP_IDS`, добавит бота в группу и обновит нужный пост в мониторинге (снимок комментов заполняется только при «Обновить» в вебе, поэтому по совсем новой ссылке `/comments` вернёт «пост не отслеживается» — ожидаемо).

### Дополнение: рассылка напоминания в ЛС — `/notify` (та же сессия)

Админ шлёт боту `/notify <ссылка>` → бот **пишет каждому сотруднику в личку** напоминание + ссылку на пост. **Ключевое ограничение Telegram:** бот не может писать в ЛС по `@нику` — только тому, кто сам нажал **/start** у бота (тогда есть его числовой `chat_id`). Поэтому модель: сотрудники сначала жмут /start, бот запоминает их chat_id.

- **Регистрация — 2 шага** (`/start` открыт для всех в личке; админам показывает список команд): **шаг 1** — кнопка «📱 Поделиться номером» (`Keyboard().requestContact`), бот принимает `message:contact` (проверяет `contact.user_id === from.id`), ставит chat в `awaitingLogin` (in-memory Set) и просит **шаг 2** — Instagram-логин. Логин приходит обычным текстом → `message:text`-хендлер (**зарегистрирован ПОСЛЕ команд**, иначе перехватил бы `/notify` и др.; ранний `return` без `next()` рвёт цепочку grammY) → `handleContact`? нет: `completeRegistration(login, chatId, tgUsername)` → `AccountsService.linkTelegramChatByUsername` (матч по Instagram-логину, а не телефону — логин уникален, телефоны местами заглушки) пишет `telegramChatId` + `telegramUsername` (из TG-профиля). Не нашёл логин → «логин написан неверно, отправьте ещё раз» (остаётся в `awaitingLogin`). **Матч по логину, телефон — первый шаг/контакт (в лог).** ⚠️ Внутреннее доверие: кросс-проверки телефон↔логин нет, сотрудник теоретически может ввести чужой логин (для internal-tool ок).
- **Поле** `Account.telegramChatId bigint null` (миграция `AddAccountTelegramChatId1782200000000`, применена; в TypeORM bigint = string). Не в DTO/веб-формах — ставится только через регистрацию в боте. Фронт не трогали (лишнее поле в JSON игнорируется).
- **Админ-доступ:** whitelist по `TELEGRAM_ALLOWED_IDS` (числовой id) **ИЛИ** `TELEGRAM_ALLOWED_USERNAMES` (CSV @ников без @) — `isPrivateWhitelisted` проверяет оба, только в личке. Ник удобнее, но менее строг (его можно сменить) — для надёжности лучше id. `/start` логирует `id` + `username` отправителя (для онбординга/поимки id админа).
- **Команда** `/notify <ссылка>` (админ, личка+whitelist): `TelegramCommandsService.buildPostNotification(url)` (чистая) → активные аккаунты с `telegramChatId` = получатели (персональный текст `buildTelegramReminder`: приветствие по ФИО + напоминание + ссылка), активные без chatId → `notRegistered`. Сам цикл `bot.api.sendMessage` — в `TelegramBotService.runNotify` (задержка `NOTIFY_DELAY_MS=50мс` между отправками против рейт-лимита Telegram ~30/с; ошибка на получателе (заблокировал бота) считается и показывается, не глушится). Ответ админу: `✅ Отправлено N из M. ⚠️ Не доставлено: … Не нажали /start: …`.
- **Гейты зелёные:** backend lint+build+**136 тестов** (accounts linkTelegramChatByUsername 2, telegram-commands completeRegistration 2 + buildPostNotification 2). **Запущено вживую** (2026-07-10): токен в `backend/.env` (бот **@ssi_gp_kg_bot**), `TELEGRAM_ALLOWED_USERNAMES=zhaany`, бот поллит через `node dist/main` (nohup, отвязан от сессии). Env: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ALLOWED_IDS`, `TELEGRAM_ALLOWED_USERNAMES`, `TELEGRAM_ALLOWED_GROUP_IDS`. Осталось: поймать id админа из лога + id группы для `/comments`.
- **⚠️ Деплой на этой машине:** `pkill -f "...ССИ/control_like/backend/dist/main"` НЕ убивает процесс (кириллица `ССИ` в пути ломает матч) → EADDRINUSE на рестарте. Убивать по явному PID (`lsof -iTCP:3000 -sTCP:LISTEN` → `kill -9 <pid>`).

### Кнопка «Отправить напоминание» переведена с WhatsApp на Telegram (2026-07-10)

По просьбе пользователя («по вацапу отказываемся») веб-кнопка «Отправить напоминание» под постом (`POST /monitoring/:id/remind`) теперь шлёт **Telegram-ЛС** зарегистрированным активным аккаунтам (у кого есть `telegramChatId`), не WhatsApp. Ссылка на пост в тексте; отбор получателей от лайков не зависит (как /notify).
- **Новый seam:** `telegram-sender.ts` (интерфейс `TelegramSender` + токен `TELEGRAM_SENDER`), `TelegramSenderService` (grammY `Api`, БЕЗ поллинга — только исходящие, поэтому не конфликтует с поллящим ботом и **нет цикла** MonitoringModule↔TelegramModule), `TelegramSenderModule` (лист-модуль, импортится MonitoringModule). Текст — `telegram-reminder.util.buildTelegramReminder` (общий с `/notify`; вынесен из telegram-commands).
- `MonitoringService.remind`: инжектит `TELEGRAM_SENDER` вместо `WHATSAPP_GATEWAY`; 503 если нет токена; получатели = активные с `telegramChatId`; возвращает `{recipients: sent}` (реально отправленных). Фронт-карточка: confirm «…в Telegram всем, кто зарегистрирован в боте?», успех «Отправлено: N».
- **WhatsApp-модуль остался в кодовой базе, но `remind` его больше не использует** (при старте всё ещё логирует `WhatsApp session logged out` — безвредно). Можно удалить целиком (whatsapp/, baileys, env, app.module) — TODO, если понадобится чистка.
- Гейты зелёные: backend **137 тестов** (remind переписан на sender-мок), frontend **38** (карточка — «Отправлено»). Живьём: 40 аккаунтов, зарегистрирован **1** (zhkanybekuulu / @zhanysh_dev) — кнопка/notify пока уйдут ему одному.

---

## Статус подписки аккаунтов на @ssi.gp.kg — точечная проверка (2026-07-09)

На странице `/accounts` в каждой карточке — статус подписки аккаунта на целевой аккаунт **@ssi.gp.kg** (Подписан / Не подписан / Не проверено) + кнопка «Обновить» на карточку (точечно, 1 запрос) + кнопка «Скопировать не подписанных (N)» в шапке.

- **Почему точечно, а не bulk:** решение пользователя (экономия). У ssi.gp.kg 3346 подписчиков — полная пагинация followers нецелесообразна. Каждый чек = 1 запрос через **поиск по followers**: `GET /api/v1/friendships/{targetId}/followers/?count=40&query={username}` (web-заголовки + Sec-Fetch, как comments feed). Точное совпадение username в ответе ⟺ подписан (проверено: и позитив, и негатив — `iliyas.kg` не подписан, `zhkanybekuulu` подписан). **Сессия — ssi.gp.bot, а цель — ssi.gp.kg (разные аккаунты)**, поэтому relationship-через-сессию (`friendships/show.followed_by`) НЕ подходит — только поиск по followers цели.
- **Backend:** `InstagramService.isFollowerOf(targetUsername, username)` — резолвит id цели (кэш `targetIdCache`, TTL 1ч), ищет в followers, возвращает bool. Бросает при отсутствии цели (404), протухшей сессии (401→`INSTAGRAM_SESSION_EXPIRED`), нечитаемом ответе (503) — **провал ≠ «не подписан»** (NO FALLBACKS). Заголовки-хелпер переименован `commentsHeaders`→`webXhrHeaders` (общий для comments/followers). `Account` +колонки `isSubscribed boolean null` + `subscriptionCheckedAt timestamp null`. `AccountsService.refreshSubscription(id)` (инжектит InstagramService+SettingsService) читает цель из настройки `subscription.target_username` (503 если пусто), чекает, сохраняет. `POST /api/accounts/:id/subscription/refresh`. Миграция `AddAccountSubscription1782000000000` (колонки + сид настройки `ssi.gp.kg`), применена. AccountsModule теперь импортит InstagramModule+SettingsModule.
- **Frontend:** `Account` +`isSubscribed`/`subscriptionCheckedAt`. `useRefreshAccountSubscription` (патчит одну строку в кэше через setQueryData, не рефетчит весь список). Фича `features/account-subscription` (`AccountSubscription` — бейдж статуса + кнопка «Обновить» на карточку, при 401 открывает модалку кук, при иной ошибке — inline-текст). Встроена в `widgets/accounts-grid`. Кнопка «Скопировать не подписанных (N)» в шапке `accounts-page` — нумерованный список ФИО активных аккаунтов с `isSubscribed===false` (не проверенные исключены, без ФИО пропускаются); текст: приветствие + «Просьба подписаться на наш аккаунт @ssi.gp.kg:» + список. Константа `SUBSCRIPTION_TARGET='ssi.gp.kg'` зеркалит настройку бэка.
- **Гейты зелёные:** backend lint+build+**111 тестов** (accounts: subscribed true/false, target-not-configured; instagram: isFollowerOf true/false), frontend lint+build+**36 тестов**. **Живая проверка:** `POST /accounts/7/subscription/refresh`→`zhkanybekuulu isSubscribed:true`; `/accounts/45`→`iliyas.kg false`; список отдаёт поля.
- **⚠️ Грабли деплоя:** `pkill -f "nest start"` НЕ убивает дочерний `node dist/main`, который держит :3000 → новый процесс падает на EADDRINUSE, а старый (без нового роута) отвечает 404 «Cannot POST». Убивать по `pkill -f "dist/main"` тоже. Один слушатель на :3000 = обязательное условие.

---

## Комментарии наших аккаунтов на странице поста (2026-07-09)

На детальной странице отслеживаемого поста (`/monitoring/:id`) под участниками добавлена секция **«Комментарии»**: кто из наших аккаунтов оставил комментарий и что именно написал. Снимок комментариев хранится в самой карточке поста (только комменты наших активных аккаунтов). Research: `.claude/research/monitoring-post-comments.md`.

- **IG-эндпоинт (живой probe):** `GET www.instagram.com/api/v1/media/{mediaId}/comments/?can_support_threading=true&permalink_enabled=false`. **Query-параметры обязательны** — без них IG отдаёт HTML вместо JSON. Только **web** (mobile `i.instagram.com` этой сессии отдаёт `{status:fail}`, как с current_user). Заголовки — как у likers (с `Accept-Language`) + Sec-Fetch trio (`commentsHeaders`). Форма: `comment_count`, `comments[].user.username/full_name`, `.text`, `.created_at` (unix). Пагинация — курсор `next_min_id` (строка ИЛИ объект → `JSON.stringify`) как `min_id`. **Стоп ТОЛЬКО когда курсора нет** — `has_more_comments` НЕ индикатор (ранжированная preview-лента отдаёт `has_more=false`, отдав 1 из 42, но `next_min_id` присутствует; пагинация по нему достаёт всё). Cap `MAX_COMMENT_PAGES=20`. Треды (ответы) сворачиваются в top-level → `comment_count` может быть > собранных.
- **Backend:** `InstagramService.getPostComments(mediaId, shortcode)` — best-effort (soft-fail/HTML rate-limit → пусто+лог), но 401/403 → `INSTAGRAM_SESSION_EXPIRED` (фронт откроет модалку кук). Колонка `monitored_post.comments jsonb` (миграция `AddMonitoredPostComments1781900000000`, применена) хранит `{username, text, commentedAt(unix)}[]` — **только комменты активных аккаунтов** (фильтр в `runCheck.collectAccountComments`, решение пользователя «сохрани только тех, кто оставил комент»). `runCheck` теперь принимает `accounts` (create/refresh резолвят их до вызова). `toDetail.buildComments` мапит снимок на текущие активные аккаунты (свежее ФИО), отбрасывает неактивных, сортирует newest-first, отдаёт `commentedAt` как ISO. `MonitoredPostDetail.comments: MonitoredPostCommentItem[]`.
- **Frontend:** тип `MonitoredPostCommentItem` + `comments` в detail. Комментарии открываются в **модалке** (как «Кто поставил лайк»): свёрнутая строка `CommentsSummary` («Комментарии — N из M», N = уникальных комментаторов) → Dialog «Кто оставил комментарий» со списком (@username + ФИО + текст + время Asia/Bishkek) и **кнопкой «Скопировать не оставивших комментарий (N)»** (`CopyNonCommentersButton`) — нумерованный список ФИО активных аккаунтов, которых нет среди комментаторов (аналог «не лайкнувших»; без ФИО пропускаются). Логика копирования вынесена в общий `CopyReminderButton`, `formatReminderMessage(postUrl, request, names)` параметризован строкой-просьбой (лайк/коммент). Строки участников и комментариев различаются в тестах по `/участники/` vs `/комментарии/` (обе показывают «N из 3»).
- **⚠️ Баг «комменты пропали после обновить» (пофикшено в этой же сессии):** (1) пагинация останавливалась по `has_more_comments` → на ранжированной ленте пришёл 1 из 42 → 0 совпадений → снимок затёрся пустым. Фикс — пагинация по `next_min_id` (см. выше). (2) `runCheck` безусловно перезаписывал `post.comments` — при soft-fail (HTML rate-limit) терял данные. Фикс — `getPostComments` возвращает `ok:boolean`; `collectAccountComments(…, previous)` при `ok:false` **возвращает прежний снимок** (NO FALLBACKS: не выдаём пустоту за «нет комментов»).
- **Гейты зелёные:** backend lint+build+**106 тестов** (monitoring: active-only фильтр + skip при 0 активных + сохранение снимка при soft-fail; instagram: парсинг web-фида + пустой на не-JSON + пагинация по курсору при `has_more=false`), frontend lint+build+**36 тестов** (модалка комментариев + копирование не-комментаторов). **Живая проверка:** два подряд refresh поста 9 → стабильно **6** наших аккаунтов (zhkanybekuulu, marishova_zhanyl, anara6523, nazika_ablesova, guma.ab, iratov.a) с текстом, newest-first.

---

## Статус лайка — 3 состояния (liked / not_liked / unknown) + копирование списка напоминания (2026-07-01)

**Проблема:** аккаунт, который лайкнул пост с >100 лайков, показывался как «не лайкнул» даже после обновления. Причина — жёсткий лимит Instagram (см. «Likers cap» в TODO): endpoint отдаёт только топ-100 ранжированных лайкнувших, за его пределами лайк невидим. Логика сверки была корректна; врал **статус** — уверенное «Нет» там, где проверить нельзя.

- **Backend (`monitoring.service.ts`):** `MonitoredPostResultItem.liked: boolean` → `status: LikeStatus` (`'liked' | 'not_liked' | 'unknown'`). `unknown` только при `partial` (`likersFetched < totalLikes`) и отсутствии в выборке — лайк за окном топ-100 исключить нельзя. `buildResults` сортирует по `STATUS_ORDER` (not_liked → unknown → liked). Summary: `notLikedCount` теперь **только подтверждённые**, добавлено `unknownCount`.
- **Frontend:** `entities/monitoring/model/types.ts` — `LikeStatus` + `unknownCount`. `monitoring-post-page.tsx` — свой `ParticipantRow` (3 бейджа: ✓Да/emerald, ✗Нет/muted, ?Неизвестно/amber) вместо переиспользования `like-check/LikeResultRow` (эта entity теперь без потребителей на фронте — check-likes фичи удалены ранее в ветке). Partial-предупреждение переписано под «Неизвестно». Карточка списка — title бейджа упоминает `unknownCount`.
- **Копирование списка напоминания** (сделано в этой же сессии до фикса): кнопка «Скопировать не лайкнувших (N)» в модалке участников кладёт в буфер готовое сообщение: приветствие (`REMINDER_GREETING`) + `postUrl` + просьба (`REMINDER_REQUEST`) + нумерованный список ФИО. В список берутся **только `status === 'not_liked'` с непустым ФИО** — `unknown` исключены (могли лайкнуть, обвинять нельзя), безымянные пропущены (подпись «N без ФИО»).
- **Гейты зелёные:** backend 100 тестов (новый `should_mark_absent_accounts_unknown_when_partial`), frontend 34 теста (copy + «Неизвестно» exclusion), lint+build обоих чисто.

---

## WhatsApp-рассылка напоминаний «поставь лайк» через Baileys (2026-06-29)

Кнопка **«Отправить напоминание»** в карточке отслеживаемого поста. По клику всем **активным** аккаунтам уходит в WhatsApp персональное сообщение «в течение 12 часов поставьте лайк + ссылка на пост». Отправитель — номер **+996990990295**, привязывается один раз по QR. Research: `.claude/research/whatsapp-baileys-broadcast.md`.

- **Почему Baileys, а не Meta Cloud API / Wazzup:** выбор пользователя — бесплатный self-hosted путь. Baileys = неофициальная TS-либа WhatsApp Web (multi-device, WebSocket). **Пинуем `baileys@6.7.23`** (dist-tag `legacy`); `latest` = `7.0.0-rcXX` (RC, в прод не берём). Доп. зависимости: `qrcode-terminal`, `pino@9` (логгер), `@types/qrcode-terminal`.
- **⚠️ Риск бана номера** за массовую отправку (главный триггер WhatsApp ML). Митигация в `WhatsappService`: последовательная очередь с **рандомной задержкой** (`WHATSAPP_MIN/MAX_DELAY_MS`, дефолт 4–12 c), **персонализация** текста (имя/username), **cap** на рассылку (`WHATSAPP_MAX_PER_BROADCAST`, дефолт 50), **`onWhatsApp`-проверка** перед отправкой, авто-стоп при disconnect (остаток помечается `skipped`, не «отправлено» — NO FALLBACKS).
- **Backend `whatsapp/`:** `WhatsappService` (Baileys lifecycle по образцу `TelegramBotService` — opt-in через `WHATSAPP_ENABLED=true`, QR в терминал, реконнект кроме `loggedOut`, сессия в `WHATSAPP_AUTH_DIR` = `.whatsapp-auth`, в `.gitignore`). DI через **интерфейс-токен `WHATSAPP_GATEWAY`** (`whatsapp.gateway.ts`, без импорта baileys) — чтобы consumers/тесты не тянули сокет-стек. Чистая логика в `whatsapp.util.ts` (`phoneToJid`/`buildReminderText`/`randomDelayMs`/`capRecipients`, юнит-тесты). `GET /api/whatsapp/status` (под JWT) → `{enabled, connected, number, lastBroadcast}`.
- **Интеграция в мониторинг:** `MonitoringService.remind(id)` (инжектит `WHATSAPP_GATEWAY`) → 404 если поста нет, **503 если WA не подключён** (fail-fast), иначе собирает активные аккаунты с телефоном, строит персональные тексты, `enqueueBroadcast` → `{recipients}`. Эндпоинт `POST /api/monitoring/:id/remind` (HttpCode 200). Доставка асинхронная (fire-and-forget очередь), итог виден в `whatsapp/status` (`lastBroadcast`), не в ответе на клик (иначе HTTP-таймаут на задержках).
- **Frontend:** `entities/monitoring` — `remind` в api, `useRemindMonitoredPost`, тип `RemindResult`. Кнопка в `monitored-post-card.tsx` (футер карточки, вне `<Link>`): confirm с числом участников (`post.checked`) → спиннер → inline «Поставлено в очередь: N» / ошибка. Тесты карточки на confirm-да/нет.
- **Гейты зелёные:** backend build+lint+**99 тестов** (whatsapp.util 6 + monitoring remind 3), frontend lint+build+**32 теста** (card 3). Живой smoke на :3100: status → `{enabled:false, number:+996990990295}`; remind на посте 7 (WA off) → **503**; remind на 9999 → **404**; status без auth → **401**.
- **TODO пользователю:** поставить `WHATSAPP_ENABLED=true`, перезапустить бэкенд, отсканировать QR из терминала телефоном с +996990990295 → `connected:true`. Реальную рассылку гонять с прогревом и малым объёмом (риск бана). Я QR не сканировал — это runtime-шаг на стороне пользователя.

---

## Время — всегда по Бишкеку (Asia/Bishkek, UTC+6) (2026-06-21)

Все даты/время в UI показываются в зоне **Asia/Bishkek** независимо от часового пояса браузера/сервера, чтобы все видели одинаковое время.

- Константа `APP_TIME_ZONE = 'Asia/Bishkek'` в `shared/lib/datetime.ts` (экспорт из `shared/lib`).
- Применена в `toLocaleString('ru-RU', { timeZone: APP_TIME_ZONE, ... })`: `entities/monitoring/lib/format.ts → formatCheckedAt` (карточка, таймлайн, lastCheckedAt) и `submissions-page → formatReceivedAt`.
- **Хранение не меняли:** backend пишет UTC-инстант (`new Date()` → Postgres `timestamp`) — это корректно; «бишкекское» только на отображении. (Хранить wall-clock Бишкека в БД намеренно НЕ стали — это ломает арифметику дат; зона фиксируется на выводе.)
- Тест `entities/monitoring/lib/format.test.ts`: UTC-полночь → `06:00` 18.06; 20:00 UTC → `02:00` 19.06 (подтверждает UTC+6 и перенос суток). Гейты зелёные (typecheck/lint/build/19 vitest).

---

## i18n удалён — UI только на русском (2026-06-21)

По просьбе пользователя слой переводов (`react-i18next` + `i18next` + `i18next-browser-languagedetector`) **полностью убран**. Текст — русскими литералами прямо в компонентах.

- Удалены: пакеты i18n из `package.json`, каталог `src/shared/i18n/` (index + locales/ru.json), импорты `import '@/shared/i18n'` из `main.tsx` и `shared/lib/test-utils.tsx`.
- Во всех ~21 компонентах убраны `useTranslation`/`t('...')`; интерполяции → шаблонные строки; динамический `t(\`submissions.status_${s}\`)` → локальная `Record<SubmissionStatus,string>` (`STATUS_LABEL`) в `submissions-page`; тернарь темы в `site-header` → литералы.
- Источник строк при инлайне — бывший `ru.json` (формулировки, выверенные по unit-тестам: department=«Подразделение», approve=«Принять», status_pending=«На модерации», whatsapp/phone invalid содержат `+996XXXXXXXXX`).
- **Гейты зелёные:** typecheck чистый, lint без новых ошибок, build (бандл 497→443 kB gzip 153→137), 15 vitest-тестов проходят (тесты искали русский текст — он теперь литералами, совпадает). Dev-сервер перебилдился, `:5174` отдаёт 200.
- Если когда-нибудь снова понадобится мультиязычность — ставить i18next заново и выносить строки в locales; сейчас намеренно YAGNI.

---

## Таймлайн истории лайков на детальной странице поста (2026-06-21)

На странице поста (`/monitoring/:id`) под таблицей результатов добавлен **таймлайн истории лайков** — как менялось общее число лайков при каждом обновлении (время + кол-во лайков + дельта: зелёным `+N` / красным `−N`).

- **Хранение:** новая сущность `MonitoredPostSnapshot` (`monitored_post_snapshot`: `monitoredPostId` FK→`monitored_post` ON DELETE CASCADE + index, `totalLikes`, `commentCount`, `capturedAt`). Миграция `CreateMonitoredPostSnapshot1781800000000` (применена в dev) с **бэкфиллом** — одна базовая точка на каждый существующий пост (`totalLikes`/`commentCount`, время = `COALESCE(lastCheckedAt, createdAt)`).
- **Запись:** в `runCheck` снимок пишется **только при изменении** `totalLikes` (или на самой первой проверке нового поста — `previousLikes === undefined`). Повторы с нулевой дельтой не пишутся (решение пользователя).
- **Чтение:** `GET /api/monitoring/:id/history` → `MonitoredPostHistoryItem[]` (oldest-first), дельта считается на бэке (`delta = null` для первой точки).
- **Frontend:** `useMonitoredPostHistory` (query key `['monitoring','history',id]`, инвалидируется в `useRefreshMonitoredPost`), компонент `entities/monitoring/ui/monitored-post-timeline.tsx` (newest-first, вертикальный rail, `TrendingUp`/`TrendingDown`, emerald/destructive).
- **Раскладка детальной страницы (`monitoring-post-page`):** сверху **таймлайн лайков**, ниже — свёрнутая строка участников «лайкнули {likedCount} из {checked}» (компонент `ParticipantsSummary`, иконки Users/Heart/ChevronRight). По клику открывается **модалка** (shared/ui `Dialog`) с полной таблицей статусов всех участников (бывший inline `ResultsList` + partial-warning, прокрутка `max-h-[60vh]`). При `checked === 0` — строка-заглушка без модалки. Тест `monitoring-post-page.test.tsx` (мок `useParams`+`fetch`): сводка скрывает таблицу до клика, открывает модалку.
- **Гейты зелёные:** backend build + 10 тестов monitoring (4 новых: baseline-снимок, снимок-только-при-изменении, дельты с null, 404 истории), frontend lint+build+15 тестов (новый `monitored-post-timeline.test`). Живой smoke: `GET /api/monitoring/5/history` → базовая точка (delta null, totalLikes 66).
- **⚠️ Инцидент (моя ошибка):** при отладке i18n-теста ошибочно выполнил `git checkout` на `ru.json` и затёр незакоммиченную версию. Восстановил по ключам из кода + формулировкам из тестов. **Стало неактуально** — см. следующую запись (i18n удалён целиком).

---

## Проверка временно ОТКЛЮЧЕНА — прямая подача заявок (2026-06-19)

По просьбе пользователя верификацию (bio-код) **временно выключили**: люди подают заявку сразу, без подтверждения владения IG. Сам verify-код НЕ удалён — выключается одним флагом.

- **Переключатель:** `VERIFICATION_ENABLED` (const) в `frontend/src/features/submit-account/ui/submit-account-form.tsx`. Сейчас `false`. При `false` форма шлёт `POST /api/submissions` (прямо в `pending`), кнопка «Отправить заявку», без шага кода. При `true` — возвращается 2-шаговый bio-flow (весь код CodeStep/requestCode/verify на месте).
- **Бэкенд:** добавлены `SubmissionsService.createDirect` (анти-дубль → `pending`) и публичный `POST /api/submissions` (@Public, throttle 5/мин). Эндпоинты request-code/verify тоже остались.
- **⚠️ При повторном включении verify:** не забыть закрыть/загейтить публичный `POST /api/submissions` (иначе спам сможет обойти проверку через него).
- **Гейты зелёные:** backend **83 теста** (+2 на createDirect), frontend **12 тестов**. Живой тест: `POST /submissions` → 201 → заявка `pending` в админке. UI Playwright: форма без шага кода, кнопка «Отправить заявку» → экран успеха.

---

## Верификация заявки кодом в IG-био (заменила DM) (2026-06-19)

DM-канал оказался нерабочим: Instagram блокирует отправку личных сообщений нашей web-cookie сессией (web — 302 redirect-loop на write-эндпоинт `direct_v2`, mobile — интегрити-блок `error_code 4415001`). Проверено вживую полным payload — не лечится кодом (это session-type стена; новый аккаунт с web-куками упрётся в то же). Чтение входящих `direct_v2/inbox` тоже отклоняется (302/400) — весь DM-API недоступен этой сессии. Зато `web_profile_info` (профиль) **читается**. Поэтому верификацию перевели на **код в «описании профиля» (bio)**.

- **Поток:** форма → «Получить код» → `requestCode` резолвит логин (`resolveUserId`), генерит 6-значный код (алфавит без 0/O/1/I) и **возвращает его UI** (код не секрет — доказательство в том, что владелец вставит его в свою «шапку»). Пользователь ставит код в bio → «Проверить» → `verify` читает профиль (`getProfileBiography`, тот же `web_profile_info`) и ищет код в био (case-insensitive). Есть → `pending` (в модерацию). Нет → 400 «код пока не найден» (до 10 попыток); истёк → 410; нет заявки → 404.
- **Бэкенд:** `InstagramService` — `sendDirectMessage` удалён; добавлены `getProfileBiography` + приватный `fetchWebProfile` (общий для resolveUserId/getProfileBiography). `SubmissionsService.requestCode` возвращает `{code, instagramUsername}`, `verify` берёт `{instagramUsername}` (код не вводится). Колонка `codeHash` → **`verificationCode`** (plaintext, не секрет; миграция `RenameSubmissionCodeColumn`). DTO `verify-code.dto` → `verify-submission.dto` (только username). bcrypt убран. Throttle request-code 5/мин, verify 10/мин.
- **Фронт:** `CodeStep` теперь показывает выданный код (моно + «Копировать») и инструкцию (Instagram → Редактировать профиль → вставить в «Описание» → «Проверить»), отсчёт 5:00, «Получить новый код» (cooldown 30с). `entities/submission`: `requestCode` отдаёт `RequestCodeResult{code}`, `verify` берёт `VerifySubmissionPayload{instagramUsername}`. i18n переписан под bio.
- **Гейты зелёные:** backend lint+build+**81 тест** (`submissions.service.spec` под bio). frontend lint+build+**12 тестов**.
- **Реальная проверка (вживую):** `request-code` для `instagram` → 200 + код (резолв через сервис реально прочитал профиль); `verify` → 400 «код не найден в био» (сервис реально прочитал чужое био и сравнил). Полный success-путь (код в био→pending) против живого IG не гонял — нужно отредактировать реальное био (это делает пользователь в своём тесте). UI проверен Playwright (мок). **Нюанс:** `web_profile_info` может временами рейт-лимититься (голый probe без www-claim получал 400; сервис с claim читает) — на это есть 10 попыток verify + перезапрос кода.

---

## Публичный доступ через cloudflared-туннель (2026-06-18)

Открыли публичный доступ к dev-сборке наружу по запросу пользователя (для саморегистрации «для всех пользователей»).

- **Vite host-gate:** в `vite.config.ts` добавлен `server.allowedHosts` из `process.env.VITE_ALLOWED_HOSTS` (csv, по умолчанию выключено = localhost-only). Для туннеля Vite запускается с `VITE_ALLOWED_HOSTS=.trycloudflare.com` (иначе Vite v8 блокирует чужой Host).
- **Туннель:** `cloudflared tunnel --url http://localhost:5180` (quick tunnel, без аккаунта). URL **эфемерный** (меняется при каждом рестарте cloudflared, без гарантий аптайма), живёт пока крутятся cloudflared + Vite(5180) + backend(3100). cloudflared бьёт в localhost:5180, поэтому `--host` не нужен; `/api` идёт через Vite-прокси на 3100.
- **⚠️ Принятые риски (пользователь выбрал осознанно):** туннель открывает **весь** dev-сервер, включая `/login` с дефолтными **admin/admin** (предлагал сменить — пользователь отказался: «оставить admin/admin») и публичный `request-code`, который шлёт реальные IG-DM (3/мин на IP → для интернета риск спама/бана усилен; для прода нужна CAPTCHA). Пароль админа НЕ менялся. Перед реальным продом: сменить admin/admin, CAPTCHA на публичные эндпоинты, named tunnel/деплой вместо quick tunnel, `trust proxy` для корректного per-IP throttle.

---

## Верификация заявки кодом в Instagram DM (2026-06-18)

Перед попаданием в модерацию заявитель должен подтвердить владение IG-логином: система шлёт 4-значный код в личные сообщения указанного Instagram-логина, код вводится в течение 5 минут. Надстройка над публичной саморегистрацией (см. раздел ниже). Research + риски: `.claude/research/instagram-dm-verification.md`.

- **⚠️ Риск (важно):** отправка DM возможна только через приватный cookie-auth API (официальный Graph API проактивные DM не умеет). Это **реальный риск бана IG-аккаунта проекта** + ненадёжная доставка не-подписчикам (падает в «Запросы сообщений»). Решение пользователя (с явным ack риска): делаем через приватный API, но через **изолированный seam `deliverCode()`** — сменить канал легко. После верификации заявка идёт в очередь модерации (не авто-создаётся).
- **Состояния заявки:** `awaiting_code` (код выслан, ждём ввод, TTL 5 мин — в админ-очереди НЕ показывается) → `pending` (верифицирована, в модерации) → `approved`/`rejected`. Поля на entity: `codeHash` (bcrypt, `select:false`), `codeExpiresAt`, `codeAttempts`, `codeSentAt`. Миграция `AddSubmissionVerification`.
- **Эндпоинты** (заменили старый `POST /submissions`): `POST /submissions/request-code` (@Public, throttle **3/мин** — каждый вызов = реальный DM), `POST /submissions/verify` (@Public, throttle 10/мин). Старый прямой create удалён.
- **Логика:** requestCode → анти-дубль (аккаунт/verified-заявка) → резолв логина (`InstagramService.resolveUserId`, `web_profile_info`) → 404 если нет → 4-зн. код (`crypto.randomInt`) → DM (`InstagramService.sendDirectMessage`, `direct_v2/threads/broadcast/text`, web→mobile fallback, один client_context чтобы retry не дублировал) → 503 если не доставлен → сохраняем awaiting_code. Повтор: cooldown 60с. verify → не найдено 404 / истёк 410 (Gone) / >5 попыток 429 / неверно 400+attempts++ / верно → pending (хеш стирается). Константы в `submissions.service.ts`. `@nestjs/common` тут **без** `TooManyRequestsException` — 429 через `new HttpException(msg, 429)`.
- **Frontend:** `submit-account` форма стала 2-шаговой: данные → `CodeStep` (4-зн. поле, обратный отсчёт 5:00, «Подтвердить», «Отправить снова» с cooldown 60с, «Изменить данные»). Resend = ремоунт `CodeStep` через `key={codeSentAt}` (чище эффекта). `entities/submission`: `useRequestCode`+`useVerifyCode` (вместо `useCreateSubmission`). Маппинг ошибок по статусам (404→логин не найден, 503→DM не ушёл, 410→истёк, и т.д.). `TFunction` импортится из `i18next` (не `react-i18next`).
- **Тесты:** backend **81 тест** (`submissions.service.spec` переписан: requestCode resolve+DM+awaiting / 404 / 503 / 409 / cooldown 429; verify верно→pending / неверно→attempts++ / истёк 410 / 429 / 404; approve verified vs awaiting). frontend **12 тестов** (`register-page.test` — 2-шаговый flow с моком обоих эндпоинтов).
- **Верификация (safe — без реальных DM):** backend smoke curl (валидация 400, старый эндпоинт 404, verify-no-pending 404, throttle 429); путь resolve→DM покрыт юнит-тестами, реальные DM не слал из-за риска бана. UI — Playwright с route-моком (форма → шаг кода с таймером 5:00 и cooldown → успех), скриншоты ОК.
- **TODO для пользователя:** реальную доставку DM нужно протестировать контролируемо на своём тестовом получателе (я не слал реальные DM). Прод: для корректного per-IP throttle за реверс-прокси нужен `trust proxy`.

---

## Публичная саморегистрация аккаунтов + модерация (2026-06-18)

Открытая (без auth) страница `/register`, где люди сами оставляют заявку на добавление инстаграм-аккаунта. Поля: **ФИО, WhatsApp (+996), Подразделение, Должность, Instagram-логин**. Решения (через AskUserQuestion): очередь + модерация, WhatsApp в формате KG +996, подразделение/должность — свободный текст. Research-заметка: `.claude/research/public-account-submission.md`.

- **Архитектура — отдельная таблица, а не запись в `accounts`:** публика пишет только в `account_submission` (статус `pending|approved|rejected`), операционная таблица `accounts` (питает проверку лайков) остаётся чистой. Backend-модуль `submissions` (entity + dto + service + controller + module + spec + миграция `CreateAccountSubmission`).
- **Эндпоинты:** `POST /api/submissions` — `@Public()` + `@Throttle(5/мин на IP)`; `GET /api/submissions`, `POST /:id/approve`, `POST /:id/reject`, `DELETE /:id` — под глобальным JWT-guard. Approve переиспользует `AccountsService.create` (`username=instagramUsername`, `phone=whatsapp`, `isActive=true`); подразделение/должность остаются только в заявке. В `AccountsService` добавлен публичный `findByUsername` (нужен для анти-дубля; `assertUsernameIsFree` теперь через него).
- **Анти-дубль:** при приёме заявки 409, если IG-логин уже есть среди `accounts` или среди pending-заявок.
- **Rate-limit:** новая зависимость **@nestjs/throttler@6.5.0** (совместима с NestJS 11, проверено по peerDeps). `ThrottlerModule.forRoot` (глобальный safety-net 120/мин) + `ThrottlerGuard` как второй `APP_GUARD`; публичный submit ужат до 5/мин через `@Throttle`. Защищённые роуты не страдают (120/мин с запасом). Прод-нюанс: за реверс-прокси понадобится `trust proxy`/кастомный tracker для реального IP — сейчас дефолтное извлечение IP.
- **Frontend:** публичная `pages/register` (отдельный layout как `/login`, экран «Спасибо» после отправки) + `features/submit-account` + `entities/submission`. Админская `pages/submissions` (под `RequireAuth`, карточки заявок со всеми полями + бейдж статуса + Принять/Отклонить/Удалить; approve инвалидирует и `accountKeys` — новый аккаунт сразу виден). Вход на обе — карточка «Заявки» на home. Новый валидатор IG-логина `shared/lib/instagram.ts` (зеркало backend regex).
- **Гейты зелёные:** backend lint+build+**75 тестов** (8 новых в `submissions.service.spec`), frontend lint+build+**12 тестов** (`register-page.test`, `submissions-page.test`). Живой smoke (curl): submit→201, дубль→409, невалид→400, approve→создал Account, throttle→429 после 5/мин. Визуальная проверка Playwright: публичная форма → экран успеха → заявка в админке со всеми полями и действиями (скриншоты ОК, тестовые данные подчищены).

---

## Лайки + комментарии на карточках мониторинга (2026-06-18)

На карточке отслеживаемого поста (`entities/monitoring/ui/monitored-post-card`) под подписью добавлена строка со счётчиками **лайков** (иконка `Heart`, берётся из уже хранимого `totalLikes`) и **комментариев** (иконка `MessageCircle`, новое поле `commentCount`).

- **Источник числа комментариев:** IG media-info endpoint (`/api/v1/media/{id}/info/`) уже дёргался в `instagram.getMediaMetadata` ради caption/thumbnail — оттуда же теперь читаем `comment_count` (best-effort, по умолчанию `0`, как и остальные метаданные — без фолбэков на фейковые данные). `MediaMetadata` расширен полем `commentCount`.
- **Хранение:** колонка `monitored_post.commentCount int NOT NULL DEFAULT 0` (entity + миграция `AddMonitoredPostCommentCount1781400000000`, применена в dev). Заполняется в `runCheck` вместе с лайками; пробрасывается в `MonitoredPostSummary` (backend DTO + frontend type).
- **Нюанс legacy-постов:** посты, добавленные до фичи, показывают `commentCount: 0` пока не нажать «Обновить данные» — refresh подтянет реальное число из IG. Это корректно (показываем реальное сохранённое значение, не подменяем).
- **Формат:** `formatCount` (`toLocaleString('ru-RU')`, группировка разрядов) в `entities/monitoring/lib/format`. i18n-ключи `monitoring.likes`/`monitoring.comments` (aria-label на счётчиках).
- **Гейты зелёные:** backend lint+build+67 тестов (расширен `monitoring.service.spec` — проверка persist+summary `commentCount`), frontend lint+build+8 тестов (новый `monitored-post-card.test` — рендер лайков/комментов). Живой smoke: `GET /api/monitoring` отдаёт `commentCount` в ответе.

---

## Список аккаунтов — карточки вместо таблицы (2026-06-12)

Виджет `accounts-table` заменён на **`accounts-grid`** — адаптивная сетка карточек (`grid gap-4 sm:grid-cols-2 xl:grid-cols-3`): 1 колонка на мобиле, 2 на планшете, 3 на десктопе. Карточка = логин/имя/телефон + бейдж статуса + переключатель active + edit/delete; в режиме редактирования карточка показывает `EditAccountRow` (раскладку перевёл в вертикальную, full-width поля). Старый виджет удалён, импорт в `accounts-page` обновлён. Неиспользуемые i18n-ключи `accounts.col_*` удалены из обеих локалей. Визуально проверено скриншотами Playwright (desktop 1280 / mobile 390) — адаптив работает.

---

## Добавление аккаунта через модалку (2026-06-12)

Форма добавления аккаунта вынесена из всегда-видимой карточки в **модальное окно**.

- Новый shadcn-компонент `src/shared/ui/dialog.tsx` (radix-ui unified package, `data-open`/`data-closed` анимации в стиле dropdown, X-close, Title/Description для a11y).
- `features/add-account` теперь экспортирует `AddAccountDialog` (кнопка-триггер «Добавить аккаунт» + Dialog + `AddAccountForm`). Кнопка размещена в `CardAction` шапки карточки «Список». Карточка с inline-формой удалена со страницы.
- `AddAccountForm` получил проп `onSuccess?` — диалог закрывается после успешного создания. Раскладка формы переведена в вертикальную (удобно в узком окне).
- Тест `accounts-page.test` обновлён: проверяет что формы нет в DOM до клика, открытие модалки, создание, авто-закрытие.
- **Защита от дублей логина:** бэкенд и так отклоняет дубликат `username` (409, регистронезависимо, `assertUsernameIsFree`). На фронте `AddAccountForm` дополнительно проверяет логин по уже загруженному списку (`useAccounts`, сравнение по нормализованному lowercase) — показывает «Такой логин уже есть в списке» и блокирует submit ещё до отправки; серверный 409 тоже маппится на это локализованное сообщение (i18n `accounts.duplicate`). Мок в тесте создания переведён на роутинг по HTTP-методу (форма теперь тоже читает список → число GET не фиксировано).

---

## Телефон у аккаунтов (2026-06-12)

К сущности `Account` добавлено обязательное поле **`phone`** в формате Кыргызстана `+996XXXXXXXXX` (regex `^\+996\d{9}$`).

- **Решение по обязательности:** телефон обязателен ВСЕГДА (колонка `NOT NULL`). Для 3 предсуществующих аккаунтов миграция `AddAccountPhone` поставила плейсхолдер `+996000000000` (валидный по формату, но явно заглушка — поправить через форму). Миграция safe-3-step: ADD nullable → backfill → SET NOT NULL.
- **Backend:** regex/normalize в `src/common/phone.constants.ts` (`normalizePhone` стрипает пробелы/дефисы/скобки → канон). `CreateAccountDto.phone` обязателен, `UpdateAccountDto.phone` опционален, оба валидируются `@Matches`. Сервис прокидывает phone в create/update.
- **Telegram-бот:** команда `/add` теперь `/add <username> <phone>` (телефон обязателен, валидируется тем же regex, пробелы стрипаются). Список `/list` показывает телефон. Тесты бота обновлены.
- **Frontend:** общий валидатор `src/shared/lib/phone.ts` (`isValidKgPhone`/`normalizeKgPhone`, держать в синхроне с бэком). Поле телефона в формах добавления/редактирования (submit заблокирован пока формат невалиден, inline-ошибка), телефон показан в строке аккаунта.
- **Гейты:** backend 49 тестов (phone.constants.spec + telegram + accounts.service), frontend 8 тестов — всё зелёное. E2E curl: без телефона→400, кривой→400, валидный со спейсами→201 (нормализован), update кривого→400.

---

## Аутентификация (2026-06-12)

Закрыли приложение за логином. Регистрации нет — единственный пользователь сидится миграцией.

- **Механика:** JWT (HS256) в **httpOnly cookie** `access_token` (`SameSite=Lax`, `Secure` только при `NODE_ENV=production`, `Max-Age` = `JWT_EXPIRES_IN` секунд). Выбор cookie, а не localStorage — фронтовый `apiFetch` уже слал `credentials:'include'`, а CORS на бэке — `credentials:true`; защита от XSS-кражи токена.
- **Backend:** модуль `users` (`User` entity: `username` unique, `passwordHash` `select:false`; `UsersService`) + модуль `auth` (`AuthService` bcrypt.compare + JWT sign, `AuthController` `POST /api/auth/login|logout` + `GET /api/auth/me`, `JwtStrategy` берёт токен из cookie, `JwtAuthGuard` зарегистрирован как **глобальный `APP_GUARD`** — все роуты защищены по умолчанию). Опт-аут только через `@Public()` (стоит на login/logout). `/api/health` и `/api` — тоже под auth (по требованию «все роуты»).
- **Seed:** миграция `CreateUser1781285357217` создаёт таблицу `user` и вставляет `admin` с bcrypt-хэшем пароля `admin` (хэш считается в рантайме миграции, raw-пароль не хранится в коде/схеме). Применена.
- **Frontend:** entity `session` (`useCurrentUser` — `me`-запрос, 401→`null`; `useLogin`/`useLogout`), `pages/login` (публичная, центрированная карточка), `features/login` + `features/logout`, `RequireAuth` в роутере (нет сессии → редирект на `/login` с запоминанием `from`), хедер показывает имя юзера + кнопку выхода. Logout чистит весь react-query кэш (`removeQueries`).
- **Env:** добавлены `JWT_SECRET` (gen: `openssl rand -hex 32`), `JWT_EXPIRES_IN` (сек, дефолт 86400), `NODE_ENV` в `backend/.env(.example)`.
- **Гейты зелёные:** backend build+lint+37 тестов (4 новых в `auth.service.spec`), frontend build+lint+8 тестов. E2E smoke через curl: 401 без токена → login admin/admin 200+cookie → /me 200 → защищённый роут 200 → logout 200; неверный пароль → 401; работает и через vite-прокси.
- **Деплой-нюанс:** при кросс-сайт проде (фронт и бэк на разных доменах без общего прокси) `SameSite=Lax` cookie не уйдёт на XHR — понадобится `SameSite=None; Secure`. Сейчас модель — общий origin / vite-прокси, поэтому Lax корректен.

---

## Переписывание фронта на React + FSD (2026-06-04)

- **Решение:** фронтенд переписан с Vue 3 + Pinia на **React 19 + TypeScript** по архитектуре **Feature-Sliced Design** (слои `app/pages/widgets/features/entities/shared`, импорты только вниз).
- **Стек:** React Router 7; TanStack Query 5 для серверного состояния (queries в `entities/*/model`, мутации в `entities/account/model` — чтобы соблюсти FSD-границы, features не импортят друг друга); Zustand 5 для темы; Tailwind v4 + shadcn/ui (зелёная тема, перенесена из проекта `auction`); i18next RU/EN (дефолт `ru`, переключатель языка в хедере).
- **Бэкенд-контракт не менялся:** `/accounts`, `/likes/check`, `/health`.
- **Spec:** `docs/superpowers/specs/2026-06-04-frontend-react-fsd-rewrite-design.md`; **Plan:** `docs/superpowers/plans/2026-06-04-frontend-react-fsd-rewrite.md`.
- **Гейты зелёные:** lint + build + test (8 unit-тестов). Добавлен Playwright smoke (`frontend/e2e/smoke.spec.ts`) — e2e прогон в отдельной сессии.

---

## Архитектурные решения

_(Важные выборы которые определяют как устроен проект. Почему именно так, а не иначе. Добавляй при принятии решения, не задним числом.)_

### _(Шаблон записи)_

- **Решение:** {краткое описание}
- **Дата:** {YYYY-MM-DD}
- **Контекст:** {какая проблема стояла}
- **Альтернативы:** {что рассматривали}
- **Почему так:** {аргументация}

### Раздельное монорепо frontend + backend

- **Решение:** фронтенд (Vue 3 + Pinia + TS) и бэкенд (NestJS + TypeORM + PostgreSQL) — две независимые директории `frontend/` и `backend/`, связаны только REST-контрактом.
- **Дата:** 2026-06-03
- **Контекст:** старт проекта, выбор структуры.
- **Альтернативы:** SSR-фреймворк (Nuxt), единый full-stack пакет.
- **Почему так:** явная граница между клиентом и сервером, независимые деплои, чистое разделение ответственности.

---

## Сделано (recent)

_(Список значимых изменений в хронологическом порядке — НОВЫЕ СВЕРХУ. Не каждый коммит — только значимые milestones.)_

- **2026-07-10** — Telegram-команда `/comments` для группы: тег не оставивших комментарий по сохранённому снимку (без запроса в IG). Поле `Account.telegramUsername` (+миграция, веб-формы, `/add [@tg]`, `/list`), `MonitoringService.getNonCommenters`, авторизация бота переписана на guard'ы уровня команд + `TELEGRAM_ALLOWED_GROUP_IDS`. Детали — секция «Telegram-команда `/comments`…» выше.
- **2026-07-10** — Telegram `/notify <ссылка>`: рассылка напоминания о посте в ЛС всем, кто нажал /start. Поле `Account.telegramChatId` (+миграция), `/start` открыт для регистрации (`linkTelegramChat`), `buildPostNotification` + `runNotify` (цикл `sendMessage` с задержкой). Детали — «Дополнение: рассылка… `/notify`» выше.
- **2026-07-09** — Статус подписки аккаунтов на @ssi.gp.kg на `/accounts` (точечная проверка по карточке + копирование не подписанных). `InstagramService.isFollowerOf` (поиск по followers цели), колонки `account.isSubscribed/subscriptionCheckedAt`, `POST /accounts/:id/subscription/refresh`. Детали — секция «Статус подписки…» выше.
- **2026-07-09** — Комментарии наших аккаунтов на странице поста: `InstagramService.getPostComments` (web comments feed), снимок в `monitored_post.comments jsonb`, секция «Комментарии» на детальной странице. Детали — секция «Комментарии наших аккаунтов…» выше.
- **2026-06-29** — WhatsApp-рассылка напоминаний «поставь лайк» через Baileys: кнопка в карточке поста → персональные сообщения активным аккаунтам (12 часов + ссылка) с анти-бан очередью. Backend-модуль `whatsapp/` (Baileys, DI через `WHATSAPP_GATEWAY`), `POST /api/monitoring/:id/remind`, `GET /api/whatsapp/status`. Детали — секция «WhatsApp-рассылка…» выше.
- **2026-06-12** — Список аккаунтов переведён с таблицы на адаптивные карточки (`accounts-grid`) + клиентская защита от дублей логина. Детали — секции «Список аккаунтов — карточки» и дубли в модалке выше.
- **2026-06-12** — Добавление аккаунта вынесено в модалку (новый `Dialog` в shared/ui + `AddAccountDialog`). Детали — секция «Добавление аккаунта через модалку» выше.
- **2026-06-12** — Поле `phone` (+996 формат, обязательное) у аккаунтов: backend (entity+миграция+DTO+бот), frontend (формы+валидация+отображение). Детали — секция «Телефон у аккаунтов (2026-06-12)» выше.
- **2026-06-12** — Аутентификация (JWT в httpOnly cookie, без регистрации, seed `admin/admin`, глобальный guard на все роуты, страница логина + logout на фронте). Детали — секция «Аутентификация (2026-06-12)» выше.
- **2026-06-03** — Проверка лайков. Backend: `InstagramService` (cookie-auth из env, web `www.instagram.com/api/v1/media/{id}/likers/` + mobile fallback `i.instagram.com`, кэш www-claim, native fetch — без axios), util `extractShortcode` + `shortcodeToMediaId` (base64 алгоритм), `LikesService` (активные аккаунты vs likers, lowercase-сверка), `POST /api/likes/check {postUrl}`. Подход скопирован из `sale_scout/ss-video-analysis/scraper` (там cookie-based приватный API). Frontend: `CheckView.vue` (`/check`) — инпут ссылки, таблица результатов (лайкнул да/нет), сводка + предупреждение про cap likers. 21 backend unit-тест. Error-пути проверены вживую (400 на плохой url, 503 «cookies not configured»). **Нужны IG cookies в `backend/.env`** для реальной проверки.
- **2026-06-03** — UI-редизайн на **Tailwind v4 + shadcn-vue** (reka-ui, lucide-vue-next). Установлен `@tailwindcss/vite`, init shadcn-vue (neutral, css-vars в `src/assets/main.css`), компоненты в `src/components/ui/*` (button/input/label/card/table/badge/switch/skeleton). Новый app-shell (`App.vue`: sticky header, бренд, nav, переключатель тёмной темы через `composables/useColorMode.ts`). HomeView — hero + карточки (статус backend, переход к аккаунтам). AccountsView переписан на Card/Table/Switch/Badge/Skeleton. Тёмная тема работает. Визуально проверено скриншотами (light+dark). Удалён orphan `assets/base.css`.
- **2026-06-03** — CRUD для инстаграм-логинов (`accounts`). Backend: entity `Account` (username unique, нормализуется trim+lowercase), DTO с class-validator + `@Transform` (нормализация username до валидации), `AccountsService`/`Controller` (`/api/accounts`, GET/POST/PATCH/DELETE), миграция `CreateAccount` применена. Дедуп username case-insensitive (409), валидация (400), 404 на missing, 204 на delete. Frontend: `api/accounts.ts` + расширенный `http.ts` (apiPost/Patch/Delete, парсинг Nest-ошибок), Pinia store `accounts`, страница `AccountsView.vue` (`/accounts`) — список/добавление/inline-edit/toggle active/удаление. 8/8 backend unit-тестов. Live CRUD smoke-test через прямой API и через Vite-проксю пройден. Чекинг лайков/авторизация — следующий шаг (пользователь покажет).
- **2026-06-03** — Scaffold `frontend/` (Vue 3.5 + Pinia 3 + TS + Vue Router + Vitest + Playwright + ESLint/Prettier через create-vue 3.22) и `backend/` (NestJS 11 + TypeORM 1.0 + pg + @nestjs/config + class-validator). Связал фронт↔бэк: backend под префиксом `/api` + CORS на `FRONTEND_ORIGIN`, frontend проксирует `/api` в Vite на `VITE_API_PROXY_TARGET`. Добавлен `/api/health` + Pinia store `health` + HomeView показывает статус коннекта. Live smoke-test пройден: `localhost:5173/api/health` → backend → `{status:ok}`. Все gates зелёные (build/lint/test обе стороны).
- **2026-06-03** — Инициализирован Claude Code: создан CLAUDE.md, STRUCTURE.md, MEMORY.md, TESTING-SKILL.md, `.claude/rules/*`.

---

## В работе сейчас

_(Что запущено прямо сейчас, не доделано. Если ничего — удали секцию.)_

- _(пусто)_

---

## TODO / в планах

_(Не коммит-уровень задачи, а крупные блоки. Мелочи — в таск-трекере.)_

- **IG cookies:** вставить реальные значения сессии в `backend/.env` (INSTAGRAM_SESSIONID, INSTAGRAM_CSRFTOKEN, ds_user_id, mid, ig_did, datr, rur). Без них `/api/likes/check` отдаёт 503. Значения брать из залогиненной сессии браузера (как в `ss-video-analysis/scraper`).
- **Likers cap (исследовано 2026-07-01, окончательно):** Instagram отдаёт **максимум 100** лайкнувших за запрос, ранжированных по follow-связи (`follow_ranking_token`), **без курсора пагинации**. Проверено эмпирически на посте с 189 лайками: и web (`www`), и mobile (`i.instagram.com`) `/api/v1/media/{id}/likers/` вернули ровно 100, `next_max_id` отсутствует; старый GraphQL-запрос лайков (`query_hash=d5d763b1…`) **мёртв** (отдаёт HTML). **Вывод: дозабрать лайкнувших сверх топ-100 нельзя** — данных нет ни на одном доступном по cookie endpoint. Единственный операционный обход: мониторящему аккаунту фолловить отслеживаемых, чтобы их лайки поднялись в топ-100 ранжирования (не гарантировано, кодом не решается).
- `git init` + первый commit (проект ещё не под git).
- Заполнить описание проекта и критичные user flows в CLAUDE.md.

---

## Известные проблемы / ограничения

_(Баги которые не фатальные но известны. Ограничения окружения. Гейты которые блокируют прогресс.)_

- **Local dev DB:** на этой машине Homebrew-Postgres, дефолтный суперюзер — `mak` (trust-auth, без пароля). Для проекта создан отдельный role `postgres`/`postgres` (LOGIN CREATEDB) и БД `control_like` (owner postgres), чтобы дефолты из `backend/.env.example` работали из коробки. На других машинах — поправить `backend/.env`.
- Backend подключается к БД на старте (TypeORM eager) — без живого Postgres `npm run start` упадёт явной ошибкой (это by design, NO FALLBACKS).

---

## Что НЕ работает как ожидалось (анти-решения)

_(Подходы которые пробовали и отказались. Чтобы не повторять.)_

- _(пусто)_

---

## External integrations — состояние

_(Если проект зависит от внешних API — здесь их состояние, rate limits, issues, деградации.)_

- Instagram private API (cookie-auth) — нужны cookies в `backend/.env`.
- Telegram Bot API (grammY) — опционален, нужен `TELEGRAM_BOT_TOKEN`. `TELEGRAM_ALLOWED_IDS` (личка, управление) + `TELEGRAM_ALLOWED_GROUP_IDS` (группа, `/comments`). Авторизация — на уровне команд (не глобальный middleware).
- WhatsApp (Baileys, неофициальный WhatsApp Web) — опционален, `WHATSAPP_ENABLED=true` + QR-пейринг номера +996990990295. Сессия в `backend/.whatsapp-auth` (вне git). Риск бана при массовой отправке — есть анти-бан очередь (задержки/персонализация/cap). `baileys@6.7.23` (не RC 7.x).
- Auth: локальный JWT, внешних провайдеров (OAuth) нет.

---

## Последняя сессия — summary

_(Короткий дамп предыдущей сессии. Обновляется в конце каждой сессии, перезаписывается целиком.)_

- **Дата:** 2026-06-03 08:09:09
- **Что делали:** инициализация проекта через `/init-full` — сгенерированы файлы правил и документации.
- **Что не успели:** _(пусто)_
- **Блокеры:** _(нет)_
- **Next:** заполнить специфику проекта в `CLAUDE.md` (описание, критичные flows), scaffold `frontend/` и `backend/`, начать разработку.

---

## Правила ведения MEMORY.md

1. **Обновляй в конце задачи, не в начале.** В начале — читай.
2. **Архитектурные решения — только важные.** Не пиши каждое мелкое решение.
3. **Recent ограничивай 20-30 записями.** Старое удаляй или переноси в `history/` если очень нужно.
4. **Known issues фиксируй сразу** — потом забудешь.
5. **Не дублируй git log** — это про "что" и "почему", а не "какой commit hash".

---

## Telegram-бот (2026-06-04)

Добавлен Telegram-бот как второй интерфейс к бэкенду (модуль backend/src/telegram/).
- Стек: grammY напрямую (не nestjs-telegraf — Nest 11 peer-dep риск), long-polling, NestJS lifecycle.
- Команды: /start /help /add /list /remove /check. Переиспользует AccountsService + LikesService (общий список с вебом).
- Доступ: whitelist по TELEGRAM_ALLOWED_IDS (CSV). Бот опционален: без TELEGRAM_BOT_TOKEN не стартует (лог-warning).
- Логика в TelegramCommandsService (11 unit-тестов), grammY-обвязка в TelegramBotService (без unit-теста by design).
- Общие regex в src/common/instagram.constants.ts (username + post URL) используются в DTO и боте.
- Spec: docs/superpowers/specs/2026-06-04-telegram-bot-design.md; Plan: docs/superpowers/plans/2026-06-04-telegram-bot.md.

---

## Проверка/обновление сессии Instagram (2026-06-13)

Индикатор статуса подключения к Instagram в шапке + модалка обновления кук без перезапуска бэкенда.
- **Хранилище кук:** перенесены из `.env` в БД (таблица `app_setting`, generic key/value). `SettingsModule`/`SettingsService` с in-memory кэшем (`onModuleInit` грузит всё, `setMany` инвалидирует). Миграция `SeedInstagramSettings1781290000000` сидит `instagram.*` из env при первом старте. **Важно:** теперь источник правды — БД, не env; `INSTAGRAM_*` в `.env` нужны только для первичного сида.
- `InstagramService.cookies()` читает из settings; `checkConnection()` пробит **web**-эндпоинт `www.instagram.com/api/v1/users/{ds_user_id}/info/` (web-сессия живёт на web API, не на i.instagram.com — mobile current_user отдаёт генерик-fail). Возвращает `{status: ok|expired|error, username?}`.
- Эндпоинты (под JWT): `GET /api/instagram/status`, `GET/PATCH /api/instagram/cookies`. Канон полей кук — `src/instagram/instagram.cookies.ts` (одна точка правды для сервиса/миграции/DTO).
- Протухание: 401 от likers несёт код `INSTAGRAM_SESSION_EXPIRED` → фронт авто-открывает модалку (`entities/instagram/isInstagramSessionExpired`).
- Фронт: `entities/instagram` (status/cookies/update + парсер cookie-строки), `features/instagram-connection` (карточка статуса `InstagramConnectionCard` на главной рядом с Backend + модалка `InstagramConnectionDialog`, примонтирована глобально в `AppLayout` router-provider), `shared/store/instagram-modal-store` (zustand, общий флаг — открывают и карточка, и check-likes onError). Модалка: 8 полей кук (sessionid/csrftoken обязательны) → Save → re-check. (Статус был в шапке — перенесён на главную по просьбе. Блок вставки cookie-строки и поле mobile_user_agent убраны по просьбе — `mobile_user_agent` остаётся в БД дормантным, mobileHeaders фолбэчит на DEFAULT_MOBILE_UA.)
- **Known limitation:** куки в БД в plaintext (как было в `.env`, single-admin internal tool). Шифрование не делали (YAGNI).
- Проверено в браузере (Playwright): ok→expired→модалка с префиллом→restore. Spec: `.claude/research/instagram-connection-check.md`.

---

## Мониторинг постов (2026-06-13)

Персистентная история отслеживаемых постов — **заменила** разовую страницу «Проверка лайков» в вебе (бэкендовый `/likes/check` остался для Telegram-бота).
- **Backend `monitoring/`**: сущность `MonitoredPost` (shortcode unique, `thumbnail` bytea select:false, `likers` jsonb-снимок). `MonitoringService` create/refresh/list/detail/remove/getThumbnail. Результат считается динамически: снимок `likers` vs текущие активные аккаунты, **не лайкнувшие сверху**. Дедуп по shortcode (повторный POST = обновление). Миграция `CreateMonitoredPost1781300000000`.
- **Превью**: `InstagramService.getMediaMetadata` (caption + thumbnail url через web `media/{id}/info/`) + `downloadImage` → превью **скачивается в БД (bytea)**, не протухает; перекачивается при refresh. Метаданные best-effort (лог + null, не падаем). Отдаётся `GET /api/monitoring/:id/thumbnail` (binary, `@Res`, JWT-cookie уходит с `<img>`).
- **Важно про доступность IG**: лайки/метаданные доступны не для всех постов (старые/ограниченные дают 502/400). Для теста брал доступный пост из explore-ленты сессии (`media/{id}/likers/` каплит выборку на 100).
- **Frontend**: `entities/monitoring` (api/queries/mutations + `MonitoredPostCard`), `pages/monitoring` (сетка карточек + добавление), `pages/monitoring-post` (детально + «Обновить данные», переиспользует `LikeResultRow` из `entities/like-check`). Home-карточка «Проверка лайков» → «Мониторинг». Add/refresh при протухшей сессии открывают модалку кук (как раньше check-likes).
- **Удалено**: `pages/check`, `features/check-likes`, `widgets/likes-result`, `likesApi`. Spec: `.claude/research/monitoring-posts.md`.
- **Code-review хардненинг (2026-06-13)**: `create()` берёт shortcode через `extractShortcode` (нет двойного `getPostLikers`) + ловит unique-violation (идемпотентность под гонкой); `toDetail` считает `buildResults` один раз; `summary.partial` (likersFetched<totalLikes) → UI каветит «не лайкнул» (карточка `*`, детально — amber-баннер). `checkConnection`: `response.json()` в try (контракт never-throws); `wwwClaim` сбрасывается в `updateCookieValues`. `ds_user_id` обязателен (DTO `@IsNotEmpty` + форма required) — нужен для probe. Превью грузится через **authenticated fetch → blob URL** (`MonitoredThumbnail`, credentials + revoke + version-cache-bust) вместо `<img src=/api>` — работает cross-origin и не кэшируется после refresh. **Глобальный 401-redirect**: api-клиент зовёт `setUnauthorizedHandler` на code-less 401 (истёкший JWT), `QueryProvider` чистит сессию → RequireAuth редиректит на /login (IG-401 несёт `code` → не триггерит).

---

## Деплой: rsync `--delete` (2026-07-17)

`deploy.sh` заливал код через `rsync -az` **без** `--delete`. Локально удалённые/переименованные файлы оставались на сервере и ломали **чистую** Docker-сборку: осиротевший `widgets/accounts-grid/accounts-grid.tsx` (переименован в `accounts-table`) импортировал уже удалённый `AccountIdentity` → `tsc` в контейнере падал с `TS2305`. Локальный `npm run build` при этом **проходил** — `tsc -b` инкрементальный, стейл `.tsbuildinfo` не перепроверял файл; в чистом контейнере кэша нет.

**Фикс**: `rsync -az --delete` в `deploy.sh`. `--exclude`-пути (`.env`, `node_modules`, `dist`, `.whatsapp-auth`) `--delete` не трогает — они защищены. Урок: перед деплоем проверять сборку в чистом состоянии (`rm -rf dist *.tsbuildinfo && npm run build`), не полагаться на инкрементальный кэш.

---

## User.role (2026-07-17)

Добавлено поле `role: 'admin' | 'user'` в сущность `User` (varchar, default `'user'`). Миграция `AddUserRole1782500000000`: колонка + `UPDATE "user" SET role='admin'` (все существовавшие до ролей юзеры = полный доступ → admin; seed-админ включительно). Роль возвращается из `validateCredentials` и `JwtStrategy.validate` → попадает в ответы `/auth/login` и `/auth/me`. В JWT роль **не** кладём — `JwtStrategy` перечитывает юзера из БД каждый запрос, так роль всегда свежая. Фронт: `SessionUser.role` (тип синхронизирован). **Scope: field + login only** — доступ по ролям пока НЕ энфорсится (нет `@Roles`-гарда). Регистрации app-юзеров нет (страница `/register` — это заявка на аккаунт, submission), юзеры создаются только seed-миграцией.

---

## Account.position — "Должность" (2026-07-17)

Добавлено поле `position: string | null` в `Account` (nullable, миграция `AddAccountPosition1782600000000` — без бэкфилла, существующие аккаунты остаются пустыми). Раньше "Должность" была только в заявке (`AccountSubmission.position`) и терялась при аппруве — теперь `SubmissionsService.approve` переносит её в аккаунт. DTO create/update: `position?` (optional, trim, maxLength 255). Фронт: колонка «Должность» в таблице (после ПССИ, COLUMN_COUNT 8→9), поле в формах добавления/редактирования, строка в details-диалоге, добавлено в поиск (haystack). Пустое поле в форме → undefined (не трогаем; как fullName). Vertical slice DB→API→UI, проверено e2e (legacy=null, create с position персистится).

---

## Боковое меню (app-sidebar) (2026-07-17)

`widgets/site-header` (шапка: лого + дропдаун юзера) заменён на `widgets/app-sidebar`. Навигация вынесена в боковую панель: лого «Control Like» + пункты Главная / Аккаунты / Мониторинг / Заявки / О программе (NavLink, активный пункт — `bg-primary/10 text-primary`, `/` с `end`) + футер (юзер, переключатель темы, выход). `AppLayout` (router-provider): на `lg+` фикс-рейл `w-64` + контент со сдвигом `lg:pl-64`; на мобиле — slide-over drawer с бэкдропом, открывается гамбургером в `SidebarMobileHeader`, закрывается по тапу пункта/бэкдропу/крестику/Esc (без route-change эффекта — линтер `react-hooks/set-state-in-effect`). Домашняя страница со статус-карточками (Backend/Instagram) и быстрыми ссылками не тронута. Проверено скринами (desktop home/accounts active-state, mobile closed/drawer). Тест: `sidebar-content.test.tsx`.

---

## Страница «Обо мне» + управление пользователями (2026-07-17)

Новая страница `/me` (`pages/about-me`, пункт «Обо мне» в сайдбаре): read-only профиль текущего юзера (логин, роль, «В системе с»). Для админа ниже — секция «Пользователи» (`features/manage-users`): список всех + форма добавления (логин/пароль/роль) + удаление (кроме своей строки).

**Backend**: включён отложенный энфорсмент ролей — `@Roles(...)` (`auth/decorators/roles.decorator`) + `RolesGuard` (`auth/guards`, читает `request.user.role`, роут без `@Roles` открыт любому аутентифицированному). `UsersController`: `GET /users/me` (любому), `GET /users` / `POST /users` / `DELETE /users/:id` — `@Roles('admin')` через `@UseGuards(RolesGuard)`. `UsersService`: `findAll`/`create`(bcrypt rounds 10, нормализация username как в login, 409 на дубль)/`remove`(404). Пароль-хеш никогда не отдаётся (контроллер мапит в `toProfile`). Self-delete запрещён (400) → админ не может залочить систему. Миграция не нужна (колонка role уже есть).

**Frontend**: `entities/user` (api/queries/mutations: useMyProfile, useUsers(enabled), useCreateUser, useDeleteUser). `useUsers` с `enabled` — не дёргает `/users` для не-админа (иначе 403). Проверено e2e: create→login как новый юзер→`/users` 403 (энфорсмент)→admin delete 204; self-delete 400. Тесты: users.service.spec, roles.guard.spec, about-me-page.test.

---

## Home → «Обо мне» (2026-07-17)

По просьбе home-страница стала «Обо мне»: роут `/` рендерит `AboutMePage` (профиль + для админа управление пользователями). Удалено: `pages/home` (дашборд), `entities/health` (карточка Backend-статуса — использовалась только домашней), `InstagramConnectionCard` (ручная карточка «Обновить cookie», тоже только на home). Отдельный роут `/me` и пункт «Обо мне» в сайдбаре убраны — теперь это «Главная». `InstagramConnectionDialog` остаётся в AppLayout и авто-открывается при 401 от Instagram.

**Регрессия (озвучена пользователю)**: проактивного входа «Обновить cookie» больше нет — куки-модалка открывается только автоматически при неудачной IG-операции. При необходимости вернуть ручной вход (на страницу «Аккаунты» или в футер сайдбара).

---

## PageContainer — единый контейнер страниц (2026-07-17)

`shared/ui/page-container.tsx` — общий каркас страниц: `<PageContainer title description>{children}</PageContainer>` рендерит `<section space-y-8>` + заголовок `h1 text-3xl` + опциональное описание `p max-w-2xl text-muted-foreground`. Причина: страницы разъезжались (h1 то `text-2xl`, то `text-3xl`; `space-y-6` vs `space-y-8`; описание с/без `max-w-2xl`). Переведены: about-me (=главная), accounts, monitoring, submissions, about. Не тронут `monitoring-post` — это детальная страница с back-навигацией, а не титульная. Тест: `page-container.test.tsx`.

---

## «Аккаунты» → «Пользователи» + убран блок управления юзерами (2026-07-17)

Терминология: раздел отслеживаемых Instagram-аккаунтов в **UI** переименован «Аккаунты» → «Пользователи» (сайдбар, заголовок страницы, шапка таблицы «Пользователь», «Добавить пользователя», empty-state, тексты на monitoring-post/about/submissions). **Код НЕ трогали**: сущность `Account`, роут `/accounts`, `entities/account`, `AccountsTable`, `accountsApi` — всё осталось. НЕ переименованы (это реальный IG-аккаунт, не сущность списка): публичная форма `submit-account`/`register` («твой аккаунт», «Аккаунт Instagram»), таргет подписки `наш аккаунт @ssi.gp.kg`.

Блок «Пользователи» (управление логин-юзерами) с главной **убран** — `features/manage-users` удалён, `<UsersManagement>` снят с about-me. Оставлено «на потом» по просьбе: бэкенд `/users` + `@Roles`/RolesGuard + role-поле + `entities/user` (хуки useUsers/useCreateUser/useDeleteUser — сейчас без консьюмера, useMyProfile используется профилем). Главная теперь = только read-only профиль.

---

## PageContainer на всех страницах + слоты back/actions (2026-07-17)

`PageContainer` расширен: `back?` (слот для back-ссылки над заголовком) + `actions?` (справа от title). Применён к последней странице без него — `monitoring-post` (title «Отслеживаемый пост», back «К списку», actions = «Обновить данные»). Теперь все страницы в app-shell единообразны: about-me/accounts/monitoring/submissions/about/monitoring-post. login/register — отдельные центрированные auth-экраны вне shell, PageContainer не используют (by design). Профиль на главной = компактная центрированная карточка (аватар + логин + бейдж роли + строки), а не растянутая таблица.

---

## Полноширинный контент (2026-07-17)

По просьбе убрана центровка/ограничение ширины: `AppLayout` `<main>` было `mx-auto max-w-5xl px-4 py-8` → стало `px-4 py-6 sm:px-6` (full-width, минимальные боковые отступы). Теперь таблицы/сетки/карточки на всех страницах занимают всю ширину рядом с сайдбаром, а не зажаты по центру в 1024px. Карточка профиля («Обо мне») переделана из центрированной `max-w-md` в full-width: шапка (аватар+логин+бейдж роли слева) + 3 колонки-стата (Логин/Роль/В системе с). Таблица «Пользователи» теперь показывает все колонки без обрезки.

---

## Ребрендинг: "nod" + монохром + dark-only (2026-07-17)

**Бренд (UI)**: «Control Like» → «nod» (сайдбар, mobile-header, `<title>`, текст about-page). Внутренние идентификаторы НЕ трогали — package.json (`control-like-frontend/backend`), сервис `control-like-backend`, БД `control_like`, docker, домен, deploy-пути остались (переименование инфраструктуры рискованно; это была смена бренда, а не проекта целиком).

**Палитра**: зелёная OKLCH-тема (hue ~145-150) → монохром (chroma 0, серый/чёрный/белый) в `src/app/styles/index.css` (`:root` + `.dark`). `--primary` в dark ≈ near-white (0.92) → кнопки белые с тёмным текстом, активный пункт сайдбара `bg-accent`. Убраны все зелёные (`emerald`) акценты → `text-foreground`/`text-muted-foreground`. **`--destructive` оставлен красным** — единственный не-серый цвет, только для ошибок/удаления/«Не подписан»/«Выйти» (озвучено пользователю; при желании тоже сделать серым).

**Dark-only**: `<html class="dark">` в index.html (без вспышки светлой темы, без переключения). `features/theme-toggle` удалён (стор + кнопка из футера сайдбара). Тест theme-store удалён вместе с фичей.

**Логотип**: герб организации (Сот аткаруучулар кызматы / ПССИ) → `frontend/public/logo.png` (552×626, ~490KB). Используется как favicon (`index.html`), лого в сайдбаре, mobile-header и на экранах login/register (заменил Heart-иконку lucide). Цветной герб на монохромном фоне = единственный цветной акцент (бренд-марка). Heart больше нигде не используется.

**Уточнение бренда**: «nod» → «SSI» (по просьбе, совпадает с гербом ССИ и папкой проекта). Заменено везде: сайдбар, mobile-header, `<title>`, about-page, alt лого. «nod» больше не используется.

---

## Аватар пользователя + read-only для не-админов (2026-07-18)

**Аватар**: `shared/ui/user-avatar.tsx` — инициалы логина (первые 2 буквы) в сером кружке (bg-muted). Заменил иконку UserRound в профиле («Обо мне», size-16) и в футере сайдбара (size-6). Загрузки картинок нет — инициалы вместо фото.

**Мутации только для админа**. Backend: `@Roles('admin')` + `@UseGuards(RolesGuard)` на всех write-эндпоинтах — accounts (POST/PATCH/DELETE/subscription-refresh), monitoring (POST/refresh/remind/DELETE), submissions (approve/reject/DELETE — но публичные submit/verify остались @Public), instagram (PATCH cookies). GET-ы открыты любому аутентифицированному. Frontend: хук `useIsAdmin()` (entities/session) гейтит UI — скрыты «Добавить пользователя», колонка «Действия» (edit/delete), toggle → статичный бейдж, кнопка refresh подписки, add-форма мониторинга + delete/remind карточек + refresh поста, кнопки модерации заявок. E2E: не-админ 200 на GET, 403 на все write; UI полностью read-only. Тесты pages подмокивают `/auth/me` админом.

**Аватары в таблице**: `UserAvatar` улучшен — инициалы по словам (первые буквы двух слов, напр. «Курманалиева Гульнура»→«КГ»; одно слово→первые 2 буквы). Добавлен в колонку «Пользователь» таблицы (аватар слева от @username/ФИО), `name={fullName || username}`. Используется единообразно: профиль, футер сайдбара, строки таблицы.

---

## Авто-провижн логинов + форс-смена пароля (2026-07-18)

**Логины для трекаемых людей**: у каждого `Account` с `telegramUsername` заводится app-логин (username = telegram-логин, пароль `123456`, role `user`, `mustChangePassword=true`). Без telegram — логина нет. `UsersService.ensureForTelegramUsername` (идемпотентно, ловит 23505). Вызывается из `AccountsService.create/update/linkTelegramChatByUsername` (AccountsModule импортит UsersModule). Существующие — бэкфилл в миграции `AddUserMustChangePassword1782700000000` (колонка `mustChangePassword` + INSERT логинов из account.telegramUsername, один bcrypt-хеш «123456» на всех).

**Форс-смена пароля**: `mustChangePassword: boolean` в User → в `AuthenticatedUser` (`/auth/me`) и `SessionUser`. `POST /users/me/password` (`ChangePasswordDto` newPassword min6; любой аутентифицированный, не @Roles) → hash + сброс флага. Фронт: `features/change-password` — `ChangePasswordDialog` (монтируется в AppLayout, `open = session.mustChangePassword`, `hideClose` + preventDefault на Esc/outside — закрыть нельзя; поля новый+повтор, проверка совпадения). `useChangePassword` инвалидирует сессию → флаг спадает → диалог исчезает. `DialogContent` получил проп `hideClose`.

E2E проверено: provisioned zhanysh_dev (из account zhkanybekuulu, tg=zhanysh_dev) логинится 123456 → mustChangePassword true; create-hook на новом account с tg → авто-логин; смена пароля → флаг false, старый 401 / новый 200.

---

## Редактирование роли из UI (2026-07-18)

Админ может менять роль пользователя. Backend: `PATCH /users/:id/role` (`UpdateUserRoleDto` role IN admin/user, @Roles('admin')), `UsersService.changeRole`. Блок: нельзя менять СВОЮ роль (400) — как self-delete, чтобы не залочиться. Frontend: вернул `features/manage-users` (был удалён) — теперь на «Обо мне» для админа: список логинов + аватар-инициалы + дропдаун роли (Пользователь/Администратор) + удаление. Своя строка: дропдаун и удаление disabled. `entities/user`: `useUpdateUserRole` + `usersApi.updateRole` (apiPatch). E2E: PATCH admin↔user ok, self-change 400, invalid role 400.

**Смена роли и на странице «Пользователи»** (2026-07-18): в таблице аккаунтов добавлена колонка «Роль» (только админ) — `features/manage-users/AccountRoleSelect`. Роль живёт на логине (login = telegramUsername), таблица тянет `useUsers(isAdmin)` и матчит по `account.telegramUsername === user.username`. Есть логин → дропдаун (правит через useUpdateUserRole), нет → «—». Своя строка disabled. columnCount у админа стал 10 (Роль + Действия). Редактирование роли теперь в двух местах: блок на «Обо мне» (список логинов) и колонка на «Пользователи» (по людям).

**Упрощение таблицы «Пользователи»** (2026-07-18): в ячейке «Пользователь» акцент на ФИО (жирным), `@логин` — вторично мелким (нет ФИО → логин становится первичным); строка TG убрана. Из таблицы убраны колонки ПССИ/Должность/Телефон/ПИН/Дата рождения — они открываются в модалке `AccountDetailsDialog` по клику на строку (там все поля). Колонки таблицы: Пользователь / Подписка / Статус (+ Роль, Действия для админа), columnCount 3/5. `formatBirthDate` больше не импортится в таблице.

**После review-code** (2026-07-19): вынесен общий `features/manage-users/RoleSelect` (использует UsersList и AccountRoleSelect — убран дубляж селекта/selectClass), в нём же показ ошибки смены роли (`updateRole.error.message` под селектом). Добавлен тест `account-role-select.test.tsx` (—/дропдаун/self-disable/PATCH). Тесты фронта: 48.

**Блок «Пользователи» убран с главной** (2026-07-19): `UsersManagement`/`UsersList`/`AddUserForm` удалены (смена роли теперь на странице «Пользователи» через AccountRoleSelect/RoleSelect). «Обо мне» = только профиль. В `features/manage-users` остались только `AccountRoleSelect` + `RoleSelect`. Бэкенд `/users` create/delete и хуки `useCreateUser`/`useDeleteUser` остались в коде (без UI-консьюмера) — добавление/удаление логинов из UI больше недоступно (создание идёт авто-провижном из аккаунтов).

**Страница «Пользователи» → справочник по людям** (2026-07-19): колонки Пользователь(только ФИО, без @логина)/ПССИ/Должность/Дата рождения/Статус(+Роль/Действия для админа), columnCount 5/7. Убраны: колонка Подписка, фильтр подписки, @логин из ячейки, кнопка «Скопировать не подписанных». Полные данные — в модалке `AccountDetailsDialog` по клику.
**Подписка → на мониторинг (TODO)**: функционал подписки НЕ удалён, а зарезервирован под перенос на страницу мониторинга: `features/account-subscription` (бейдж+refresh по аккаунту) остался в коде без консьюмера; кнопка «Скопировать не подписанных» вынесена в новую фичу `features/subscribe-reminder` (self-contained через useAccounts), сейчас нигде не отрендерена. Следующий шаг — разместить их на monitoring page.

**Убрана колонка «Статус»** (2026-07-19): из таблицы «Пользователи» убраны колонка Статус (ToggleAccountSwitch), фильтр по статусу, selectClass, matchesStatus/StatusFilter. Колонки: Пользователь/ПССИ/Должность/Дата рождения (+Роль/Действия админ), columnCount 4/6. Остался только поиск. `features/toggle-account` оставлен в коде без консьюмера (резерв под перенос, как account-subscription/subscribe-reminder).

**Tooltip** (2026-07-19): `shared/ui/tooltip.tsx` (radix Tooltip, тёмная тема: bg-popover/ring). `TooltipProvider` смонтирован в `app/index.tsx` (и в `renderWithProviders` для тестов — иначе radix кидает «must be used within TooltipProvider»). Повешены на кнопки «Изменить» (accounts-table) и «Удалить» (DeleteAccountButton) в колонке «Действия».

**Мониторинг = хаб (Instagram + Подписки + Посты)** (2026-07-19): страница `/monitoring` перестроена в 3 stacked-карточки. (1) `InstagramConnectionCard` (восстановлен в features/instagram-connection): статус `useInstagramStatus` + кнопка «Обновить cookie» (admin, открывает app-wide модалку через useInstagramModalStore). (2) `widgets/subscription-check` `SubscriptionCheck`: список активных аккаунтов + `AccountSubscription` (readOnly=!admin) на каждого + `CopyNonSubscribersButton`. (3) Посты — как были, обёрнуты в Card. Иконка Instagram: `AtSign` (в lucide нет `Instagram` в этой версии). Задействованы ранее зарезервированные account-subscription + subscribe-reminder. `features/toggle-account` (переключатель активности) всё ещё без консьюмера — статус активности из UI пока никуда не вынесен.

**Виральные видео → модалка на «Мониторинге»** (2026-07-30): страница `/scraper` удалена целиком (`pages/scraper`), пункт сайдбара «Виральные видео» (Flame) убран — скрапер стал четвёртой плиткой на `/monitoring` (предметная область та же, Instagram). Композиция страницы опущена в widget: `widgets/viral-videos` публично экспортирует теперь ТОЛЬКО `ViralVideosPanel` (форма хештега + секции по сборам); `ViralVideos` (секция одного сбора) стал внутренней деталью слайса — снаружи его больше никто не импортирует. Плитка `ViralVideosTile` — inline в `monitoring-page.tsx` по конвенции файла, `wide` (max-w-4xl) под сетку видео в 4 колонки, локальный state без `param` (страницы-детали у скрапера нет, переоткрывать модалку по URL некому). Сводка плитки: `идёт сбор · N%` при одном активном сборе, `идёт сбор · N` при нескольких (процент одного не выдаём за общий), `Ошибка` (destructive badge) при упавшем запросе — иначе `?? []` показывал бы «0 сборов» и читался как «сборов ещё не было» (NO FALLBACKS), иначе счётчик сборов. `useScrapeTasks` получил `refetchInterval` (3с пока есть активные задачи, потом сам останавливается) — без него живая сводка не оживала бы; предикат «сбор ещё идёт» вынесен в `entities/scraper/lib/isScrapeTaskActive` и переиспользован в `useScrapeTask` вместо дубля. Проверку `useIsAdmin` из панели убрал: `/monitoring` уже под `RequireAdmin`, а бэк отдаёт 403, который форма показывает текстом. Тесты: `viral-videos-panel.test.tsx` (3 — перенос со удалённой страницы + новый кейс на ошибку списка), `monitoring-page.test.tsx` (5, у страницы теста раньше не было), в sidebar-тесте убран ярлык «Виральные видео». Фронт: 40 файлов / 151 тест зелёные, lint (0 ошибок) + build зелёные. Спека: `docs/superpowers/specs/2026-07-30-scraper-monitoring-modal-design.md`.

**Починен NUL-байт в MEMORY.md** (2026-07-30): на строке 214, в тексте про `BIRTH_DATE_REGEX`, вместо `$/` стоял байт `\x00`. Из-за него `file` считал MEMORY.md бинарником, а `grep`/`rg` отказывались по нему искать — то есть внешняя память была нечитаема инструментами и не находилась поиском. Восстановлено по исходникам: `frontend/src/shared/lib/birth-date.ts` и `backend/src/common/birth-date.constants.ts` → `/^\d{4}-\d{2}-\d{2}$/`. (Рядом в том же абзаце путь указан как `common/birth-year.constants.ts`, а файл реально `birth-date.constants.ts` — не правил, чтобы не лезть в чужой текст.)

**Календарь дней рождения** (2026-07-31): новая страница `/calendar`, доступная **любому авторизованному** (не admin-only) — вкладки «Месяц»/«Год», панель «Ближайшие» в обоих режимах, клик по человеку открывает существующий `AccountDetailsDialog`. Бэкенд, БД и API **не тронуты**: `Account.birthDate` уже был, а `GET /api/accounts` уже открыт не-админам — проверено реализацией `RolesGuard` («Routes without @Roles() stay open»), а не предположением. Календарные библиотеки сознательно не добавлялись (research: `.claude/research/birthday-calendar.md`) — `react-day-picker`/shadcn Calendar это *date picker* с семантикой выбора дня, `FullCalendar`/`react-big-calendar` — планировщики со временем суток и своим CSS поверх Tailwind; сетка месяца на нативном `Date` вышла в ~40 строк. Вся логика — чистый модуль `entities/account/lib/birthdays.ts`, «сегодня» приходит аргументом (иначе конверсию таймзоны нечем тестировать: `TZ` фиксируется до старта Node и из теста не меняется). Ловушки, заложенные в код и покрытые тестами: (1) `new Date('1990-06-15')` = UTC-полночь → западнее UTC день уезжает назад, поэтому разбор ISO **только** через `split`; (2) 29 февраля показывается 28-го в невисокосный год; (3) возраст считается **от года наступления события**, иначе 30 декабря все январские ДР показали бы возраст на единицу меньше; (4) формально валидная дата из будущего (`2050-01-01`, опечатка в `<input type="date">`) даёт «исполняется −24» — отсекается вместе с битыми строками; (5) `isActive:false` исключены — иначе у уволенного продолжал бы всплывать ДР. Русское склонение: `shared/lib/plural.ts` → `pluralDays` на `Intl.PluralRules('ru')` возвращает **только форму слова**, а «сегодня»/«завтра»/«через N …» собирает панель (функция с именем `pluralDays`, возвращающая «сегодня», нарушала бы «одна функция — одна задача»). В виде «Год» аватары не рендерятся намеренно — иначе один экран потянул бы фото всех сотрудников (`AccountAvatar` делает отдельный авторизованный `fetch` на каждый инстанс и между инстансами не кэширует). Фронт: 46 файлов / 200 тестов, lint (0 ошибок) + typecheck + build зелёные. Спека: `docs/superpowers/specs/2026-07-31-birthday-calendar-design.md`, план: `.claude/plans/current-plan.md`.

**Логин теперь ТОЛЬКО по ПИН — `admin`/`admin` больше не работает** (2026-07-31): на ветке `feature/pin-login` в `auth.service.resolveLogin` явно сказано «There is no username login path» — идентификатор обязан быть 14-значным ПИНом, который резолвится в логин через `accounts.findLoginUsernameByPin`. Поэтому сброс хеша у пользователя `admin` **бесполезен для входа**: у этого аккаунта нет ПИНа, и через форму он недостижим. На локальной БД ПИН есть ровно у одного аккаунта — `zhkanybekuulu` (ПИН `20910200300383`, `telegramUsername: zhanysh_dev`), и логин он резолвит в `zhanysh_dev`. Скилл `run-app` в этом месте устарел (обещает `admin`/`admin`). Практический вывод для будущих сессий: чтобы зайти локально, нужен пароль от `zhanysh_dev` либо разрешение сбросить его хеш — сброс `admin` ничего не даёт.

**Напоминания о незаполненных датах убраны по решению пользователя** (2026-07-31): изначально на `/calendar` были два nudge-блока — личный «У вас не указана дата рождения» → `/` и админский счётчик «N из M» → `/accounts` (спека закладывала их, потому что дата заполнена всего у 1 из 40 аккаунтов, и без подсказки страница читалась бы как сломанная). Пользователь решил иначе: «если у кого-то нет даты — оставь как есть, показывай только тех, у кого дата есть». Оба блока удалены вместе с поддерживающей логикой: функция `accountsMissingBirthDate` вырезана из `entities/account/lib/birthdays.ts` и из публичного экспорта, `useMyAccount`/`useIsAdmin` со страницы убраны (она теперь ходит ровно в один эндпоинт — список аккаунтов). Тесты переписаны под новое поведение: вместо четырёх кейсов на nudge — два, фиксирующих, что упоминаний незаполненных дат на странице нет и что показываются только люди с датой. Следствие, принятое осознанно: на текущих данных календарь почти пуст, и это ожидаемо, а не дефект.

**Календарь — только центральный аппарат** (2026-07-31): в проде есть региональные ПССИ, и календарь дней рождения ведётся **только по «Центральный аппарат»** — аккаунты с другим `pssiName` в него не попадают. Фильтр стоит одной строкой в `usableBirthDate` (`entities/account/lib/birthdays.ts`), поэтому его автоматически наследуют и сетка месяца, и панель «Ближайшие», и счётчики года — добавлять его в каждую функцию не нужно. Строка вынесена в `shared/lib/pssi.ts` → `CENTRAL_OFFICE_PSSI_NAME`; она обязана буквально совпадать с `DEFAULT_PSSI_NAME` из `backend/src/accounts/entities/account.entity.ts`, где это ещё и значение колонки по умолчанию. Заодно убран дубль этой же строки — `add-account-form.tsx` держал свою приватную копию, теперь берёт общую константу. Важная ловушка локальной отладки: **все 40 аккаунтов в локальной БД по умолчанию «Центральный аппарат»** (миграция забэкфилила дефолт), поэтому фильтр там невидим и выглядит как «ничего не изменилось» — чтобы проверить его вживую, часть аккаунтов надо руками перевести в региональные ПССИ. Тесты: 3 новых кейса (другой ПССИ исключён, смешанные ПССИ → остаётся только ЦА, страница показывает только ЦА).

**Панель календаря переведена с «Ближайших» на месяц** (2026-07-31): боковая панель больше не показывает «следующие 5 дней рождения от сегодня», а перечисляет дни рождения **того месяца, который открыт в сетке**, по возрастанию числа — и перестраивается при листании `‹ ›` и при клике по месяцу в виде «Год». Из-за этого `upcomingBirthdays` (и тип `UpcomingBirthday`) удалены как мёртвый код, вместо них `monthBirthdays(accounts, year, month, today)` → `MonthBirthday[]` с полями `day` и **знаковым** `daysUntil` (отрицательный = дата в этом месяце уже прошла). Виджет переименован `upcoming-panel` → `month-panel` (`MonthPanel`, заголовок «В этом месяце») — имя должно совпадать с тем, что компонент делает. Относительная подпись показывается не всегда: `сегодня` / `завтра` / `через N дней` только при `0 ≤ daysUntil ≤ 31`, иначе молчит — для прошедших чисел «−8 дней» бессмысленно, а при листании на далёкий месяц «через 214 дней» это шум. Возраст в панели считается от года листаемого месяца, поэтому при переходе на 2030-й показывает возраст на 2030-й. Тесты: 203 зелёных.

**День с событием визуально выделен** (2026-07-31): в сетке месяца число дня с днями рождения рисуется в залитом круге (`bg-primary`, как обведённая дата в настенном календаре) поверх слабой заливки ячейки `bg-primary/5`; «сегодня» осталось обводкой ячейки `ring-2 ring-inset ring-primary`. Два сигнала намеренно разной природы (заливка числа = «есть событие», обводка ячейки = «сейчас») — они складываются и читаются вместе, а не спорят. Сильный акцент вынесен на число, а не на всю ячейку: в месяце с пятью ДР пять насыщенных плашек перестают читаться как акцент. На ячейках с событиями стоит `data-event-day="true"` — тестовый хук, чтобы не проверять классы строками.

**Календарь замкнут на ПССИ смотрящего** (2026-07-31, заменяет прежнее «только центральный аппарат»): каждый сотрудник видит дни рождения **только коллег по своему подразделению** — ЦА видит ЦА, «ПССИ Ош» видит «ПССИ Ош», и наоборот тоже не видно. Жёстко зашитый `CENTRAL_OFFICE_PSSI_NAME` из фильтра убран; вместо него в чистые функции передаётся `CalendarScope {today, pssiName}` — пара «сегодня + чьё подразделение» всегда ходит вместе, поэтому это объект, а не два параметра подряд (code-quality: >4-5 параметров → объект). ПССИ смотрящего берётся из `useMyAccount()`. Константа `CENTRAL_OFFICE_PSSI_NAME` осталась в `shared/lib/pssi.ts` — она всё ещё нужна как значение по умолчанию для новых аккаунтов в `add-account-form`. **Важный edge case:** логин без привязанного профиля (служебный `admin` — у него нет строки в `account`) не относится ни к одному ПССИ. Показывать ему чужой календарь неправильно, а угадывать подразделение нечем, поэтому страница выводит объяснение «ПССИ неизвестно» со ссылкой на профиль вместо того, чтобы молча показать чей-то чужой список (NO FALLBACKS). Страница разделена на два компонента: `CalendarPage` (загрузка + все ветки состояний) и `CalendarBoard` (сам календарь, получает уже известный `scope`) — иначе «ПССИ ещё не знаем» пришлось бы протаскивать через все useMemo. Тесты: 206 зелёных, включая симметрию (региональный смотрящий видит своих и не видит ЦА) и ветку без привязанного профиля.

**Визуальная проверка календаря через Playwright с заглушками API** (2026-07-31): вход в приложение только по ПИН, пароля от локального аккаунта не было, а Chrome-расширение не подключено — поэтому «посмотреть глазами» сделано иначе: `frontend/e2e/calendar.spec.ts` подменяет `**/api/auth/me`, `**/api/accounts/me` и `**/api/accounts` через `page.route()` и открывает `/calendar` в настоящем Chromium. Приложение не знает, что перед ним заглушка, и рендерит тот же код с той же вёрсткой — credentials для этого не нужны. Скриншоты пишутся в `e2e/screenshots/` (добавлено в `.gitignore`). **Проверка сразу окупилась — нашла два дефекта, которых не видел ни один unit-тест:** (1) в ячейке сетки аватар съедал ширину, и фамилия обрезалась до «Мавла…», а на мобильном от имени оставалась одна буква; (2) на узком экране чипы были нечитаемы в принципе. Исправлено: аватары из сетки месяца убраны (заодно минус одна авторизованная загрузка фото на человека — в панели справа они остались), на `< sm` чипы скрыты вовсе, ячейки ниже (`min-h-16 sm:min-h-24`), а имена на мобильном берутся из панели, которая встаёт под календарём. Для подсчёта ячеек в тестах используется `[data-day-cell]` вместо класса `.min-h-24` — класс стал адаптивным и как селектор больше не годится.

**`playwright.config.ts` указывал не на тот порт** (2026-07-31): `baseURL` и `webServer.url` стояли на `5173`, тогда как dev-сервер закреплён на `5175` (`strictPort` в `vite.config.ts`) — то есть `npm run test:e2e` был сломан и не запустился бы вовсе. Порт исправлен на 5175. **Не исправлено (осталось красным):** `e2e/smoke.spec.ts` ожидает `toHaveTitle('nod')`, а реальный заголовок страницы — `SSI`; тест упадёт. Это чужой тест из более ранней задачи, трогать его в рамках календаря не стал.

**Telegram-поздравления с днём рождения** (2026-07-31): ежедневная рассылка в 09:00 по Бишкеку, `backend/src/birthdays/`. Правило доставки — **ЛС каждому коллеге по ПССИ именинника**, кроме самого именинника; чужие ПССИ не получают ничего. Планировщик — `@nestjs/schedule@^6.1.3` (research: `.claude/research/birthday-telegram-notifications.md`; версия сверена, совместима с Nest 11), `ScheduleModule.forRoot()` в `app.module.ts`, `@Cron('0 9 * * *', { timeZone: 'Asia/Bishkek' })` — таймзона декоратором, руками время не пересчитывается. Отправка переиспользует существующий `TelegramSenderService.sendReminders()` (уже throttled 50 мс под лимит Telegram), зависимость берётся через токен `@Inject(TELEGRAM_SENDER)` — поэтому сервис тестируется без grammY. **Новой таблицы нет**: отметка «за какой день уже разослано» лежит в `app_setting` под ключом `birthday_notifications_last_sent_on` — иначе рестарт контейнера в районе 09:0x слал бы поздравления повторно; отметка ставится и в дни без именинников, иначе сервис каждый тик крона заново сканировал бы базу. `notifyForToday(now)` принимает момент времени аргументом, а не читает часы, — тест обходится без подмены таймеров. **Отбор сделан целиком в памяти, а не в SQL `where`** — сознательно: правил несколько (активность, ПССИ, 29 февраля), и unit-тест с мок-репозиторием не может проверить то, что живёт в запросе; первый прогон тестов это и поймал — деактивированный именинник был разослан, потому что `isActive` фильтровался только в `where`. **Ограничение данных:** ЛС уходит только тому, у кого есть `telegramChatId` (нажал `/start` у бота) — локально это 1 из 40 активных, так что до наполнения этого поля рассылка почти ни до кого не дойдёт. Бэкенд: 32 сьюта / 388 тестов зелёные, lint + build чистые.

**Сбор на дни рождения — деньги, QR и чеки** (2026-08-01): три фазы, ветка `feature/birthday-fund`. **(1) Настройки по ПССИ** — `pssi_fund_setting` (сумма в сомах + QR как `bytea` c `select:false`), редактор плиткой на «Конфигурации». Ключ таблицы — **строка** названия ПССИ, потому что `config_option` это picklist, а не FK; **список подразделений в редакторе строится из фактических `pssiName` активных аккаунтов ∪ справочник** — проверка живой базы показала, что 20 из 40 аккаунтов имеют ПССИ, которого в справочнике нет, и по одному справочнику половина сотрудников просто не появилась бы в редакторе. Наружу отдаётся флаг `hasQr`, а не `qrMime` (конвенция `hasAvatar`). Не-админ видит только своё подразделение — иначе заплатит по чужому QR. **(2) Рассылка и приём чеков** — `@Cron('30 9 * * *')`, **ежедневный, а не «1-го числа»**: месячный крон означал бы, что рестарт контейнера в ту минуту отменяет сбор на весь месяц; отметка периода в `app_setting` (`fund_collection_last_notified_period`) держит идемпотентность и догоняет пропуск на следующий день. Время 09:30, а не 09:00, потому что поздравления уже стоят на 09:00, а троттлинг в проекте **пер-сервисный** (~20 msg/s на каждый) — вместе они пробили бы лимит Telegram ~30 msg/s, и часть сообщений потерялась бы тихо (429 уходит в `failed`). Период `'YYYY-MM'` считается через `todayInZone(now, APP_TIME_ZONE)`: Бишкек UTC+6, и через UTC первые шесть часов месяца ушли бы в предыдущий период. `sendPhoto` в grammY принимает `InputFile | string`, **не Buffer**. Фото-хендлер начинается с `if (ctx.chat?.type !== 'private') return` — как все шесть остальных DM-хендлеров: без этого фото из рабочей группы попало бы в приём чеков, а бот ответил бы «неизвестный отправитель» **в саму группу**. Скачивание файла живёт в телеграм-слое (ссылка содержит токен), в домен приходят готовые байты. Новый `AccountsService.findByTelegramChatId` — его в проекте **не было**; 0 или ≥2 совпадений → `null` (уникального индекса на `telegramChatId` нет), по образцу `findLoginUsernameByPin`. **(3) Страница `/fund`** — «Скинулись»/«Не скинулись» за текущий месяц по своему ПССИ, фильтр на сервере; «не скинулись» = существующий `useAccounts()` минус взносы, отдельного эндпоинта ростера не заводили. Модули: `TelegramModule → FundModule`, `FundModule → TelegramSenderModule` (лист) — обратный импорт уронил бы Nest циклом. Итог: backend 35 сьютов / 412 тестов, frontend 48 файлов / 219 тестов, lint + typecheck + build зелёные, e2e-скриншоты `/fund` сняты.

**Тесты страниц зависели от календарной даты — починено** (2026-08-01): `calendar-page.test.tsx` падал первого августа, потому что страница берёт «сегодня» из системных часов, а фикстуры были июльские. Тесты проходили 31 июля и сломались 1 августа сами по себе, без изменений кода. Починено `vi.useFakeTimers({ shouldAdvanceTime: true })` + `vi.setSystemTime(...)` в `beforeEach` (флаг обязателен, иначе `userEvent` виснет). То же профилактически добавлено в `fund-page.test.tsx`. **Правило на будущее: если компонент читает `new Date()`, его тест обязан морозить время** — иначе это отложенная поломка с датой срабатывания.

**Сбор переведён на одну сумму и один QR, переехал в «Мониторинг»** (2026-08-01, заменяет прежнюю схему по ПССИ): по решению пользователя сбор стал общим для всей организации. Таблица `pssi_fund_setting` (ключ — название подразделения) заменена на **синглтон** `fund_setting` с `id = 1` (миграция `1784400000000` дропает старую и создаёт новую: переносить было нечего — «какое из подразделений считать общим» вопрос без ответа, а подставить произвольное значило бы завести оплату по случайным реквизитам). Рассылка идёт **всем активным** сотрудникам с `telegramChatId`, без группировки по ПССИ; список «Скинулись/Не скинулись» тоже общий. **UI переехал**: отдельной страницы `/fund` и пункта сайдбара «Сбор» больше нет — сбор живёт плиткой `FundTile` на `/monitoring` (виджет `widgets/fund-status/FundPanel` = редактор настроек + оба списка в одной модалке). Плитка сбора убрана и со страницы «Конфигурация», чтобы не было двух мест управления. Следствие, принятое осознанно: **`/monitoring` под `RequireAdmin`, значит статус сбора видят только администраторы** — рядовой сотрудник получает сумму и QR от бота в личке и отправляет туда же чек, а список не видит. Поэтому весь `FundController` ушёл под `@Roles('admin')` **на уровне класса**, а вся логика «своё ПССИ» (`callerPssiName`, фильтрация списка, 403 на чужой чек) удалена как ненужная.

**`useEffect` для заполнения поля из серверных данных — линтер ловит это как ошибку** (2026-08-01): в редакторе суммы сбора синхронизация `useState` с пришедшей настройкой через `useEffect(() => setAmount(...))` дала `Error: Calling setState synchronously within an effect can trigger cascading renders`. Рабочий паттерн без эффекта: держать `draft: string | null`, а отображать `draft ?? serverValue` — пока пользователь не притронулся к полю, показывается серверное значение, после первой правки владельцем становится черновик. Тот же приём применим везде, где форма подхватывает асинхронные данные.

**E2E-стабы должны накрывать весь `/api`, но не по glob `**/api/**`** (2026-08-01): три теста плитки сбора начали падать редиректом на логин, когда локальный бэкенд оказался поднят. Причина: в спеке был застаблен `**/api/monitoring/posts`, а реальный эндпоинт — `/api/monitoring`; незастабленный запрос уходил через vite-прокси в бэкенд, получал 401, и глобальный обработчик протухшей сессии выбрасывал страницу на логин. Пока бэкенд не работал, тот же запрос падал сетевой ошибкой — и тесты «проходили». Лечится одним перехватчиком на весь `/api` с диспетчеризацией по `pathname`. **Важно:** glob `'**/api/**'` для этого не годится — он совпадает и с модулями самого Vite (`/src/shared/api/index.ts`), приложение получает JSON вместо кода и не стартует вообще. Работает предикат `(url) => url.pathname.startsWith('/api/')`.

**Кнопка «Отправить рассылку» + рассылка только должникам** (2026-08-03): по запросу пользователя у сбора появился ручной триггер — `POST /fund/notify` (в классе уже стоит `@Roles('admin')`, отдельного гарда не потребовалось) и кнопка в `FundSettingsEditor`, недоступная пока не заданы И сумма, И QR. Заодно **получателями стали только те, кто ещё не скинулся** — фильтр `unpaidRecipients(period)` вычитает из активных сотрудников с `telegramChatId` тех, чей взнос за период уже записан; применяется и в кроне, и в кнопке (одно поведение, один путь кода). Проверку отметки периода пришлось **вынести из `notifyForPeriod()` в `runDaily()`**: крону идемпотентность нужна (суточный тик), а кнопке она противопоказана — весь смысл ручной отправки в повторных напоминаниях должникам 10-го и 20-го числа, а отметка ставится ещё 1-го. Повторные нажатия безопасны **по построению**: заплатившим сообщение не уходит, поэтому «спамить» кнопка может только тех, кто и правда не заплатил. Возврат `{sent, failed}` заменён на размеченный `NotifyOutcome` (`sent` / `nobody-to-notify` / `not-configured` / `telegram-disabled`) — раньше три разные причины «ничего не ушло» выглядели одинаковыми нулями, и кнопка не смогла бы сказать администратору, что произошло (NO FALLBACKS); в UI «все уже скинулись» показывается нейтрально, а не красным, потому что это хорошая новость. Подтверждение — `window.confirm`, как у удаления аккаунта: своего диалога в дизайн-системе нет (есть только `dialog.tsx`), заводить его ради одной кнопки незачем. Тесты: backend 37 сьютов / 431, frontend 48 файлов / 224, lint + build обе стороны зелёные.

**Черновик в поле + действие, читающее сервер, = молчаливое расхождение** (2026-08-03, найдено ревью той же задачи): в редакторе сбора поле суммы живёт черновиком (`draft ?? serverValue`), а кнопка «Отправить рассылку» берёт сумму **с сервера**. Пока кнопка не проверяла черновик, набранные и не сохранённые 500 оставались на экране, а сотрудникам уходили сохранённые 300 — без единого предупреждения и без возможности заметить постфактум. Починено флагом `amountDirty`, блокирующим отправку до сохранения. **Сравнивать нужно числом, а не строкой**: `'0500' !== '500'`, и строковое сравнение заперло бы кнопку навсегда. Общее правило: **если в форме есть черновик и есть действие, работающее с серверным значением, эти два состояния обязаны быть согласованы явно** — иначе UI показывает одно, а система делает другое. Ревью также подтвердило: `receipt` в `fund_contribution` объявлен `select:false`, поэтому `listForPeriod` в фильтре получателей НЕ тянет байты чеков; и CSRF на новом POST закрыт существующей кукой `sameSite:'lax'`.

**Напоминание тем, кто не оставил комментарий** (2026-08-03): по запросу пользователя добавлена вторая кнопка на карточке поста — `POST /monitoring/:id/remind-comments`, DM в Telegram только тем активным сотрудникам, кого нет в снимке комментариев. **Первая половина запроса («кнопка для уведомлений о новом посте») уже была реализована** — `POST /monitoring/:id/remind` + кнопка «Отправить напоминание» на `monitored-post-card.tsx`; вместо дубля просто сказали об этом, и по решению пользователя её оставили как есть (шлёт всем зарегистрированным, без фильтра «не лайкнул»). Данные берутся **из сохранённого снимка, без похода в Instagram** (решение пользователя): свежесть даёт кнопка «Обновить». Отсюда главный guard — **пустой снимок = отказ `snapshot-empty`, а не рассылка**: без данных о комментариях «не комментировал» истинно для всех, и напоминание ушло бы всей организации, включая уже написавших. Тот же отказ, что у команды `/comments` (`telegram.formatter.ts:21`). Исход разобран на `RemindCommentsOutcome` (sent / everyone-commented / snapshot-empty / nobody-reachable) — по образцу `NotifyOutcome` у сбора; `unreachable` отдельно считает не прокомментировавших без чата с ботом, иначе администратор решил бы, что напомнили всем. Фильтр «не оставил комментарий» вынесен в `private nonCommenterAccounts()` и переиспользован в `getNonCommenters()` — два независимых фильтра рано или поздно дали бы на один пост разные ответы у бота и у кнопки. Тесты: backend 37 сьютов / 439, frontend 48 файлов / 233.

**`npm run build` в бэкенде убивает запущенный `start:dev`** (2026-08-03): `nest build` перезаписывает `dist/`, из-под работающего `nest start --watch` уезжает его собственный бандл, и процесс падает с `Cannot find module './app.controller'` (`dist/app.module.js` ссылается на снесённые файлы). Внешне выглядит как «бэкенд необъяснимо умер после прогона гейтов», а порт 3000 при этом свободен — `curl` отдаёт 502 через прокси Vite. Лечится рестартом дев-сервера; чтобы не ловить снова — прогонять `npm run build` при остановленном `start:dev` либо считать падение ожидаемым и сразу перезапускать.

**«Снимок пуст» ≠ «не проверяли» — ловушка выборочного снимка** (2026-08-03, найдено ревью): первая версия кнопки «Напомнить о комментарии» отказывалась работать, если `post.comments` пуст. Но снимок хранит комментарии **только активных аккаунтов организации** (`collectAccountComments`, фильтр `active.has(comment.username)`), поэтому у **проверенного** поста, под которым написали одни посторонние, он тоже пуст — а это ровно тот случай, ради которого кнопка и нужна. Получался тупик: UI советовал нажать «Обновить», обновление снимок не наполняло, кнопка отказывала снова. Правильный признак «данных ещё нет» — `post.lastCheckedAt === null` (ставится в `runCheck`; `sync()` создаёт посты без like-чека, поэтому у свежих он честно null). Статус переименован `snapshot-empty` → `never-checked`. **Общее правило: если снимок хранит выборку по фильтру, его пустота НЕ означает «данных не собирали» — нужен отдельный признак факта сбора.** Второе из того же ревью: `sendReminders` возвращает `{sent, failed}`, и 429 уходит в `failed`, а не в исключение — отбрасывать `failed` нельзя, иначе «Отправлено: 3» из пяти читается как полный успех. Оба бага были **невидимы для тестов**: все backend-тесты мокают репозиторий, поэтому разница «пустой массив» vs «не проверяли» там не возникает в принципе.

**Обе кнопки напоминаний теперь честны про недоставку** (2026-08-03): `RemindResult` у `POST /monitoring/:id/remind` получил поле `failed` — раньше `remind()` брал из `sendReminders` только `sent`, и «Отправлено: 3» из пяти читалось как полный успех (429 троттлер считает в `failed`, а не бросает). Расширять правку на уже отгруженный эндпоинт было безопасно: grep показал единственного потребителя — контроллер, команда бота `/notify` в `MonitoringService.remind()` не ходит. Форматирование обоих итогов вынесено в `entities/monitoring/lib/format.ts` (`formatRemindResult`, `formatCommentsOutcome`, `isCommentsOutcomeProblem`) — компонент карточки только рендерит.

**Вход по номеру WhatsApp + мастер «ПИН и пароль»** (2026-08-03): до этого вход был ТОЛЬКО по 14-значному ПИНу, и живая база показала цену такого решения — **у 39 из 40 активных сотрудников нет ни ПИНа, ни Telegram**, а `ensureLogin` создаёт логин только при наличии одного из них. То есть 39 человек не могли войти вообще ничем. Теперь `resolveLogin` принимает и ПИН, и номер (`KYRGYZSTAN_PHONE_REGEX`), а `validateCredentials` вызывает `ensureLoginUser` **до** проверки пароля — логин создаётся при первом входе по номеру (пароль `123456`, `mustChangePassword`). Произвольного пользователя этим не создать: аккаунт уже разрешён по номеру, до `ensureLoginUser` доходят только реально существующие. **У `phone` НЕТ уникального индекса** (в отличие от `pin`), поэтому `findLoginUsernameByPhone` fail-closed на 0 и на ≥2 совпадениях — пустить человека в чужой профиль хуже, чем не пустить никого. После входа по номеру поднимается незакрываемый `AccountSetupDialog` (заменил `ChangePasswordDialog`, старый файл удалён): сотрудник задаёт свой ПИН и постоянный пароль, дальше входит по ПИНу. Занятый ПИН — 409, а не перезапись: два одинаковых ПИНа сломали бы `findLoginUsernameByPin` обоим. `mustSetPin` живёт в новом `SessionUser`, а НЕ в `AuthenticatedUser`: последний собирается в `JwtStrategy` на каждый авторизованный запрос, и лишний SELECT висел бы на каждом опросе списков; нужен он ровно дважды за сессию (login + me). Маска `+996 XXX XXX XXX` — существующий `shared/lib/phone.ts` (`formatKgPhoneInput`), новых зависимостей ноль. **Известный зазор (не чинили осознанно):** ни `findLoginUsernameByPin`, ни новый `...ByPhone` не проверяют `isActive` — уволенный сотрудник может войти. Правка обеих веток сразу — отдельная задача. Проверено вживую сквозняком: вход по номеру → 200 + логин создан → `/auth/setup` 204 → вход по новому ПИНу → старый `123456` даёт 401 → дубль ПИНа 409; тестовые данные откачены.

**Осиротевший node на :3000 переживает `kill` вотчера** (2026-08-03): после `kill -9` процесса `nest start --watch` его дочерний node продолжает слушать порт, новый дев-сервер молча падает с `EADDRINUSE`, а `curl` при этом отвечает — **старым кодом**. Симптом обманчивый: health 200, а новый роут отдаёт 404. Лечится `lsof -tiTCP:3000 -sTCP:LISTEN | xargs kill -9` — убивать надо по порту, не только по имени процесса.

**Мастер первого входа собирает Telegram, и это вскрыло переименование логина** (2026-08-03): по данным живой базы у активных сотрудников заполнено ВСЁ, кроме Telegram — 0 пустых ФИО/дат рождения/должностей/ПССИ/телефонов и **39 из 40 без `telegramUsername`**. Поэтому мастер спрашивает только его (плюс ПИН и пароль) и даёт ссылку на бота: без `telegramChatId` напоминания фонда и постов физически не доходят — сейчас достижим ровно 1 человек. **Главное открытие:** логин зовётся `loginUsernameFor` = `telegramUsername ?? username`, то есть проставленный Telegram **меняет ключ логина**. `ensureLogin` в этом случае просто создавал ВТОРОЙ логин с паролем `123456`, а прежний — с выбранным человеком паролем и его ролью — оставался сиротой: сотрудник переставал заходить своим паролем, админ терял роль. Баг был и до этой задачи (в `update()` и `linkTelegramChatByUsername()`), но мастер запускал бы его у каждого из 39. Починено `UsersService.renameLogin(from, to)` (переносит запись, сохраняя хэш, роль и mustChangePassword; занятый новый ключ → 409) и `AccountsService.syncLogin(account, previousLogin)` — ключ считается ДО правок и сравнивается после; используется во всех трёх местах, `create()` остался на `ensureLogin` (прежнего логина нет). Сессию переименование не рвёт: `JwtStrategy` резолвит по `payload.sub` (id), а не по username. В `completeSetup` ПИН ставится строго ДО Telegram — после переименования операции по прежнему ключу логин уже не найдут. Проверено вживую: вход по номеру → мастер (ПИН + @Iliyas_KG + свой пароль) → в `user` РОВНО ОДНА строка `iliyas_kg` → вход по ПИНу со **своим** паролем 200 → `123456` уже 401; тестовые данные откачены. Ссылка на бота — `VITE_TELEGRAM_BOT_USERNAME` (опционально: без неё текст остаётся без ссылки, а не ведёт на `t.me/undefined`).

**Ревью → фикс → ревью по входу с номером** (2026-08-03): три Critical в iter1. **(1)** `ensureLoginUser` вызывается ДО проверки пароля, поэтому один неавторизованный запрос с чужим номером создаёт логин с паролем `123456` и тут же под ним пускает; охват вырос с 1 аккаунта до 40, а номер телефона — не секрет. Глобальный `ThrottlerGuard` (120/60с) тут не помогает: пароль не подбирают, он известен. Не чинили — схему пользователь выбрал осознанно; зафиксировали **тестом** (`should_provision_the_login_even_when_the_password_is_wrong`), чтобы побочный эффект был утверждённым поведением, а не сюрпризом. Самая дешёвая альтернатива, если решим закрывать: спрашивать при первом входе по номеру ещё и дату рождения — она есть у всех 40. **(2)** Обязательный Telegram в незакрываемом диалоге = полная блокировка приложения для того, у кого Telegram нет: ни заполнить, ни закрыть. Сделали необязательным (сессионный `telegramSkipped`); ПИН и пароль остались обязательными — без них не войти в следующий раз. **(3)** `renameLogin` и `setPin` — проверка и запись вне транзакции, гонка отдавала 500 вместо 409; оба ловят `isUniqueViolation` и бросают тот же `ConflictException`. Заодно helper вынесен в `common/db.constants.ts` (было две копии) и научился смотреть в `driverError`, куда TypeORM прячет код. **Ревью собственного фикса нашло ещё два бага:** отметка «отложил Telegram» ставилась ДО ответа сервера — при 409 на занятый ПИН поле исчезало из-под рук на второй попытке (перенесли в `onSuccess`); и подпись «заполните позже» обещала несуществующий путь — `UpdateMyProfileDto` явно исключает `telegramUsername`, сам себе его поставить нельзя, только через /start у бота. Вывод: **после фикса ревьюить сам фикс, а не только исходную находку.**

**Мастер спрашивает любые пустые поля, а не только Telegram** (2026-08-03): `mustSetTelegram` заменён на список `missingProfile: ProfileField[]` (`fullName` | `birthDate` | `position` | `telegramUsername`) — сервер отдаёт ровно те поля аккаунта, что пусты, диалог рендерит по одному инпуту на каждое. `pssiName` и `phone` в кандидаты не входят: у первого есть значение по умолчанию, второй NOT NULL. Обычные поля сохраняются через существующий `updateMyProfile` (тот же путь, что у страницы «Обо мне»), ПИН — через `setPin`, Telegram — **последним**, потому что он переименовывает логин и поиск по прежнему ключу после этого не работает. Обязательны по-прежнему только ПИН и пароль: диалог не закрывается, поэтому обязательное поле, которого человек не знает, = блокировка приложения. На текущих данных пустой у всех ровно один `telegramUsername`, так что видимая разница нулевая — обобщение на будущее, когда данные будут разрежённее. **Важно и не закрыто:** мастер работает ПОСЛЕ аутентификации, поэтому добавление в него полей НЕ закрывает дыру «знаешь номер → вошёл под человеком с 123456»; для этого проверка (например, даты рождения) должна стоять на самом первом входе по номеру, до впуска.

**Кнопка «открыть бота» везде, где правится Telegram** (2026-08-03): ссылка на бота отдаётся бэкендом — публичный `GET /api/telegram/bot` → `{ link }` из `TELEGRAM_BOT_USERNAME` (null, если не задан). Заведённую было `VITE_TELEGRAM_BOT_USERNAME` убрали: имя бота уже есть в серверном окружении, а два источника однажды разойдутся — и, что хуже, на проде `.env` не выкатывается вместе с кодом, поэтому фронтовая переменная там просто отсутствовала бы и ссылка молча пропадала. Компонент `features/connect-telegram/ConnectTelegramButton` не рендерится вовсе, если `link === null` (вести на `t.me/undefined` хуже, чем не показывать кнопку). Поставлен в четыре места: мастер первого входа, «Обо мне» (там Telegram read-only — `UpdateMyProfileDto` его не принимает, и **кнопка бота теперь единственный способ задать/сменить его самому**; ровно тот пробел, что нашло ревью), форма добавления аккаунта и строка редактирования — в админских формах как ссылка, которую удобно переслать сотруднику. Побочно: два теста `edit-account-row` падали на `expect(fetch).toHaveBeenCalledTimes(1)` — форма стала попутно тянуть ссылку на бота. Ассерты переписаны на поиск именно `PATCH`-вызова: **проверять «сколько всего запросов» — хрупко, ломается от любого нового фонового запроса**.

**Ручной ввод Telegram-логина удалён везде** (2026-08-03): по решению пользователя хэндл больше нигде не набирается руками — его записывает сам бот при «Старт» (`linkTelegramChatByUsername`). Убраны три поля ввода (мастер первого входа, форма добавления аккаунта, строка редактирования) — вместо них объяснение и `ConnectTelegramButton`. На бэкенде удалены `CompleteSetupDto.telegramUsername`, `UpdateAccountDto.telegramUsername`, ветка в `update()` и метод `AccountsService.setTelegramUsername` (он существовал только ради поля в мастере). **`CreateAccountDto.telegramUsername` НЕ трогали** — его заполняет одобрение заявки (`submissions.service.ts:297`) из значения, пойманного ботом в хендшейке, а не из формы; удаление сломало бы регистрацию. Смысл правки: введённый руками ник расходится с настоящим, а главное — `telegramChatId`, без которого напоминания не доходят, руками всё равно не создать. Побочный эффект глобального `forbidNonWhitelisted`: попытка прислать `telegramUsername` теперь даёт 400 `property telegramUsername should not exist` — проверено вживую. Тесты на удалённые пути вырезаны, а не подогнаны: 3 backend-кейса и 2 frontend-кейса описывали поведение, которого больше нет.

**У админов не было способа привязать Telegram — команда `/link`** (2026-08-03, нашёл пользователь): после удаления полей ручного ввода единственным путём остался бот, но `/start` для «своих» (`isPrivateWhitelisted` — `TELEGRAM_ALLOWED_IDS` / `TELEGRAM_ALLOWED_USERNAMES`) отвечает справкой и до привязки не доводит. То есть у администраторов не осталось способа задать или сменить Telegram вообще — ровно та ошибка «интерфейс обещает путь, которого нет», что ловило ревью раньше. Добавлена команда **`/link`**: доступна всем в личке, поднимает тот же двухшаговый путь (номер → Instagram-логин) и через `linkTelegramChatByUsername` **перезаписывает** `telegramChatId` и хэндл — то есть ею же меняют привязку на другой Telegram-аккаунт. Добавлена в `HELP` (иначе админ, видящий только справку, о ней не узнает) и во все подписи в интерфейсе вместо «нажмите Старт». Урок: **удаляя способ ввода, проверь оставшийся путь под каждой ролью, а не только под обычным пользователем** — whitelist-ветка меняла поведение `/start` до неузнаваемости.
