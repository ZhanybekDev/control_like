# MEMORY.md — Control Like

Живой контекст проекта. Это внешняя память Claude между сессиями. Пополняется **в конце каждой задачи**, не в начале.

**Последнее обновление:** 2026-07-10

---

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
