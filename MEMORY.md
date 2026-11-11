## Директор и дерево сверху вниз — 2026-11-11 (не выкачено)

- **Должность «Директор»** (решение владельца: просто «Директор», не «Директор- КР Башкы сот аткаруучусу» из справочника — тот вариант остался отдельно). Миграция `1793900000000-CreateDirectorPosition`: вариант «Директор» в справочнике должностей, вакантное место в «Центральном аппарате» корнем, частичный уникальный индекс `UQ_org_position_director` (`WHERE title = 'Директор'`), и обе должности «Директордун орун басары» (Аманов, Токтогонов) — под директором (только если ещё стояли корнями). Остальные 534 места по-прежнему корни: подчинение — руками кадровика.
- **«Только один»:** `position-resolver.ts` ищет место директора по названию без подразделения; занято другим — 409 `{code:'DIRECTOR_TAKEN', holder}`, карточка показывает `fields.directorTaken` с именем; «Добавить должность» с этим названием — 409. Гонка двух созданий — индекс, `isSeatTaken` знает и его. Проверено через API на копии прода (второму — 409 с именем первого), тестовое назначение откатил.
- **Дерево сверху вниз** во всех трёх видах `/org` (структура, КПД, подразделения): `layout.ts` — ряды по глубине, братья по горизонтали; линии в `org-tree.css` — отрезок вниз, перекладина, уголки к детям; первый показ — сверху. Список на телефоне без изменений. Среди братьев ветки впереди листьев (`defaultChildOrder`), иначе директор терялся в ряду из 535 корней по алфавиту. Известное: пока все прочие места корни, верхний ряд очень длинный.
- **Локальная база отстаёт от репозитория и опережает его одновременно:** в ней прогнаны миграции невлитой ветки `codex/accounts-directory-redesign` (`AddBishkekRegion`, `RequireSubdivisionRegion`, `LinkSubdivisionsToConfig`, `SyncSubdivisionNames`, плюс `SeedContracts2026Migration`) — отсюда `org_position.subdivisionId NOT NULL`, которого нет в коде main. На проде этой колонки нет (деплой той ветки пропускался — выкатывается только main). Чтобы `CreateDirectorPosition` прошла локально, NOT NULL снимался на время миграции и возвращён, директору проставлен `subdivisionId` «Центрального аппарата». При слиянии codex-ветки её `LinkSubdivisionsToConfig` (метка времени раньше) пойдёт на проде ПОСЛЕ директора — бэкфилл должен покрыть и его место.

## Раздел «Анкеты» удалён целиком — 2026-11-11 (не выкачено)

- **Что ушло:** бэкенд-модуль `cv-applications` (публичный POST анкеты, список/просмотр/статусы/файлы), группа прав `cv` из каталога; фронт — страницы `/cv`, `/cv/:id/print` и публичная `/apply`, `features/submit-cv`, `widgets/cv-review`, `entities/cv-application`, пункт меню «Анкеты», ключи i18n `cv`/`cvForm`/`cvList`/`apply`/`nav.cv`, `ageFromBirthDate` (был нужен только анкете), зависимости `react-hook-form`, `@hookform/resolvers`, `zod`, `idb-keyval`. Категория конфигурации `city` («Город») убрана из `CONFIG_CATEGORIES` и фронтового `ConfigCategory` (там же были мёртвые `vacancy`/`shift`).
- **Миграция `1793800000000-DropCvApplications`:** дропает `cv_document`/`cv_application` (фото и сканы лежали в них же, bytea — вне базы ничего не остаётся), снимает `cv.*` с ролей, удаляет варианты `city`. На копии прода анкет 0, вариантов «Город» 0, прав `cv.*` ни у одной роли — данные не теряются. `down` создаёт пустые таблицы (revert → run проверены).
- Карточка сотрудника брала подпись «Имя» из `cvForm.firstName` — переведена на `fields.fullName` (та же строка).
- Неизвестный адрес (в том числе старые `/cv` и `/apply`) — страница «Такой страницы нет» (`pages/not-found`, маршрут `path="*"` в `RouterProvider` вне оболочки и без `RequireAuth`: по старой публичной ссылке может прийти человек без учётки) с кнопкой «Перейти на главную» → `/`. Раньше любой неизвестный адрес рисовал пустой экран. Тест — `app/providers/router-provider.test.tsx` (на коде без маршрута падает).

## Контракты: должность и район — из «Конфигурации» — 2026-11-11 (не выкачено)

- **Форма контракта** (`features/manage-contracts/ui/contract-form-dialog.tsx`): «Должность» и «Район» — `ConfigOptionSelect` (категории `position` / `subdivision`, с поиском) вместо свободного текста; ФИО по-прежнему руками. Значение, которого нет в конфигурации, список показывает как есть и при правке не теряет. Сервер хранит строки, как и у сотрудников (`account.position`/`pssiName` тоже не сверяются с конфигурацией на бэкенде).
- **Миграция `1793700000000-ContractFieldsFromConfig`:** добавляет должности «Бухгалтер» и «Мамлекеттик сатып алуучу» в конфигурацию (на прод они придут миграцией, ручная синхронизация не нужна) и переводит старые тексты: из должности убран район («Бишкек ш. Ленин р/к САКБнын кызмат жайлары тазалоочусу» → «Кызмат жайларды тазалоочу»), «ПССИ Ленинского района» → «Бишкек шаарынын Ленин райондук САКБ», пустые районы — по указанию пользователя: Абдынасырова Н.А. → Центральный аппарат, Барыктабасова Б. и Акматова Инабат → Аламудун райондук САКБ, Шейшенаалы к А. → Бишкек шаарынын Биринчи май райондук САКБ. «IT-адис» → «IT програмист» (ближайшее в конфигурации). Строка меняется только по ФИО + прежнему значению — поправленную вручную запись не трогает; `down` точно возвращает старые тексты (проверено revert → run на копии прода: все 20 контрактов совпадают с конфигурацией).

## «Мониторинг» как профиль Instagram, виральные видео удалены, сбор — в «Календарь» — 2026-11-10 (выкачено, коммит bdc5d31)

- **Страница `/monitoring`:** плиток больше нет. Ниже заголовка — `widgets/instagram-profile`: аватар с IG-кольцом, `@username`, имя, счётчики публикаций / подписчиков / подписок; под ними админу — ЕДИНСТВЕННАЯ кнопка подключения («Подключить» без API, иначе «Подключение», точка — статус cookie-сессии), открывает общий `InstagramConnectionDialog` на «Официальном API» (при протухшей cookie и живом API — на «Автовходе»). Кнопка в заголовке страницы и промежуточное окно `InstagramConnectionBody` удалены как дубль (вместе с ключами `instagram.sessionActive*`, `obnovitCookie`, `graphStatus*`, `graphConnect`, `monitoring.connectionTitle`); справа в шапке — «Подписки сотрудников» (диалог `SubscriptionCheck`). Ещё ниже прямо на странице — `MonitoredPosts`, сетка до 4 колонок. Ссылка «К списку» со страницы поста теперь `/monitoring` (без `?posts=1`).
- **Профиль компании:** `GET /instagram/graph/profile` и `/profile/picture` (`monitoring.view`). `InstagramGraphClient.getProfile` → `/me?fields=user_id,username,name,profile_picture_url,followers_count,follows_count,media_count`. `InstagramGraphProfileService` кэширует в памяти 15 мин, сбрасывает кэш при смене аккаунта токена, параллельные вызовы делят один запрос. Аватар — через бэкенд (CDN Instagram не отдаёт картинки чужим страницам), на фронте authed-blob `InstagramProfileAvatar`. Без токена — `configured:false`, шапка пишет «API не подключён», админу кнопка «Подключить». **На проде токен Graph ещё не вставлен — шапка будет в этом состоянии, пока его не вставят.**
- **Виральные видео удалены целиком:** `backend/src/scraper`, `InstagramService.searchHashtagReels` и мобильные заголовки, фронтовые `widgets/viral-videos`, `entities/scraper`, `features/create-scrape-task`, ключи i18n. Миграция `1793600000000-DropScraperTables` дропает `scrape_task`/`scraped_video` (на проде было 4 сбора / 44 ролика — данные теряются, `down` создаёт пустые таблицы).
- **Сбор на дни рождения** — кнопка в заголовке `/calendar` (диалог `FundPanel`), только с `fund.view`, во всех состояниях страницы (служебный логин без ПССИ календаря не видит, но сбором управлять должен).
- **Страница поста `/monitoring/:id`:** комментарии, «N из M» и «Скопировать не оставивших» — сразу на странице, промежуточная модалка «Комментарии» убрана.
- **Лента постов без вкладок:** вкладки «Посты» / «Reels» в `MonitoredPosts` убраны — одна общая сетка в порядке сервера (`takenAt DESC`, посты и Reels вперемешку). Посты и Reels различаются цветом карточки (`MonitoredPostCard`, `data-media-type`): пост — светлая нейтральная (`bg-white/10 ring-white/40`), Reels — оранжевая (`bg-orange-500/15 ring-orange-500/60`) плюс оранжевый значок «Reels» слева сверху. Чисто белый фон не взят сознательно: тема dark-only, кнопки и подписи внутри рассчитаны на тёмную подложку. Ключи `monitoring.posts`, `monitoring.noReels` удалены.
- **Лёгкая лента (нагрузка):** замер на копии прода — 39 постов, `GET /monitoring` 64 КБ за 5–15 мс, превью ~20 КБ каждое (`Cache-Control: private, max-age=86400`). Пагинацию пока не делали (решение 2026-11-10: вернуться к подгрузке порциями по ~24 при прокрутке, когда постов станет ~200+; синхронизация берёт 25 свежих за раз и ничего не удаляет — лента растёт без предела). Сделано: `MonitoredThumbnail` качает превью только у экрана (`useNearViewport`, запас 800px; при открытии 13 из 39); `MonitoringService.findAll` читает из базы только колонки сводки (`SUMMARY_COLUMNS`) — снимок `comments` (jsonb) больше не грузится ради ленты.
- Аватар в шапке профиля — `rounded-full` (у `UserAvatar` по умолчанию `rounded-lg` под портретные фото сотрудников).

## «Пользователи» без зависаний — 2026-11-10 (выкачено, коммит bdc5d31)

Замер на прод-данных (497 сотрудников): вход на `/accounts` вешал страницу на 1 020 мс, клик по региону — 250–330 мс, «Развернуть все» — до 740 мс; в DOM ~17 800 узлов даже при свёрнутых регионах. Причина: свёрнутый регион лишь схлопывался по высоте (`grid-rows-[0fr]`), все `WindowVirtualizer` (по одному на отдел) оказывались в одной точке у верха окна, считали себя видимыми и рисовали все строки; любой клик перерисовывал всю таблицу. Исправление в `widgets/accounts-table`: содержимое свёрнутого региона/отдела не монтируется; `RegionSection`/`SubdivisionGroup`/`AccountRowCells` — `memo` со стабильными обработчиками; поиск по `useDeferredValue`; отделы ниже экрана рисуют заглушку высоты `members × 52 + 70` и строят строки при приближении (`shared/lib/useNearViewport`, IntersectionObserver с запасом 800px, «однажды и навсегда»; без IO — сразу истина). Итог: вход 25 мс без long task, клики по регионам и «Развернуть все» без long task. Тесты страницы теперь сначала разворачивают регионы (`expandAllRegions`), добавлен тест, что свёрнутое не держит строки в DOM (на старом коде падает).

## Захват учётки через бот закрыт — 2026-11-09 (релиз release/instagram-pin-security)

План: `.claude/plans/close-bot-instagram-takeover.md` (четыре итерации ревью). Обе дыры есть и в `main`
(на проде) — закрываются выкаткой этой ветки.

- **Дыра 1 — привязка по Instagram-логину.** После неудачной привязки по номеру бот клал чат в
  `awaitingLogin` и следующим текстом звал `linkTelegramChatByUsername(login)` без проверки владения.
  Логины публичны: свой незаведённый номер + чужой логин = свой `telegramChatId` в чужой карточке → чужой
  профиль в Mini App, `/newpassword` меняет чужой пароль. Удалены `awaitingLogin`, `completeRegistration`,
  `linkTelegramChatByUsername`. Привязать можно только своим контактом (`contact.user_id === from.id`) или
  токеном персональной ссылки; на `not_found`/`ambiguous` бот только объясняет (администратор чинит
  карточку → `/link`). Одобрение заявки привязывает чат к созданной карточке
  (`linkTelegramChatToAccount`, только chat id — хэндл проверен в `create`) и берёт ключ логина у её итога.
- **Дыра 2 — чужой ключ логина.** Ключ `telegramUsername ?? username`; `linkTelegramChat` сохранял
  карточку ДО `renameLogin` (409 прилетал после записи, а без прежнего логина `ensureLoginUser` молча
  сажал карточку на чужой), `create` проверял только `account.username`, `update` — тоже. Telegram-хэндл
  = чужой ключ, или заявка с сайта с Instagram-логином = чужой Telegram-хэндл / `admin` → пароль и права
  жертвы. Теперь `assertLoginKeyFree` (`accounts.service.ts`) ДО записи: живой логин или другая карточка
  с ключом `lower(btrim(col, LOGIN_TRIM_CHARACTERS))` (`Raw`; набор символов = JS `trim()`, сверен тестом
  по всем кодам 0..0xFFFF) → `LoginTakenException` 409 `{code: 'LOGIN_TAKEN'}`. Отключённый логин:
  `create(dto, actor, { allowDisabledLogin })` — по умолчанию `true` (админ через `POST /accounts`/`/add`
  перевыдаёт вернувшемуся), одобрение заявки передаёт `false`: `ensureLoginUser` оживляет ТУ ЖЕ строку
  `user`, и заявитель с Instagram-логином ушедшего унаследовал бы его задачи, чаты и push-подписки.
  Зовётся только при смене ключа — карточки со склейками из старых данных правятся и перепривязываются с
  тем же хэндлом.
- **Ответы.** Бот: `linkByPhone` → `{linked:false}`, `linkByToken` → `{ok:false}` (не `null`, иначе
  токен ушёл бы в ветку заявки; совет — заново открыть ссылку на сайте, а не `/link`), `/add` → «Логин
  @x уже занят другим сотрудником». Фронт: `isLoginTakenError`/`isPhoneTakenError` (`entities/account`,
  поверх shared/api `hasConflictCode`) → `fields.loginTaken` (ru/ky) в формах добавления, правки и
  одобрения заявки — раньше общего «дубликата» (`submissions.duplicate`).
- **Тесты.** Unit на все пути + `accounts/login-key.sql.spec.ts` (настоящий PostgreSQL: ненормализованные
  ключи, ветка «Instagram только у карточки без Telegram», отказ привязки не пишет строку).
- **Принято осознанно:** гонка «проверка → запись» не закрыта блокировкой (два одновременных запроса на
  ещё не существующий ключ); человек с хэндлом удалённого сотрудника не привяжется с ним (пересоздать
  карточку сразу с хэндлом или сменить хэндл); предзаведённый через `POST /users` логин новая карточка
  больше не подхватывает.
- **После выкатки (только чтение, делает пользователь):** склейки ключей —
  `SELECT lower(coalesce("telegramUsername","username")) AS k, array_agg(id) FROM account GROUP BY 1 HAVING count(*) > 1;`
  и логины старше карточки (второй SELECT в плане, раздел Out of scope).

---

## ПИН сотрудника удалён, вход по номеру телефона — 2026-11-08 (релиз release/instagram-pin-security)

План: `.claude/plans/remove-pin-phone-login.md` (три итерации ревью). Сделаны все три фазы.

- **Вход** — `POST /api/auth/login {phone, password}`; маска `+996 (XXX) XX-XX-XX` (`shared/ui/PhoneInput`:
  аддон «+996» не стирается, каретка держится на цифре). Номер ищется только среди `isActive` и только при
  единственном совпадении (`findLoginUsernameByPhone`, fail-closed): неизвестный, двойной, только у
  выключенной карточки, неверный пароль — один 401 «Неверный номер или пароль».
- **Лимит** — `auth/login-attempt-limiter.ts`, по номеру в памяти процесса: 10 попыток без успеха за 15
  минут → 429 `{code: 'LOGIN_RATE_LIMITED'}` до конца окна (фронт по коду пишет «через 15 минут», 429
  без кода — общий троттлер, «подождите минуту»). Попытка засчитывается синхронным `consume` ПЕРВЫМ
  шагом, до первого `await` (иначе пачка параллельных запросов проскакивала лимит), успех обнуляет
  счётчик; считаются и неизвестные номера (иначе по разнице 401/429 видно, чей номер заведён). Пер-IP
  нельзя: `trust proxy` не настроен, всё идёт с IP nginx.
- **Тайминг** — каждый отказ входа стоит ровно одну проверку bcrypt (`BCRYPT_ROUNDS` в
  `common/password-hash.constants.ts`): неизвестный номер — `UsersService.spendPasswordCheck`, логин не
  заведён / отключён — сравнение с хешем временного пароля в памяти, и логин заводится
  (`ensureLoginUser`) только ПОСЛЕ верного временного пароля (`verifyLoginPassword`).
- **Маска** (`shared/lib/phone.ts`) — номер, набранный с кодом страны («+996509…», «996…», «00996…»),
  разбирается по десятой цифре, дописанной в конец; лишние цифры отклоняются, а не обрезаются (обрезка
  давала чужой валидный номер). Сохранённый номер не `+996XXXXXXXXX` формы правки не угадывают:
  поле пустое, старое значение подсказкой (`fields.phoneLegacy`), сохранить без нового номера нельзя.
- **Риск принят (M2 ревью):** публичная `/register` на номер действующего отвечает `ALREADY_REGISTERED`
  — номер можно перечислить через регистрацию (5/мин), одинаковый 401 на входе этого не скрывает.
  Записано в `docs/REGISTRATION.md`; закрывать — решение владельца.
- **Дубли телефона** — без уникального индекса (дубли уже есть в данных, миграция упала бы на выкатке).
  Запись карточки (create / update / updateMyProfile, при смене номера или включении карточки) отказывает
  `409 {code: 'PHONE_TAKEN'}` (`PhoneTakenException`); фронт показывает `fields.phoneTaken`, бот на `/add`
  отвечает про номер. Индекс `IDX_account_phone_active` (частичный, неуникальный) — для поиска при входе.
- **Логин заводится каждой карточке при записи** (`ensureLogin` без условия) — роль можно назначить до
  первого входа.
- **Дата рождения** — отдельное поле везде (`@IsBirthDate`: реальная дата, ≥1900-01-01, ≤ сегодня); в
  регистрации обязательна. Мастер первого входа: пароль + недостающий профиль; закрыть нельзя только при
  временном пароле.
- **Регистрация** — повтор по номеру (`hasActiveWithPhone` → ALREADY_REGISTERED; незавершённая заявка
  awaiting_telegram|pending с тем же `whatsapp` ИЛИ тем же `instagramUsername` → ALREADY_SUBMITTED:
  `linkTelegram` подменяет введённый номер номером из контакта, и по одному номеру повтор не ловился);
  `requestCode` переиспользует строку по `whatsapp`. Подтверждение контактом с не-`+996` номером
  (`foreign_phone`), с номером действующего сотрудника (`phone_taken`) или с номером другой незавершённой
  заявки (`already_submitted`) бот отклоняет, заявка остаётся awaiting_telegram.
- **Поиск по номеру — одно правило** (`AccountsService.findSingleActiveByPhone`): только `isActive` и ровно
  одна карточка. Им пользуются вход и `linkTelegramChatByPhone`; последний отдаёт исход
  `linked|not_found|ambiguous`, бот на `ambiguous` объясняет, что номер у нескольких сотрудников, и отсылает
  к администратору (Instagram-логин больше не ждёт — см. запись выше). Сообщение об одобрении: «Вход по номеру: +996 (XXX) XX-XX-XX».
- **Контракты** — колонка `pin` удалена; проверки пересечения сроков больше нет (ключом был ПИН, по ФИО
  сверять нельзя — инициалы). Два договора на один период сохраняются, контроль на кадровике.
- **Миграции** `1793400000000-RemoveEmployeePin` (перед удалением переносит дату из настоящего ПИНа в
  пустой `birthDate`; правило разбора — статический метод класса: TypeORM считает миграцией каждый экспорт
  файла) и `1793410000000-RemoveContractPin`. `down` возвращает колонки пустыми.
- Удалены модули `common/pin.*`, `shared/lib/pin.ts`, `scripts/export-logins.py`.
- **Перед merge** — на проде только чтение: дубли телефона у действующих, заглушка `+996000000000`,
  номера не `+996XXXXXXXXX` (SELECT в плане). Такие люди не войдут, пока кадровик не исправит карточку.
- Вне рамок: общий пароль `123456` у тех, кто ни разу не входил (зная номер коллеги, можно войти первым —
  как раньше с временным ПИНом); закрывается отдельной задачей.

## Проверка лайков убрана целиком (2026-11-08, выкатывается релизом release/instagram-pin-security)

Ветка `feature/instagram-graph-comments`, поверх незакоммиченной Graph-задачи (запись
ниже). План: `.claude/plans/remove-likes-check.md` (4 итерации ревью). Коммит —
отдельно от Graph-задачи, только по команде владельца.

**Решение:** лайков в приложении больше нет — ни сбора лайкнувших, ни счётчиков,
истории, статусов, напоминаний, рассылки `mail.likes`, команд бота `/check` и
`/notify`. Мониторинг = посты аккаунта компании + комментарии сотрудников, всё через
официальный API. Cookie-сессия, автовход, подписки (`isFollowerOf`), скрапер Reels и
счётчик `likes` у Reels (метрика виральности, ключ `monitoring.likes`) остаются.

- Миграция `DropMonitoredPostLikes1793500000000`: `DROP TABLE monitored_post_snapshot`,
  из `monitored_post` удалены `likers`, `likersFetched`, `totalLikes`, `lastCheckedAt`,
  `mediaId` (приватный pk был нужен только запросу лайкнувших). `down` возвращает
  структуру, `mediaId` пересчитывает из `shortcode` копией алгоритма внутри миграции
  (функция `shortcodeToMediaId` удалена из кода), данные лайков — только из дампа.
- Миграция `DropLikesMailing1793500000100`: `mail.likes` удалён из `role_permission`
  и `mailing_template` — иначе сохранение прав роли падало бы на «Неизвестные права».
  `down` снова выдаёт подписку всем ролям; свой текст шаблона не восстанавливается.
- Таймстемпы `17935…`, а не `17934…`: `1793400000000`/`1793410000000` заняты планом
  `remove-pin-phone-login.md`.
- `MonitoringService` без `InstagramService` и снапшотов: `create`/`refresh` →
  `refreshFromGraph`; detail = summary + `checked` + `comments` + `nonCommenters`
  (тот же `nonCommenterAccounts`, что у `/comments` и рассылки); `findAll` аккаунты
  не читает. Удалены `GET :id/history` и `POST :id/remind` (404).
- `MonitoringGraphService` — единственный писатель строки поста.
- Удалены модуль `backend/src/likes/`, `getPostLikers` и обвязка в `InstagramService`,
  `shortcodeToMediaId`, `formatCheckResult`, `buildReminderText` (WhatsApp).
  `TelegramModule` больше не импортирует `LikesModule`, `MailingsModule`,
  `NotificationsModule` — DI проверен запуском backend.
- Фронт: удалены `entities/like-check`, таймлайн истории, кнопка «Отправить
  напоминание»; страница поста — только комментарии, ошибка «Обновить данные» —
  текстом, без диалога cookie; у `MonitoredThumbnail` нет пропа `version` (превью
  качается один раз). Статус сессии — ключи `instagram.sessionActive(As)`.

**Перед выкаткой (обязательно):** снять `pg_dump` таблиц `monitored_post`,
`monitored_post_snapshot`, `mailing_template`, `role_permission` — миграция необратимо
удаляет лайкнувших, историю лайков и свой текст `mail.likes`.

**Действие владельца после выкатки:** BotFather → `/mybots` → бот → Edit Bot → Edit
Commands — убрать `/check` и `/notify` у ОБОИХ ботов: тестового `@notify_test11_bot`
и боевого `@ssi_gp_kg_bot` (боевой — после выкатки). Код их не регистрирует, но меню
из BotFather остаётся до ручной правки.

---

## Посты и комментарии через официальный Instagram API (2026-11-08, выкатывается релизом release/instagram-pin-security)

Ветка `feature/instagram-graph-comments`. План: `.claude/plans/instagram-graph-comments.md`
(8 итераций ревью), research: `.claude/research/instagram-graph-comments.md`.

**Решение:** посты аккаунта компании, их метаданные и комментарии сотрудников идут
через официальный Instagram API with Instagram Login (`graph.instagram.com/v27.0`),
а не через cookie-скрапинг (риск бана). Лайкнувших официальный API не отдаёт —
лайки, `totalLikes`, история лайков, подписки и хэштеги остаются на cookie-сессии
и не менялись. *(Устарело: лайки убраны целиком — запись выше.)* Вебхук `comments` не делали (Live + Advanced Access + App Review) —
опрос кроном каждые 15 минут (`MonitoringGraphScheduler`).

- Новый модуль `backend/src/instagram-graph/`: клиент, token-сервис (токен в
  `app_setting` под шифром `CredentialCipher`, ключ `INSTAGRAM_CRED_KEY`), крон
  продления 04:00 (первое — как только токену сутки, дальше — раз в 7 дней; ошибка
  продления в отдельном ключе `refresh_error`, опрос её не стирает; `save()` и
  продление сериализованы in-process очередью — бэкенд один инстанс), `GET /api/instagram/graph/status`,
  `PUT /api/instagram/graph/token` (оба `monitoring.manage`).
- `MonitoringGraphService` — единственное место работы мониторинга с Graph.
  `pollRecent` общий для крона и кнопки «Обновить из Instagram» (409 при наложении).
  Graph-путь пишет только `igMediaId, caption, takenAt, commentCount, comments,
  commentsCheckedAt, thumbnail*`; путь лайков — только `likers, likersFetched,
  totalLikes, lastCheckedAt`; всё через `repo.update`, не `save` (крон и «Обновить»
  пишут одну строку одновременно). *(Устарело: пути лайков нет, Graph-путь —
  единственный писатель строки.)*
- Миграция `AddMonitoredPostGraphFields1793300000000`: `igMediaId` (unique),
  `commentsCheckedAt` (backfill из `lastCheckedAt`). Таймстемп больше
  `1793221000000` из соседних веток.
- «Не проверялся» для комментариев — `commentsCheckedAt === null` (remind-comments,
  `/comments` в Telegram: `snapshotEmpty` → `neverChecked`). Для лайков на фронте —
  `lastCheckedAt === null`: пост, созданный кроном, показывает «лайки ещё не
  проверялись», а не «♥ 0». *(Устарело: `lastCheckedAt` удалён вместе с лайками.)*
- Ошибки Graph: 190 → 503 `INSTAGRAM_GRAPH_TOKEN_INVALID`, 4/17/32/613 → 503
  `INSTAGRAM_GRAPH_RATE_LIMIT`, прочее → 502; без токена → 503
  `INSTAGRAM_GRAPH_NOT_CONFIGURED`. 401 наружу не отдаётся (фронт разлогинил бы).
- Пока токен не вставлен, «Обновить» и «Синхронизировать» отвечают 503 — лайки по
  такому посту тоже не обновятся (Graph-шаг первый, ошибка не глушится).
  *(Устарело в части лайков: «Обновить» — только Graph.)*
- Посты чужих аккаунтов, добавленные раньше вручную, на «Обновить» дают 422.
- Удалены `listRecentMedia/getMediaMetadata/getPostComments` из `InstagramService`.

**Перед выкаткой:** на сервере должен быть `INSTAGRAM_CRED_KEY` (он уже нужен
автовходу). После выкатки администратор вставляет токен: Мониторинг → плитка
Instagram → «Подключить / обновить токен» (инструкция — `docs/INSTAGRAM_GRAPH.md`).
Реальным токеном не проверялось — сетевые вызовы покрыты только моками.

Попутно замечено (не исправлялось, вне задачи): в `ky.json` плюральные ключи
заведены только с `_other`, а `Intl.PluralRules('ky')` для 1 даёт `one` — i18next
тогда берёт русский `_one`. У новых ключей этой задачи `_one` в ky заведён.

---

## Нейтральные статусы КПД — production, проверено 2026-10-28

По разрешению владельца выполнены commit/push/PR/merge/deploy текущей задачи.
Ветка fix/kpd-neutral-status сохранена текущей. Feature8829f68, merge свежего
main a20283a, PR15 https://github.com/ZhanybekDev/control_like/pull/15,
merge main c176c1f. CI40505457677 и production workflow40506305615 успешны;
сам deploy завершён 2026-10-27, финальная проверка production — 2026-10-28.
Backend119 suites/1457 tests, frontend160 files/1120 tests; оба lint/build PASS.

На production main-v2fK1e_w.js (HTTP200), health200, anonymous accounts401,
штатные проверки backend/Redis SET/GET/TTL успешны. Дневной список489: у всех
один нейтральный цвет, нет Telegram-меток/overflow. Сводка совпала с API:
Все497/Есть КПД76/Без КПД421; все16 сдавших без Telegram присутствуют среди76.
Проверены обе группы, поиск, возврат к25 строкам/пустому поиску/вкладке «По дням»;
console errors=[]. Отсутствие Telegram больше не перекрывает факт сдачи КПД.
Production-данные вручную не менялись; новых миграций/env/dependencies нет.
Сервер/API/права/уведомления прежние, linked оставлен в API для совместимости.

Отчёт: .Codex/reports/kpd-neutral-status.md. Итоговые документы публикуются
с [skip ci], без повторного деплоя. Предыдущие локальные заметки и личные файлы
сохранены; .claude/launch.json, AGENTS.md, KEYS.md, .agents/, прежний JSON областей
и изменения отчёта child-cabinets исключены из публикации. Ниже история этапов.

---

## Production release palvan / PR14 — 2026-10-27 — завершено

По запросу владельца PR14 merged в main: ae33425 Жаныбека + исправления 1c23df1,
merge0656e60. Branch CI40501823629 прошёл. В первом main CI40502435229 все1118
frontend-тестов прошли, но старый Radix hover-card timer в kpd-tree.test.tsx дал
ReferenceError window после закрытия jsdom. Исправлено 5fe3539: клики skipHover,
общий cleanup и восстановление mocks, включая прежний standalone case.
Полный frontend после исправления:160 files/1118 tests; backend119 suites/1457 tests;
lint/build проходят. Итоговый workflow40503434559 success: backend/frontend/deploy.
Production runner HEAD5fe35399fed21a1315e3013c3850ffaea960315e.

Обе миграции применены: AddSubdivisionDetails1793140000000 и
FixKyrgyzstanRegions1793141000000. До/после аккаунтов497, config_option108;
областей0→7; postalIndex/email/address созданы. Backup до миграций:
/home/mak/control_like_backups/pre-palvan-20261027T120037Z/database.dump,
1812736 bytes, pg_restore --list PASS,
sha256529273f9028548ee4305914665f65d9c264305e93e37bb6bf0c422b98a7cfbfc.

Production HTTP:health200, accounts401, private config-options/details401;
public config-options108 без currentHead, regions7. Backend healthy, все5 сервисов Up.
Серверный sha256 config-options.controller.ts совпадает с проверенным исходником.
Авторизованный browser загрузил main-BWjyd2T4.js вместо main-C9j1W2n9.js;
раскрытие, общий вид, поиск одного сотрудника, номера1…5, конфигурация64 строк,
новые реквизиты и8 пунктов выбора области (7+без области) проверены, console errors=[].
На проде формы не сохранялись; черновик закрыт. Сохранение реквизитов проверено
в отдельной копии локальной БД до релиза. Временные container/DB/port5176 удалены,
основной nod и localhost5175 health200. Локальный fix/kpd-neutral-status со всеми
незакоммиченными изменениями сохранён отдельно, в этот релиз не входит.

---

## PR #14 palvan: подготовка production release — 2026-10-27

Изолированная копия ветки codex/accounts-directory-redesign от ae33425.
Не включать незакоммиченный fix/kpd-neutral-status из основного checkout.
Исправлены устаревшие SQL/UI-проверки после перехода к семи фиксированным областям,
форматирование backend, RU/KY смены пароля, нумерация отсортированных строк,
фокус в свёрнутых группах и очистка показанного пароля после его смены.
Публичный GET /config-options сохраняет справочники без ФИО сотрудников;
GET /config-options/details с configuration.view/manage отдаёт currentHead.
Есть HTTP-регрессия запрета доступа и SQL-проверки новых миграций/реквизитов.
Backup production: /home/mak/control_like_backups/pre-palvan-20261027T120037Z/database.dump,
1812736 bytes, pg_restore --list проходит. До релиза regions=0, accounts=497,
config_option=108. Локально отдельная копия БД control_like_palvan_live:
поиск, два вида таблицы, раскрытие, 7 областей и сохранение реквизитов проверены
в авторизованном браузере с реальными данными; console errors=[].
Backend 119 suites/1457 tests PASS, frontend полный набор PASS; CI/merge/deploy далее.

---

## Дочерние кабинеты опубликованы и выложены — 2026-10-25

По запросу владельца выполнены commit/push/два PR/merge/deploy через штатный CI/CD.
Отдельное решение владельца: «Выкатить, доступ пока выключен».
CHAT_OBSERVATION_ENABLED не включали; default false, production .env не менялся.
Включение только отдельным разрешением после проверки владельцем связей/журнала.

PR #12 https://github.com/ZhanybekDev/control_like/pull/12 — схема/CRUD/аудит,
6c12fdf → main 7139545; production workflow 40126587352 success.
PR #13 https://github.com/ZhanybekDev/control_like/pull/13 — доступ/realtime/чат/UI,
e2142f0 → main 349f9f4; production workflow 40127125278 success.
Финальный CI: backend 118/1452, frontend 159/1115, оба lint/build PASS.
Production backend/Redis health и запись/чтение/TTL успешны. Публично health 200,
accounts/observed-rooms 401, POST /api/chat/uploads 401 без Location.
Отдаётся /assets/main-C9j1W2n9.js (200); форма регистрации открыта в браузере,
console errors=[]. SSH недоступен, пользователь не вошёл в production:
закрытые экраны, runtime env и прямой снимок production БД не проверены.
Сохранность прежних строк обеспечивается schema-only миграцией и SQL-тестами;
не выдавать это за прямую сверку production БД. Native Telegram ограничения ниже
остаются актуальны. Локальная main обновлена, перезапущены только nod backend/frontend,
health 200, личные файлы исключены. Итог docs с [skip ci] без повторного деплоя.

Ниже сохранена история реализации/проверок до публикации; её отметки «не
публиковалось» и «production не менялся» относятся к указанным прошлым этапам.

## Проверка Telegram Mini App — 2026-10-24

Владелец разрешил временный HTTPS-стенд и вошёл в Telegram Web. Фактический
локальный бот — @ssi_gp_test_bot (getMe), а не старый из run-app skill.
Настоящая Telegram-подпись: вход, дочерний список/матрица, send/edit/ПКМ,
forward обе стороны, клиентская загрузка фото, preview/original/видео playback,
cookie flags/Origin, revoke с viewer+draft и восстановление без draft, повторный
вход другим синтетическим аккаунтом/подпись реального кабинета — проверены.
HTTP document exact10400bytes, Range206/32bytes, scoped no-store. В Telegram Web
системный chooser/download event не перехвачены: сохранение документа не подтверждено.
Нативные Android/iOS не проверены; CUA macOS Telegram даёт ScreenCaptureKit -3811.

Исправлены найденные дефекты: nginx upload prefix без конечного / (иначе start
POST301 на HTTP/GET); @MiniAppScope только у GET/cabinets для авторов/forward.
Журнал и POST/PATCH/DELETE даже admin Mini App403, SQL/HTTP regressions закреплены.
Полные backend118/1452, frontend159/1115, оба lint/build и diff-check PASS.
Изолированная БД/4 аккаунта, bucket/5 объектов, RedisDB12, временные контейнеры,
cloudflared и секреты удалены. Меню тестового бота и обычный nod backend восстановлены.
Health200, guard401, аккаунтов517; V4/cab58/room27/3 сообщения владельца сохранены.
Обычный MINIAPP_URL по-прежнему пуст, флаг false. Production/Git не менялись.
Подробности и screenshot: .Codex/reports/child-cabinets.md.

## Дочерние кабинеты: обычные права автора — 2026-10-24

ВАЖНО: новое указание владельца отменяет прежний read-only. Подтверждено:
шеф пишет/отвечает/отправляет файлы/пересылает/меняет и удаляет СВОИ сообщения.
Все сотрудники родительского кабинета имеют доступ по прежнему правилу;
особую роль «шеф» не вводим. Ветка feature/child-cabinets от origin/main5885ee4.
Commit/push/PR/merge/deploy не запрошены. Актуальны .Codex/plans/child-cabinets.md
и .Codex/reports/child-cabinets.md; первоначальная версия только для чтения устарела.

parentId на прежних cabinet, RESTRICT/index/CHECK;1792800000000 применена только
локально. cabinet_access_audit без FK, связи+пересадки атомарны/CurrentUser/снимки,
no-op без записи; общий exclusive advisory lock, фоновые save не перетирают cabinetId.
Новых миграций/зависимостей для прав автора нет. История ретроактивная/вся глубина.
Матрица V/A↔B: потомок среди endpoints, предков V среди них нет. Прямое участие
приоритетно;2 не видит1↔3 в4→3→2→1,4 видит. Соседняя ветка через своего потомка.

В /chat/observed-rooms добавлены POST :id/messages, PATCH/DELETE :id/messages/:messageId,
POST :id/forward; canWrite:true. Common ChatService, shared tree lock, свежие ACL
и запись на одном manager/connection. Автор и кабинет из session/account, не body.
Edit/delete по authorId; source IDs/target rooms проверяются все, forward атомарен
по всем назначениям с постоянным порядком блокировок, targets peer+observed <=50.
Старые generic маршруты остаются участническими, scope не разрешает чужие IDs.

Новый ObservedThread использует MessageComposer/uploads, обычный Bubble/ПКМ,
selection/ForwardDialog; подпись «Дочерняя переписка». В normal thread карта
кабинетов включает третьего автора-шефа; notification подпись тоже реальная.
Уведомления только реальным сторонам, unread/bell/digest/read marks/typing/focus
шефом не наследуются. Права/создание задач не расширены. Files ACL/no-store
оригинал/превью/постер/Range прежние; generic upload/file rights не расширены.
User-room realtime только roomId и канонические действующие пользователи/sharedlock.
Кэш user/revision/roomId, revoke/401/disconnect/logout/account change/BFCache,
BroadcastChannel, Mini App cookie exchange; запоздалые ответы не возвращаются,
компонент с composer/draft/selection/viewer размонтируется при потере доступа.

Финал: backend118/1452, SQL27, frontend159/1115, оба lint/build PASS,10 старых warnings.
Live reply/edit/ПКМ own/foreign, forward туда/обратно, документ/скачивание11400байт,
подпись шефа у сотрудника, revoke с черновиком/POST404/restore с пустым полем;
старые multi-tab/logout/файлы/пагинация/матрица проверены. Console errors=[].
Нативный мобильный WebView не проверен; настоящий Telegram Web проверен выше.
Чтение не аудируется;
скачанное не отозвать, DB cycle trigger опционален/не реализован. Tenant сущности нет.

CHAT_OBSERVATION_ENABLED=false по умолчанию и после локальной проверки.
Production enable отдельно после проверки владельцем связей/журнала; rollback
false + restart всех backend. Публиковать отдельно PR1 schema/CRUD/audit и
PR2 access/realtime/UI OFF. Production не трогали.
Тестовые3 users/accounts/3 cabs/2 rooms/file S3 удалены; ранее5 тестовых тоже удалены.
Сохранены V4 cabinet58/room27/3 сообщения владельца из предыдущей проверки,
аудит тестовых связей сохранён. Исходных аккаунтов517, временных логинов нет.

---

## Поиск пользователей по области опубликован без деплоя — 2026-10-23

По запросу владельца выполнены commit/push/merge в main без выкатки.
Feature-коммит2798379, PR #11: https://github.com/ZhanybekDev/control_like/pull/11
CI39996705459 успешен: backend/frontend прошли, deploy пропущен для feature-ветки.
Merge в main df7fde5 содержит [skip ci]. Для этого SHA запусков workflow нет;
production по-прежнему отдаёт /assets/main-zae_639n.js, как перед публикацией.
Workflow, production env и данные не менялись. Следующий обычный выпуск
по-прежнему управляется существующим CI/CD.
Локальная main обновлена, перезапущены только backend/frontend своего nod stack;
все пять сервисов работают, health200. Личные файлы исключены из Git.
Итог документации публикуется отдельным docs-коммитом с [skip ci].

---

## Область в поиске пользователей — 2026-10-23

Ветка feature/accounts-region-filter от актуальной origin/main bc55358.
По просьбе владельца добавлены фильтр «Область» перед районом и поиск названия
области в общей строке таблицы пользователей. Источник — существующий
config_option.region; backend, схема, зависимости и права не меняются.

AccountsFilters.region хранит ID строкой, старый localStorage читается без
потери района/должности/назначения. Смена области атомарно сбрасывает район,
варианты районов ограничиваются областью. Принадлежность учитывает родное ПССИ
и действующее назначение через relatedSubdivisions/pssiDisplayName; будущие и
завершённые назначения исключены. Счётчики областей считают сотрудника один раз.
Счётчики должностей/направлений ограничены областью, прежние варианты с нулём
сохранены. При первом прогоне найдено исчезновение должностей вне области —
исправлено сохранением полного списка вариантов и отдельным отбором для счёта.

Проверено: frontend 156 файлов / 1103 теста; lint (0 ошибок, 10 прежних warnings),
build. Live IAB на настоящей локальной БД: все 9 групп/счётчики, Нарын32/Чуй83
с временным сотрудником, район Нарын4, смена области сбрасывает район, сохранение
после reload, текстовый поиск «Нарынская область» в Чуйской находит сотрудника
с активным назначением (1 строка). RU/KY переключены и проверены, console errors=[].
Тестовый local_region_filter_verify создан только для проверки, выполнен logout,
пользователь и аккаунт удалены, вкладка закрыта. Остаются 517 аккаунтов,
112 config_option и 9 областей. Стенд nod работает, health200.
Self-review завершён. Владелец разрешил ship в main без деплоя.
Ветка проходит CI; коммит слияния в main должен содержать [skip ci], поскольку
единственный workflow автоматически выкатывает каждый обычный push в main.
Логи: /tmp/nod-account-regions-{all-tests,tests,lint,build}.log.

---

## Локальное распределение ПССИ по областям — 2026-10-23

По просьбе владельца изменены только данные локальной Docker-БД nod/control_like.
Созданы 7 областей и отдельные группы «г. Бишкек», «г. Ош»; regionId назначен
65 из 66 подразделений. Центральный аппарат оставлен без области. «Чуй» и
«Чуй облусунун Аламудун райондук САКБму» отнесены к Чуйской области.
Все 112 прежних config_option сохранили id/category/value/createdAt;
46 должностей не изменены. Назначение выполнено одной транзакцией под общим
advisory lock179271 с проверками до/после. Прямые снимки БД совпали по исходным
полям точно; API форматирует createdAt до миллисекунд. HTTP API подтвердил связи;
live IAB в регистрации показал все группы и вложенные ПССИ. Экран конфигурации
требует логина, для проверки использована публичная форма без отправки заявки.
Резервная копия: /tmp/nod-local-region-assignment-before.sql; снимки/SQL:
/tmp/nod-local-region-assignment-*.json и /tmp/nod-local-region-assignment.sql.
Production, код, миграции и Git remote не менялись. Локальный стенд работает.

---

## Выкатка областей и ПССИ — 2026-10-23

По разрешению владельца выполнены commit/push/PR/merge/deploy. PR #10 слит
в main9aa9b7e. CI ветки39988659261 успешен; CI/CD main39991574106 прошёл,
включая production deploy на self-hosted runner. Автор коммитов — Bvivg из git config.
Личные .claude/launch.json, .agents/, AGENTS.md, KEYS.md не публиковались.

Перед слиянием учтены актуальные878c834/a347d03 из main: конфигурация и
нормализация названий в фильтрах/селектах сохранены. Новая миграция перенумерована
1792773182000 после опубликованной179274; локальные записи ещё неопубликованной
миграции переименованы, данные не переносились. Проверено повторно backend
117 suites/1425 tests, frontend156 files/1094 tests; оба lint/build; LinuxNode24
10 files/64 профильных теста; CI проверил всю цепочку миграций на пустой PostgreSQL17.
После merge IAB registration: ПССИ нормализуется для показа и остаётся выбираемым,
область не selectable option; errors=[]. Тестовые записи удалены.

Production после деплоя: health200/statusok, GET/subdivision-regions200=[];
GET/config-options возвращает regionId/region. Все108 прежних config_option,
включая64 ПССИ, совпадают по id/category/value/createdAt со снимком до выкатки.
Сборка main-zae_639n.js заменила main-CqC-AA7Y.js и содержит новый API областей.
Области и привязки создаются через карточку конфигурации, автоматического заполнения нет.

Локальная main обновлена, только контейнеры backend/frontend проекта nod
пересозданы после смены ветки; Telegram — тестовый @ssi_gp_test_bot, health200.
Production env/зависимости прежние. Итоги документации публикуются [skip ci].
PR: https://github.com/ZhanybekDev/control_like/pull/10
Deploy: https://github.com/ZhanybekDev/control_like/actions/runs/39991574106
Артефакты: /tmp/nod-regions-production-verification.json и /tmp/nod-regions-ship-*.log.

---

## Области отдельно от ПССИ — 2026-10-23

feature/subdivision-hierarchy от main bec752d, commit/push/deploy не запрошены.
Финальное уточнение владельца: области — отдельная сущность, сотруднику нужно
выбирать конкретное ПССИ. Редактор скрыть в карточке конфигурации. Граф — в оргструктуре.

- Новая subdivision_region(id,name,createdAt), у прежних config_option только
  nullable regionId + FK RESTRICT/index/CHECK категории. Миграция 1792773182000
  не переносит, не создаёт и не переписывает прежние записи справочника
- GET /config-options возвращает прежние варианты с joined region. Области
  получают отдельный GET/POST/PATCH/DELETE /subdivision-regions; чтение публичное
  для группировки регистрации, все изменения строго configuration.manage
- ConfigOptionsService управляет обоими справочниками с общим transaction lock
  179271. ПССИ обновляется с тем же ID. Область должна существовать в отдельной
  таблице. Удаление используемой области =409; rename не меняет ПССИ/сотрудников
- Селекты сотрудника/регистрации/командировок/должностей и аудитории рассылок
  предлагают только ПССИ. Область — заголовок группы. Названия/состав адресатов,
  бизнес-поля account/заявок/должностей/рассылок и backend-сервисы не менялись
- Конфигурация: карточка «Подразделения», внутри окно с отдельным редактором
  областей и таблицей ПССИ/область. Карточка использует существующий DashboardTile,
  URL /configuration?subdivisions=1 сразу открывает редактор. Вложенные формы проверены
- Оргструктура view=subdivisions: существующий OrgTree, узлы областей с отрицательными
  ID только для отображения, ПССИ — с исходными положительными. Коллизии ID двух
  таблиц покрыты тестом. Поиск/раскрытие/zoom/pan, layout=canvas и RU/KY
- Скрипт переноса, self-parent и group/unit прежних вариантов исключены.
  Области/связи заполняются через интерфейс. До разрешения ship/deploy production не менялся

Прежняя неопубликованная self-parent схема снята только на control_like и
control_like_test при пустых связях. Все 111 существующих config_option,
включая пользовательскую «Чуй», сохранены: ID, value, category, createdAt
сравнены со снимком /tmp/nod-regions-before-control_like.json и совпадают.
Тестовые TEST_REGION_*/TEST_CARD_* и regions_verify/роль удалены, regionId пустые.
Никаких автоматических догадок, какие прежние ПССИ являются областями.

Проверено: backend 117 suites /1425 tests; frontend 156 files /1089 tests,
оба lint/build, 10 прежних frontend warnings. После последнего уточнения карточки
повторены UI lint/build, 10 профильных тестов и полный frontend: 156/1089 успешно.
PG: up/down/up без потери ПССИ, два пространства ID, FK/категория, область не в
picklist, rename, гонка удаления/назначения, concurrent name-only update.
HTTP local: used-region DELETE409, invalid region400, anonymous POST401,
org.view+org.manage POST403. Для проверки роли создана через API: прямой SQL
не сбрасывает процессный кэш RolesService; все временные роли убраны через API.
IAB: отдельная область, ПССИ/сохранение профиля без возможности выбрать область,
rename, снятие/возврат области, граф/раскрытие/zoom, RU/KY, console errors=[].
Карточка скрывает таблицу; вложенная форма сохраняется без закрытия редактора,
отмена/закрытие возвращают к карточкам, ссылка из графа открывает нужное окно.
Self-review и повтор success path успешны. Стенд nod оставлен работающим, health200.
Артефакты: /tmp/nod-regions-*.log, /tmp/nod-regions-live/card.png и graph.png.
Личные .claude/launch.json, .agents/, AGENTS.md, KEYS.md не менять/не публиковать.

---

## Выкатка командировок и КПД — 2026-10-23

По разрешению владельца main обновлена, реализация опубликована коммитом
05dc33f. PR #9 слит в main: f97e15a. CI ветки 39897922121 и CI/CD main
39898210304 успешны, включая production deploy. Локально повторены backend
115 suites / 1412 tests и frontend 154 / 1079, оба lint/build; 10 прежних
frontend warnings. Реализация совпадает с ранее проверенным live diff.

Production: /api/health=200/status=ok; main-B-fVyFR8.js совпадает с локальной
сборкой и содержит новое API/фильтры. /api/org/secondments без входа =401
(до выкатки =404). Release подтвердил Redis SET/GET/TTL из backend. Python
urllib получил 403, повтор curl прошёл. Закрытые пользовательские сценарии
проверялись локально; персональные данные production не менялись.
Новых env/миграций/зависимостей нет. Личные файлы не публиковались, поднятые
для тестов postgres/redis nod остановлены, skud-photos не тронут.
PR: https://github.com/ZhanybekDev/control_like/pull/9
Deploy: https://github.com/ZhanybekDev/control_like/actions/runs/39898210304

## Оргдеревья и командировки — уточнение «везде» (2026-10-22)

Пользователь уточнил: сотрудник нужен у обоих районов во всех представлениях,
включая «Оргструктура → Структура / КПД». Продолжена та же локальная ветка
feature/secondment-display, без commit/push/deploy.

GET /org/secondments возвращает публичный OrgHolder, родное/принимающее
подразделение и штатную позицию. Без месяца — командировки на сегодня, с месяцем —
пересечение периода до сегодня. Роль видна только accounts.view/superuser;
личные метрики — только org.view/superuser и за явно указанный месяц; остальные
получают null. Контакты, Telegram и ПИН в ответ не добавляются. Неактивный держатель
отображается приглушённым, его прошлые задачи остаются в подсчёте, как раньше.

Физические /org/tree, /org/children, positionId/parentId и подбор должности
сохранены. Виды /org добавляют группу «Прикомандированные» и только самого
сотрудника, без его штатных подчинённых. У родного видна отметка назначения,
у принимающего — происхождение. Временные отрицательные ID живут только
в браузере; API и действия должностей их не получают. Временные узлы нельзя
править/удалять/оповещать; штатные действия сохранены, включая вакантного
руководителя, под которым сейчас показана временная группа. Старый серверный
контроль оповещений по реальной иерархии не расширялся. Счётчик в оповещении
руководителя также включает прикомандированных (forNodes(..., true)); текст,
пауза, доступ и канал доставки прежние.

Метрики имеют совместимый opt-in includeSecondments=true: входы принимающего
подразделения получают задачи гостей, общий предок считает DISTINCT task.id,
задачи самого руководителя отделены. Без флага старый результат сохранён.
Сводка остаётся полной месячной по сотруднику, без распределения по дням службы.
Если подразделение не имеет единственного входа в штатное дерево, временная
группа показывается отдельным корнем с его названием: начальник не угадывается.
Новых таблиц, миграций и зависимостей нет. Создание/правка/удаление аккаунта
инвалидируют accounts/org/activity, чтобы командировка не оставалась в кэше.

Проверено: настоящий PostgreSQL — оба района/общий предок, alias логина,
цикл, интервалы/открытый срок, выключенный сотрудник, без должности и неоднозначный
вход. Реальный API — 401/403/400, сокрытие роли/Instagram/метрик, старый запрос.
Браузер — оба дерева, отметки, 1 из 2 у обоих районов и у общего директора,
смена месяца, RU/KY, 390 px без переполнения, штатное меню и отсутствие действий
у временных узлов; успешный путь повторён после self-review.
Backend: 115 suites / 1412 tests, lint/build успешны. Frontend: 154 / 1079,
после исправления типов нового теста повторены его тест/lint/build.
10 прежних frontend warnings. Артефакты /tmp/nod-kpd-secondment.
История командировок по-прежнему зависит от сохранённых полей аккаунта.
Завершённая в середине месяца: нет в текущем дереве, в месячном КПД остаётся
1/2; после self-review проверены API/браузер. Свои 2 аккаунта, 2 логина,
2 задачи и 4 должности удалены с проверкой ссылок/владения; обе вкладки закрыты,
RU/viewport восстановлены, стек nod остановлен, skud-photos не тронут.

# MEMORY.md — Control Like

## КПД у обоих районов и фильтр назначения (2026-10-22)

Продолжение feature/secondment-display, без commit/push/deploy. Пользователь
уточнил назначение: сотрудник из Свердловского района работает для Центрального
аппарата; КПД должен быть виден обоим районам с пометкой у родного. Фильтр «Куда
откомандирован» нужен и в КПД, и в сотрудниках. Прежнее уточнение сохранено:
карточки не повторяют родное подразделение, уже указанное отдельным полем.

KpdActivityService сохраняет прежний pssiName (фактическое место) и добавляет
homePssiName/secondedTo. За день командировка определяется на дату КПД; за месяц —
пересечением сроков, включая завершившуюся в середине месяца. В текущем месяце
будущие даты не выдаются за уже выполненную работу. Одна строка на сотрудника/
отчёт, общий счётчик не удваивается. CSV сохраняет прежние первые семь столбцов
и добавляет родное подразделение и назначение с csvSafe.

Лента и месячная сводка: общие SubdivisionFilters и KpdSubdivision, видимые подписи
«Район»/«Куда откомандирован», совпадение по любому из двух районов, отметка места
командировки в карточке/полном отчёте/списке не сдавших. Сортировка сводки идёт
по отображаемому родному району. AccountsFilters тоже находят человека у обоих
районов; назначение применяется вместе с районом/должностью, счётчики/пагинация
учитывают отбор. Старые сохранённые настройки района/должности не теряются,
назначение сохраняется тем же ключом. RU/KY переведены. Права и штатные должности
не менялись: оргдерево считает задачи и не является лентой ежедневных КПД.
Миграций и новых зависимостей нет.

После self-review полные gates повторены: backend 113 suites / 1400 tests,
frontend 152 / 1073; оба lint/build успешны (10 прежних frontend warnings).
Реальный API/PostgreSQL: дата, открытый/конечный срок, середина месяца, одна строка,
CSV, 401 без сессии и 403 обычному user. Браузер с настоящим backend: сотрудник
виден у обоих районов, совместные фильтры КПД/сотрудников, сохранение после reload,
сводка завершённой командировки, RU/KY, 390 px без внешнего переполнения; повторено
после сохранения контракта API и добавления видимых подписей. Свои 6 аккаунтов,
2 логина и 4 отчёта удалены, вкладка закрыта, viewport/язык/фильтры восстановлены.
Стек nod остановлен, skud-photos не тронут. Артефакты /tmp/nod-kpd-secondment.

Ограничение прежней модели: история определяется сохранёнными полями карточки,
отдельного журнала нет. После очистки/замены командировки её прошлое назначение
из этих данных восстановить нельзя. Месячный счётчик остаётся общим числом КПД
сотрудника; пропорциональное распределение дней/задач по районам не добавлялось.

Уточнение экрана закрыто ответом «везде»: оба дерева /org доработаны выше.

## Откомандирование — отображение направления (2026-10-22)

Ветка feature/secondment-display от свежей main e249cfc, изменения локальные,
без commit/push/deploy. В таблице сотрудников рядом с бейджем явно видны
родное → принимающее подразделение и даты, включая неназначенный срок возврата.
Пользователь уточнил: в карточке родное подразделение уже указано выше и повторять
его не нужно. Карточка и «Обо мне» показывают только «Откомандирован в», место
и срок. Общий SecondmentDetails включает источник только по showOrigin в таблице.
Русский/кыргызский переводы добавлены; сервер, миграции, права, фильтры, формы
редактирования и определение действующей командировки не менялись. Новый маркер
подрядчика из main сохранён.

Frontend: 152 файла / 1064 теста прошли; после уточнения повторены 36 тестов
четырёх затронутых сценариев, lint/build успешны (10 прежних Fast Refresh warnings).
Self-review выполнен. На локальном dev-стенде с настоящим backend/PostgreSQL
в браузере проверены таблица, карточка, профиль, RU/KY, действующая/бессрочная/
будущая/завершённая командировки и сотрудник без командировки. На ширине 390 px
карточка/профиль не переполняются; таблица сохраняет свою внутреннюю прокрутку.
После уточнения повторно проверены отсутствие дубля источника в карточках и
сохранение направления в таблице. Свои 5 аккаунтов и 1 логин удалены,
временные вкладки закрыты, размер/язык браузера возвращены; стек nod остановлен,
соседний skud-photos не тронут. Артефакты /tmp/nod-secondment-display.

## Дедупликация до загрузки — 2026-10-22

Ветка feature/chat-upload-preflight от main d7e4ac0, реализация завершена.
2026-10-22 по разрешению владельца опубликован commit e9f475c; PR #8 слит в main
(e7f2282). CI ветки 39745554257 и main 39755456451 успешны. Production-деплой
39755456451 завершён: Redis healthy, SET/GET/TTL из backend работают. В браузере
ssi-dev.com открывает Главную с новой сборкой main-BuO7cxaD.js, /api/health отвечает
status=ok/service=control-like-backend. Production-файлы и пользовательские данные
при проверке не менялись. Прямое открытие hash.worker-tDDFIVaL.js браузер заблокировал
(ERR_BLOCKED_BY_CLIENT), отдельная сверка содержимого Worker в production не подтверждена.
Клиент после подготовки медиа считает SHA-256 чанками 2 МиБ в Worker (@noble/hashes
2.4), ждёт проверки, затем загружает только при need_upload. Совместимый POST
chat/uploads принимает sourceSha256/uploadId; attached создаёт свой ready attachment
с новым именем на существующий ChatFile. ACL в одном SQL: свои неотправленные черновики
либо живые сообщения комнаты текущего кабинета; ready + существующий file. Хеш не
является пропуском. FOR UPDATE файла и touch linkedAt держатся до INSERT/COMMIT.
Индекс (kind,sourceSha256) достаточен: EXPLAIN ANALYZE проверен на 50 000 строк.

По просьбе владельца временный ожидаемый хеш перенесён в Redis. Предложенная колонка
expectedSourceSha256 и миграция 1792660000000 удалены до публикации. Собственная пустая
колонка и запись миграции отменены в локальных control_like/control_like_test после
проверки последней миграции. Production миграция не затрагивала. Entity и схема БД
не меняются; sourceSha256 хранит только проверенное значение.
UploadExpectationsService (@redis/client 6.3.0) хранит {sha256,token} по userId/uploadId
на 24 часа; для legacy-клиента явно sha256:null. Потеря/истечение ключа — 410, отказ/
повреждение Redis — 503, без пропуска сверки. Redis 8.10.2-alpine добавлен в dev/prod
compose и CI, REDIS_URL — в оба env.example и локальный backend/.env. В production
порт не публикуется, host dev — localhost:56379; память 64 МиБ/noeviction, контейнер
128 МиБ. RDB/AOF отключены. При перезапуске Redis незавершённую загрузку выбирают заново;
то же касается загрузок предыдущей версии без ключа при первой выкатке.

Complete блокирует attachment, сверяет фактические размер/хеш до processing; mismatch
удаляет staging row и объект, 400 выдаёт после COMMIT. Повторы start/complete
идемпотентны; start блокирует ту же строку для гонки с complete и удалением Redis-ключа.
Token поколения + Lua DEL защищают новую загрузку от поздней очистки старой. Очистка
после COMMIT при отказе Redis логирует проблему и оставляет TTL; отмена, готовые файлы,
проверенные повторы complete, вход и чаты продолжают работать без Redis. Команды имеют
таймаут 2 с, offline queue отключена; соединение восстанавливается в фоне.

Готовый WebP/MP4 переиспользуется без версии обработки. Старые записи без sourceSha256
просто требуют обычной загрузки. Brotli — только хранение; комментарий фиксирует порядок
при будущем HTTP encoding. Метрики — Logger preflight outcome/savedBytes и hash_mismatch.

Проверено: backend 112 suites / 1383 tests, frontend 152 / 1061; lint без ошибок
(10 прежних frontend Fast Refresh warnings), оба build успешны (предупреждения virtua).
Реальный Redis: TTL/истечение, legacy-null, изоляция, отсутствие продления TTL, очистка
поколений, повреждение и отказ. PostgreSQL: права/гонки/неизменность схемы/индекс.
Chrome production build + MinIO/PostgreSQL/Redis: документ, подготовленное фото, видео,
повтор без PUT, имена/отправка, права, Brotli download, mismatch без row/MinIO object,
отмена на 150 МиБ и отказ Worker, без pageerror. Остановка/перезапуск Redis: 503/410
без fail-open, вход/чаты/готовое вложение/отмена работают; Chrome показывает ошибку
истечения и удаляет неудачный черновик. После self-review повторно пройдён успех и отказ.
Safari/iOS/Telegram WebView и полный цикл новой загрузки в production ещё не проверены;
production smoke Главной/health/новой сборки и Redis пройден. Complete дополнительно
читает MinIO перед обработкой. Спецификация: docs/CHAT_UPLOAD_PREFLIGHT.md.
Артефакты /tmp/nod-upload-redis, предыдущие /tmp/nod-upload-preflight.
Свои 3 сотрудника/кабинета, 12 вложений и 5 файлов удалены; локальные серверы и
postgres/minio/redis nod остановлены, соседний SKUD продолжает работать.


---

Живой контекст проекта. Это внешняя память Claude между сессиями. Пополняется **в конце каждой задачи**, не в начале.

**Последнее обновление:** 2026-10-22

---

## Зависший бейдж прочтения чата (2026-10-21, fix/chat-read-badge)

По запросу обновлена main до 57b7bd5, создана отдельная ветка; локальные файлы владельца
сохранены. 2026-10-22 владелец разрешил обновление main, коммит и push фикса чата.
Затем отдельно разрешён деплой; PR #7 слит в main (bde2e465), CI ветки зелёный
(39722226129). Штатная выкатка Actions 39722685764 успешна (backend/frontend/deploy).
Production health=200; сайт и /app отдают realtime-bridge-UREJFHuN.js с SHA проверенной
локальной сборки и новым guard прочтения. Chrome после обновления открывает Главную;
API чатов без сессии возвращает 401. Локальная main обновлена, личные файлы сохранены.

Причина в Transcript: layout effect рассчитывал видимую часть по ref предыдущего render,
а после первого измерения virtua не пересчитывал её. В коротком треде нет scroll-события,
поэтому POST /read мог не отправляться даже при видимом сообщении. Ref теперь обновляется
в layout effect; расчёт ждёт settled и ненулевой высоты, повторяется после измерений и resize.
Backend, правила внимания/прочтения и уведомления не менялись; общий компонент сайта/Mini App.

Четыре регрессионных теста Transcript; frontend 150/1055, backend 110/1346 зелёные,
оба lint/build проходят (10 прежних frontend warnings). В обычном Chrome проверены
короткая история и realtime без прокрутки, исчезновение двух бейджей, фон/возврат,
длинная история с сообщением ниже экрана, мобильная высота/resize. Для настоящего фокуса
Chrome запущен отдельно, CDP подключён с noDefaults: Playwright иначе принудительно
эмулирует фокус всех вкладок. Тестовые сотрудники/кабинеты/чат удалены, стенд остановлен;
чужой Docker-стек SKUD не затрагивался. Артефакты проверки — /tmp/nod-chat-read.

---

## Telegram → Web Push (2026-10-21, feature/web-push-telegram-priority)

Реализация согласована владельцем; 2026-10-21 отдельно разрешены коммит, push, PR, merge,
новый тег и деплой. Релиз выполняется штатным GitHub Actions при обновлении main.
Выпущено: PR #6, feature-коммит 13a950c, merge 0324aad, тег v0.1.0. CI ветки,
main и тега зелёный; production deploy 39540123318 успешен. Chrome на ssi-dev.com:
health=200, ПИН/пароль без pageerror, новые API защищены (401 без сессии), bundle содержит
новые маршруты, SHA worker совпадает с релизом и новый worker реально установлен.
Прямой SSH недоступен (Tailscale timeout, LAN key rejected); использован штатный раннер.
Cloudflare отдаёт worker с max-age=14400; фактическое обновление в Chrome подтверждено.
NotificationsModule экспортирует
NotificationChannelService и WebPushService; бизнес-отправители выбирают Telegram → Push,
Telegram-диалоги регистрации/паролей/расписок КПД сохраняют исходный sender. Прямой Push
сам проверяет Telegram, а task_assigned доставляется только своим внешним маршрутом.
Неизвестный результат Telegram не разрешает резерв; 4xx возвращаются адресно. Текст+QR
не дублируются Push при частичном успехе Telegram.

Миграция 1792440000000 добавляет user.notifications_enabled (backfill EXISTS) и nullable
push_subscription.browserBinding, сохраняя подписки/VAPID. Изменения подписок и агрегата
транзакционны. HttpOnly-cookie push_browser хранит capability отзыва; в БД SHA-256.
Первая cookie — HMAC endpoint с существующим JWT_SECRET: параллельные регистрации одного
endpoint получают одинаковую привязку при любом порядке ответов. Старые cookie сохраняются.
Logout очищает сессию даже при отказе БД; login отзывает старую привязку браузера.

Worker: нейтральный верхний payload для старого клиента, личный вложенный payload только
после /api/auth/me с cookie + локальный owner Cache API. Web Locks и epoch защищают гонки
выхода/смены аккаунта; epoch теперь также в Cache API, не в localStorage. Закрытие показанного
выполняется даже при ошибке хранилища. Отдельный Web Lock сериализует запросы подписки
со сменой cookie сессии; expectedUserId защищает также отписку. Устаревшая A не меняет B.
JWT и личное содержимое не кэшируются.
Предложение RU/KY доступно также в мастере первого входа: требование Telegram не снято.
Ручное отключение не восстанавливается синхронизацией; native subscribe ограничен 20 с,
native cleanup при logout — 5 с. Ошибки localStorage не мешают закрыть предложение.

По замечаниям review: канал события выбирается один раз; сроки и отмена TG-дайджеста
сохранены. Ссылка Push и Telegram берётся из одной строки с максимальным id. Ошибка Push
адресата учитывается в failed и не прерывает batch; частичная рассылка завершается sent,
не возвращается в расписание. Длинный текст хранится в существующей notification как
external_message (groupKey=null), исключён из всех операций колокольчика. Личный ресурс
/api/notifications/messages/:id ограничен userId и no-store; /messages/:id не требует
mailings.view. Напоминания о лайках/комментариях открывают /posts/:id, доступный обычному
user через существующий read API; административные права не расширены.

Проверены реальные Chrome/cookie/закрытая вкладка/API/колокольчик на локальном HTTPS с
production-параметрами; входящий Push через CDP. Настоящая FCM-регистрация и резервная доставка подтверждены в persistent-профиле Chrome
при закрытых вкладках: тестовый Telegram отклонил фиктивный чат (400), затем Push доставлен.
Повторный полный прогон после исправлений: backend 107/1335, frontend 148/1054;
lint/build зелёные (10 прежних frontend warnings). В Chrome повторены quota/logout,
закрытая вкладка с HttpOnly-cookie, смена аккаунта, два устройства и обратный порядок
параллельных регистраций. Обычный user читает полный текст и пост, чужое сообщение — 404,
колокольчик работает прежним образом. Повторный review выполнен отдельным проходом кода.
Подробности и порядок обычного обновления — WEB_PUSH.md; прогресс — PROGRESS.md.


## Освобождённые от КПД не видны в «КПД за этот день нет» (2026-09-30)

Владелец по скриншоту спросил про белые плашки (роль без КПД — «КПД по должности не
требуется») и решил: не показывать вовсе. `dayReport.missing` теперь только обязанные,
поле `writesKpd` из ответа убрано, ключ `activity.kpdPoDolzhnostiNe` удалён из обоих
словарей. В `daysOfMonth` недостача считается по КПД обязанных (второй `countsByDay`):
раньше отчёт замдиректора «закрывал» чужой пропуск, и счётчик у дня расходился со списком.
Написавший освобождённый в ленте остаётся — отчёт есть отчёт.

---

## PR #5 (чат кабинетов + единый Mini App, автор Баатырбек) влит с правками (2026-09-30)

Владелец попросил смержить. Ветка слита со свежим `main` (конфликт — только шапка
MEMORY.md), три параллельных ревью (безопасность / данные и прод / фронт и КПД) и
ревью правок. Что сделано поверх работы автора и почему:

- **Прод упал бы на первой автовыкатке**: бэкенд требует `S3_*`, `CHAT_*` через
  `getOrThrow`. На сервер ДО merge дописаны `S3_ACCESS_KEY/SECRET_KEY` (сгенерированы
  `openssl` на сервере), `S3_BUCKET=chat`, `S3_REGION`, `CHAT_MAX_FILE_MB=200`,
  `CHAT_UPLOAD_PART_MB=10`, `CHAT_TG_DIGEST_DELAY_MIN=5`, `MINIAPP_URL=https://ssi-dev.com/app`;
  копия — `.env.bak-2026-09-30`. `KPD_MINIAPP_URL` (старое имя) удаляется только ПОСЛЕ
  зелёной выкатки — до неё работает старый код. Правило записано в `docs/DEPLOY.md`.
- **Кнопка КПД у всех 45**: без `MINIAPP_URL` бот при старте ставит `{type:'commands'}` каждому
  чату. Теперь заданный `MINIAPP_URL` обязан быть `https://`, иначе падение при старте.
- **CSRF/CSWSH**: при `COOKIE_SECURE=true` кука Mini App — `SameSite=None; Partitioned`, а ни
  сокет, ни изменяющие запросы источник не проверяли (чужой Mini App в той же партиции
  `web.telegram.org` читал бы чаты и писал от имени). `common/cross-origin-protection.ts` по
  алгоритму Go 1.25 `CrossOriginProtection`: `Sec-Fetch-Site` → иначе `Origin` против `Host`
  (не против `FRONTEND_ORIGIN` — на проде он `http://10.80.10.128`, а сайт живёт на домене).
  Middleware в `main.ts` + `allowRequest` у socket.io. Следствие: `enableCors(FRONTEND_ORIGIN)`
  для изменяющих запросов больше ничего не разрешает — кросс-origin POST получит 403.
- **ffmpeg** на недоверенном файле: `-protocol_whitelist file` + `-format_whitelist` контейнеров
  (HLS-плейлист с `video/*` читал бы файлы сервера / ходил в MinIO; в Debian ffmpeg 5.1 нет
  поздней проверки расширения, которая спасает ffmpeg 8 на маке).
- **Регрессии КПД в Mini App**: вернулся черновик в `localStorage` — ключ
  `kpd:draft:<userId>:<day>`, хранит и `base` (текст, с которого начат), чтобы старый
  черновик не затёр КПД, сохранённый позже с сайта; ошибки — `requestFailureText` на языке
  интерфейса + «Повторить» (экраны и открытие сессии); выход не зависит от Push API
  (`releasePushOnLogout`: отказ браузера → подписку снимает сервер).
- `scripts/dev-seed-cabinets.sql` в `rsync-excludes.txt` — ставит известный пароль логинам.
- **Грабля Vitest 4**: ошибка, брошенная функцией из `vi.mock`-фабрики, валит тест, даже если
  код её перехватил. Для сетевых отказов подменять `fetch`, как в остальных тестах.

**ВЫКАЧЕНО 30.09** (merge 9d697f0): миграции `CreateCabinets/CreateChat/CreateNotifications`
применены, MinIO healthy, «Кнопка меню: обновлена в 47 чатах из 47» → `web_app` на `/app`,
кросс-сайтовый POST на проде → 403, свой → проходит (проверка Origin/Host через Cloudflare
Tunnel работает). После выкатки: VAPID-ключи сгенерированы в контейнере backend, старая
`KPD_MINIAPP_URL` удалена, backend перезапущен. На проде `FRONTEND_ORIGIN=http://10.80.10.128` —
поэтому у сообщений чата в Telegram нет кнопки «Открыть» (`chat.config.ts` берёт её только
с https); предложено владельцу сменить на `https://ssi-dev.com`.

**Шаблоны .env**: `.env.example` (прод) переписан — у каждой переменной «обязательно/нет»,
что делает и как получить; секреты пустые. `backend/src/config/env-example.spec.ts` находит в
коде все чтения окружения и падает, если переменной нет в `.env.example` или
`backend/.env.example` — пропуск вроде `S3_*` в PR #5 теперь ловит CI до merge.

**Оставлено автору** (в комментарии к PR): пересылка «живой» карточки задачи в чужой кабинет,
отзыв сессии Mini App при отвязке Telegram (живёт до 12 ч), квоты загрузок и очередь видео,
отдельный пользователь MinIO вместо root-ключей. PR #4 (выкатка по тегам) закрыт по решению
владельца — противоречит действующей автовыкатке.

---

## Автовыкатка: push в main → GitHub Actions → прод (2026-09-29)

**Зачем.** `./deploy.sh` лил на прод рабочее дерево мака, а не git: могло уехать
незакоммиченное, гейты никто не гарантировал, и за неделю `main` на GitHub ушёл на 31
коммит (вся оргструктура, PR #3) вперёд прода, которого никто не выкатил.

**Как устроено** (`.github/workflows/deploy.yml`, подробно — `docs/DEPLOY.md`):
- `backend` и `frontend` — на `ubuntu-latest` при любом push. Бэкенду поднят
  `postgres:17-alpine` сервисом: две SQL-спеки (`org.sql.spec.ts`,
  `secondment.sql.spec.ts`) ходят в настоящую базу. Перед `jest` идёт
  `npm run migration:run` — это и снимает известную гонку двух спек за
  `runMigrations()` на пустой базе, и проверяет, что вся цепочка (64 миграции) ложится
  на чистый PostgreSQL. `git diff --exit-code` после линта — потому что бэкенд-линт
  с `--fix` и в CI «чинил бы» молча.
- `deploy` — только `main`, на self-hosted раннере `control-like-prod` на самом
  сервере (`~/actions-runner`, служба systemd, от `mak`). Сервер за NAT, раннер сам
  ходит в GitHub. rsync чекаута в `~/control_like` по `scripts/rsync-excludes.txt`,
  затем `scripts/server-release.sh` — тот же, что зовёт ручной `deploy.sh`, чтобы
  «успех» у двух путей не разошёлся (ждёт `/api/health` 200, иначе лог backend).
- `concurrency` на job `deploy`, не на workflow: в общей группе push ветки вытеснил
  бы ожидающую выкатку `main` (GitHub держит одну ожидающую запись на группу).

**Грабли, найденные по дороге.**
- В чистом клоне (как в CI) без `backend/.env` падали две SQL-спеки — `typeorm.config`
  требует `DB_*`. Локальные прогоны это скрывали: `.env` на маке есть.
- `rsync --dry-run` чистого `main` против сервера показал пустой каталог
  `backend/data/attendance-photos/` — остаток удалённого учёта присутствия, первым
  автодеплоем удаляется, данных в нём нет.
- `actionlint` не знает кастомную метку раннера — объявлена в `.github/actionlint.yaml`.

**Безопасность раннера** принята осознанно: пользователь с Docker ≈ root; репо
приватный, событий `pull_request` нет, выкатывает только `main`.

**ВЫКАЧЕНО 2026-09-30** первым же прогоном (run 36677906820): вместе с конвейером на прод
уехала оргструктура (PR #3, лежала в `main` невыкаченной) — миграции `CreateOrgPositions`,
`CreateOrgNudge` применились, `/api/health` 200, `.env` и том WhatsApp не тронуты (сверка
`stat` до/после). Для `gh` понадобился scope `workflow` (`gh auth refresh -s workflow`) —
без него GitHub не принимает push файлов из `.github/workflows/`.

---

## Отправил КПД — и не понял, сохранилось ли: экран подтверждения и расписка в чат (2026-09-23)

**Симптом (словами владельца).** «При нажатии на отправить КПД там просто выходит
типа баттон серый, непонятно, сохранился КПД или нет».

**Причина.** Успех выглядел как погасшая кнопка. Заголовок вверху экрана менялся
(«КПД за сегодня» → «КПД записан»), но за клавиатурой его не видно, а кнопка
становилась неактивной ровно так же, как когда текст слишком короткий или не
изменился, — три разных состояния выглядели одинаково.

**Решение выбрал владелец** из трёх предложенных: подтверждение на весь экран, и
приложение закрывается само; плюс бот пишет расписку в чат.

**Что сделано.**
- `pages/kpd/ui/kpd-page.tsx`: после успешного ответа — экран с галочкой, «КПД
  сохранён», «сегодня в 18:04» (момент ответа: времени правки у записи в базе
  нет), затем `Telegram.WebApp.close()` через 1,5 с. Клиент закрытие
  проигнорировал (старая версия, открыто в браузере) — через ещё 1,5 с экран
  перестаёт обещать закрытие и предлагает «Дополнить КПД». Обещать то, чего не
  будет, нельзя.
- Неактивная кнопка больше не молчит: строка под полем говорит либо «Осталось ещё
  N символов», либо «Измените текст — сохранять пока нечего».
- Ошибка — карточка с рамкой и иконкой, кнопка становится «Попробовать снова».
- `pages/kpd/api/kpd-api.ts`: таймаут 15 с (`AbortSignal.timeout`). Без него
  оборвавшаяся мобильная связь оставляла «Отправляю…» навсегда. `KpdError` теперь
  несёт `status` и `fromServer`: текст сервера показывается как есть, свои
  причины берутся из i18n — сервер отвечает по-русски, а Mini App двуязычный.
- Иконки — инлайновый SVG: бандл Mini App после правки от 22.09 держим маленьким,
  тащить ради трёх фигур библиотеку незачем.
- Бэкенд: `KpdReceiptService` шлёт расписку в чат после сохранения из Mini App —
  «Записал за сегодня» или «Обновил КПД за сегодня» (ru + ky). Вызывается **без
  `await`**: ждать Telegram значило бы держать «Отправляю…» над уже сохранённым
  КПД. Служба ошибок не бросает — КПД к этому моменту в базе, и падение отправки
  не должно выглядеть как «не сохранилось»; все причины идут в лог.
  «Записал» и «Обновил» различаются одним запросом **до** записи: `INSERT ... ON
  CONFLICT DO UPDATE` разницу стирает. С сайта расписка не уходит.

**Тесты.** 4 новых в `kpd-page.test.tsx` (подтверждение + `close()`; клиент
закрытие проигнорировал; причина неактивной кнопки; обрыв связи и повтор),
`kpd-receipt.service.spec.ts` (6 случаев, включая «отправка упала — не бросает»),
e2e «написал → отправил → подтверждение → закрылось». Гейты: фронт 767 тестов,
бэк 1010, lint и build зелёные с обеих сторон.

**Про фальшивые таймеры в тестах.** `vi.useFakeTimers({ shouldAdvanceTime: true })`
— единственный способ проверить отложенное закрытие: без `shouldAdvanceTime`
`findBy*` из RTL зависает, потому что его собственное ожидание живёт на тех же
таймерах.

---

## КПД в Telegram грузился 7–12 секунд: у Mini App своя точка входа (2026-09-22, ВЫКАЧЕНО)

**Симптом.** «Не работает КПД через Телеграм — долго грузит». Сервер ни при чём:
`/api/kpd/state` отвечает за 0,2 с, туннель и бэкенд здоровы. По логам nginx у
сотрудника на Xiaomi 2209116AG (Android 11) от открытия до первого запроса к API
проходило **7 с (21.09) и 12 с (22.09)**; у остальных — около секунды.

**Причина.** Mini App была маршрутом `/kpd` внутри приложения. Ради одного поля
телефон качал и исполнял весь бандл: **1 МБ JS (300 КБ gzip)** со всеми 19
страницами админки, плюс синхронный SDK с telegram.org на каждой странице сайта.

**Что сделано** (`48c773b`, слито в `main` = `8b65985`):
- `frontend/kpd.html` → `src/kpd-main.tsx` → `app/kpd-app.tsx`: только
  `QueryClientProvider` + `KpdPage`, без роутера и сессии. Бандл Mini App — 382 КБ
  (120 КБ gzip): react-dom, i18n с обоими каталогами, TanStack Query и страница.
  Маршрут `/kpd` из роутера убран; `vite.config.ts` собирает два входа.
- SDK Telegram — только в `kpd.html`. `ensureTelegramSdk` удалён: он был мёртв
  (SDK стоит синхронно в `<head>`), а его комментарий врал, что в `index.html` SDK нет.
- nginx: `/kpd` → `kpd.html`; HTML — `Cache-Control: no-cache`; `/assets/` —
  `immutable` на год; отсутствующий ассет — 404.
- e2e `kpd-mini-app.spec.ts`: форма открывается, из API запрошен только
  `/api/kpd/state`, чужих страниц не загружено. На старом коде тест падал — 19 страниц.

**Замер** (Playwright, CPU 4x, `/api/kpd/state` подменён, прод до и после): до формы
медленный 4G 2,5 → 1,5 с, 3G 4,6 → 2,6 с.

**Найдено по дороге — кэш HTML.** У `index.html` не было `Cache-Control`, и WebView
по эвристике (10% от возраста `Last-Modified`, после 11 дней без выкатки — ~сутки)
отдавал страницу без запроса: 22.09 Mini App открылась, а `GET /kpd` в логе нет.
После выкатки такая страница ссылается на удалённый бандл, а nginx отвечал на
отсутствующий `.js` тем же `index.html` с кодом 200, и Cloudflare кэшировал подмену
на 4 часа — белый экран. Теперь HTML перепроверяется при каждом открытии.

**Переходная мера при этой выкатке.** Бандл прошлой сборки (`index-BdQvvbHj.js`,
`rich-text-editor-DDzVHLCD.js` и т.д.) скопирован в новый контейнер фронтенда
(`docker compose cp`), чтобы закэшированный по эвристике старый HTML ещё открывался.
Эти файлы живут до следующего пересоздания контейнера; в git их нет и не нужно:
новый HTML с `no-cache` таких хвостов больше не оставляет.

**Проверено на проде:** `/kpd` и `/` — `no-cache`, `cf=DYNAMIC`; `/assets/kpd-*.js` —
`immutable` проходит через Cloudflare; старый бандл — 200; несуществующий ассет —
404; `/api/health` 200; вход с неверным ПИНом — 401; кнопка меню — 46 из 46 чатов.

**Не проверено:** живой телефон. Какая доля тех 7–12 с — сеть, а какая — процессор,
по логам не разделить (см. ниже), поэтому стоит посмотреть время от `GET /kpd` до
`/api/kpd/state` у того же Xiaomi на ближайших КПД.

**Грабли для диагностики:** nginx не видит загрузок статики — Cloudflare отдаёт её
со своего края (POP в Бишкеке, `cf-ray …-FRU`). В логе ассеты появляются только
при промахе кэша или перепроверке (304), поэтому «JS не запрашивался» не значит
«JS не качался».

---

## Регистрация заканчивается в одну сессию: пароль в форме, бот открывается сам (2026-09-10, ВЫКАЧЕНО 11.09)

**Что было.** Регистрация растягивалась на две сессии и лишние экраны. Форма →
экран с кнопкой «Открыть Telegram» → бот → одобрение → бот присылал **временный
пароль `123456`** → первый вход → мастер, который нельзя закрыть, требовал
задать постоянный пароль и заново привязать Telegram.

**Что сделано.**

1. **Пароль спрашивается в самой заявке** — последним полем перед кнопкой,
   `PasswordInput`, от 6 символов. Сверка показала, что это ЕДИНСТВЕННОЕ, чего
   мастеру не хватало: ПИН, ФИО, должность и Telegram заявка уже собирает, дата
   рождения выводится из ПИНа. Значит для пришедших заявкой мастер теперь не
   открывается вовсе (`mustChangePassword: false`), а для заведённых вручную —
   работает как раньше.

2. **Бот открывается самой отправкой.** Вкладка создаётся синхронно в
   обработчике клика (`window.open('', '_blank')`) и получает адрес из ответа
   сервера. Открывать её после ответа нельзя: она уже не связана с жестом
   человека, и блокировщик всплывающих окон её съедает. Кнопка «Открыть
   Telegram» осталась ровно на два случая — вкладку не дали открыть или её
   успели закрыть, пока шёл запрос; иначе человек застрял бы перед вечным
   ожиданием.

**Хранение пароля.** Колонка `account_submission.passwordHash`, `select: false`,
миграция `AddSubmissionPasswordHash1787200000000`. Считается bcrypt сразу при
подаче — заявка лежит до модерации, и открытый пароль пережил бы в ней и отказ,
и выгрузку. При одобрении переносится на логин готовым хэшем
(`UsersService.applyChosenPassword`), при отказе затирается. В черновик формы
(localStorage) пароль не пишется.

Ключ логина при переносе берётся у **созданного аккаунта**
(`loginUsernameOf(account)`), а не у заявки: `accounts.create` мог перевести
человека на Telegram-хэндл, и заявочный Instagram-логин указывал бы в пустоту.

**Сообщение об одобрении** больше не содержит `123456` — только ссылку и ПИН.
Заявкам, поданным до выката (`passwordHash IS NULL`), временный пароль
по-прежнему уходит: иначе им нечем войти.

**Проверено локально:** форма отправлена в браузере — вкладка
`t.me/notify_test11_bot?start=…` открылась сама, на странице сразу ожидание без
кнопки. В базе `$2b$10$…` длиной 60, открытого пароля в строке нет (`LIKE
'%…%'` → 0), `bcrypt.compare` с верным паролем → true, с чужим → false. Статус
по токену и список заявок хэш не отдают.

**Проверено на проде после выката:** миграция прошла в entrypoint до старта
(`set -e` — упади она, бэкенд бы не поднялся), колонка на месте; заявка без
пароля → 400, с паролем → token+deep-link, в базе `$2b$10$…` длиной 60, поиск
открытого пароля по строке → 0. Тестовая заявка удалена.

**Миграции локально прогоняются вручную** (`npm run migration:run`): автозапуска
при старте в dev нет, на проде это делает `docker-entrypoint.sh`.

---

## Кнопка меню бота вела на удалённый /checkin у 43 из 45 сотрудников (2026-09-10, ВЫКАЧЕНО)

**Симптом.** В боевом боте кнопка меню открывала чёрный экран. Не «сломался
Mini App» — кнопка вела на `https://ssi-dev.com/checkin`, роут которого удалён
вместе с учётом присутствия (`fa83012`). Во фронте нет `path="*"`, а `index.html`
жёстко `class="dark"` — неизвестный путь рисует пустой `<Routes>` на тёмном фоне,
то есть ровно чёрный экран, а не 404.

**Причина.** Кнопка меню хранится на стороне Telegram, а не в коде, и кнопка
конкретного чата перекрывает дефолтную. `setKpdMenuButton` при пустом
`KPD_MINIAPP_URL` просто делал `return` — старая кнопка оставалась висеть.
Дефолтную код при старте обновил (`getChatMenuButton` без `chat_id` уже отдавал
правильный `/kpd`), но персональные кнопки перезаписывались только в `/start` и
`/day`. Замер на проде: **43 чата из 45** держали `/checkin`, один `/kpd`, один
дефолтную.

Заодно опровергнут комментарий, живший в этом методе с `f031738`: он утверждал,
что кнопка без `chat_id` «отвечает ok, но `getChatMenuButton` продолжает отдавать
commands». На живом Bot API дефолтная кнопка и ставится, и читается обратно —
беда не в том, что её не видно, а в том, что её перекрывает кнопка чата.

**Что сделано.**
- `KpdService.linkedTelegramChats()` — все активные привязки, а не «кому сегодня
  напомнить»: кнопка нужна и тем, кто КПД уже написал.
- `KpdFollowupService.chatsForMenuButton()` — чаты сразу с подписью на языке
  карточки; мусорные `telegramChatId` (пустые, нечисловые, `0`) отсеиваются, иначе
  каждый старт упирался бы в ошибку Bot API вместо кнопки.
- `TelegramBotService.syncKpdMenuButtons()` — раскатка по всем чатам при старте
  процесса, с паузой 50 мс (общий лимит бота). Деплой теперь выкатывает и код, и
  кнопку; ждать, пока каждый напишет `/start`, не нужно.
- Пустой `KPD_MINIAPP_URL` больше не оставляет прошлый адрес: ставится
  `{ type: 'commands' }`.
- Отказы считаются и попадают в одну сводную строку (`обновлена в N из M, не
  удалось в K`), причины — в debug. Иначе «2 из 45» и «45 из 45» выглядели бы в
  логе одинаково успешно, а 43 warn'а на старте прятали бы остальной лог.

**Проверено локально:** старт с пустым `KPD_MINIAPP_URL` → лог «обновлена в 1
чатах из 1», `getChatMenuButton` для этого чата отдаёт `commands` (было —
кнопка на мёртвый туннель `cloudy-lopez-zoloft-firewall.trycloudflare.com/checkin`).

**Выкачено.** После деплоя лог отчитался «обновлена в 45 чатах из 45», и
независимый обход через `getChatMenuButton` показал 45/45 на
`https://ssi-dev.com/kpd`.

---

## Номер телефона открывает чат в WhatsApp + тестовый сотрудник на проде (2026-09-05, НЕ ВЫКАЧЕНО)

**Ссылка.** `WhatsappLink` (`shared/ui`) показывает номер по-прежнему человеческим
(«+996 509 311 322»), а ведёт на `wa.me/996509311322` — `wa.me` принимает только
цифры, плюс и пробелы ломают ссылку. Стоит в карточке сотрудника
(`account-details-dialog`) и в «Обо мне»; в таблице пользователей колонки телефона
нет вовсе, он там только в поиске.

Без номера рисуется тире, а не ссылка: у части перенесённых из кадрового списка
записей телефона нет, и «открыть чат» без номера открыл бы пустой WhatsApp.
`stopPropagation` на клике — строка таблицы открывает карточку, и номер не должен
делать это заодно.

**Тестовый сотрудник (на проде, `account` id=61, `user` id=45).** Заведён по
просьбе владельца, чтобы посмотреть систему глазами обычного сотрудника:
логин `test_sotrudnik`, ПИН `20101199500777`, пароль `Test2026!`,
`mustChangePassword = false` (иначе первый вход упёрся бы в мастер).

Проверено с прода: роль «Сотрудник», 7 прав, не суперюзер; `/accounts`, `/roles`
и лента КПД отвечают 403, `/accounts/me` — 200.

Удаляется двумя строками:
`DELETE FROM "user" WHERE username='test_sotrudnik'; DELETE FROM account WHERE username='test_sotrudnik';`
До удаления он числится в справочнике и попадает в «Не отмечались вовсе» (41-м).

---

## Утечка справочника и видимость Instagram (2026-09-05, ЧАСТЬ ВЫКАЧЕНА)

**Утечка (закрыта правкой данных, без деплоя).** Право `accounts.view` оказалось у
роли `user` — 33 человека. Воспроизведено на проде: сотрудник получал
`GET /accounts` → 200, 46 записей **с ПИНами, телефонами и Telegram**. ПИН это
логин для входа, а у шести человек пароль общий `123456` — то есть любой мог
войти под коллегой. Право снято прямым SQL.

**Кэш прав живёт в памяти процесса.** Снятия в базе мало: `RolesService` держит
права до перезапуска. Пришлось `docker compose restart backend` — после него
`GET /accounts` сотрудником отдаёт 403, а справочник по-прежнему 200. Правки
ролей через интерфейс кэш сбрасывают сами; SQL — нет.

**Право вернулось само — и это доказало, что снятия мало.** Через час строка
`accounts.view` у роли `user` появилась снова (id 57, то есть добавлена последней;
скорее всего страница ролей сохранила полный набор прав из вкладки, открытой ДО
снятия — `PUT /roles/:id/permissions` шлёт набор целиком и затирает чужие
правки). Поэтому ПИН теперь **не кладётся в ответ сервером**: `findAllWithRoles`
принимает признак «есть accounts.manage», и без него отдаёт `pin: null`. Одна
ошибочная галочка больше не раздаёт ПИНы организации.

**Служебные поля разведены вторым правом.** ПИН, статус, подписка, «Добавлен» и
«Обновлён» показываются по `accounts.manage`, а не `accounts.view`: право
просмотра есть и у заместителя директора (2 человека), право управления — только
у администратора. Контакты и должность остались на `accounts.view` — по ним
коллегу и ищут.

**Флаг `account.showsInstagram`** (миграция `AddAccountShowsInstagram1786700000000`,
по умолчанию `true`). Выключенный логин **не приходит вовсе**: `directory()`
отдаёт `username: null`, интерфейс пишет «Сотрудник скрыл свой логин». Прятать
только в разметке было бы обманом — данные всё равно лежали бы в браузере.
Администратор видит логин всегда с пометкой «скрыт от коллег»: это ключ входа
для тех, у кого нет Telegram, и спрятать его от того, кто раздаёт доступы,
значило бы спрятать причину, по которой человек не может войти.

**`DirectoryEntry.username` стал `string | null`** — и это вскрыло два места, где
логин служил запасным именем: инициалы в `AccountAvatar` и чип в календаре дней
рождения. Оба теперь падают на ФИО.

---

## Администратор не мог сдать КПД с сайта (2026-09-05, НЕ ВЫКАЧЕНО)

**Симптом.** Нажимаешь «Завершить день» на Главной — попадаешь в раздел КПД, а
редактора там нет. Отчёт удавалось сдать только через бота, после чего он
появлялся в ленте.

**Причина.** `activity-page.tsx` разводил две ветки: без права `attendance.view`
показывался `MyKpdTab`, с правом — только «По дням» и «Сводка за месяц». Своей
вкладки у того, кто видит чужие отчёты, не было ВООБЩЕ, а кнопка вела на голый
`/activity`. Сотрудник без права видел редактор сразу — поэтому баг замечал
только тот, у кого доступа больше.

**Кого задело:** 4 человека — 2 администратора и 2 заместителя директора.

**Что сделано.** Третья вкладка «Мой КПД» для тех, кто видит всех, и вкладка
переехала в адрес (`?tab=mine`): карточка рабочего дня ведёт прямо на неё, иначе
человек снова попадал бы в общую ленту. Значение по умолчанию прежнее — `days`,
ежедневный вопрос задают чаще месячного.

**Два теста охраняют обе половины:** вкладка существует у обладателя
`attendance.view`, и раздел открывается на той вкладке, что названа в адресе.
Плюс обновлены два теста ссылок в карточке рабочего дня.

---

## ПИН группируется по смыслу, а не по четыре (2026-09-05, НЕ ВЫКАЧЕНО)

Было «1010 1199 1000 01», стало «1 01 01 1991 00123»: ведущая цифра, день,
месяц, год, порядковый номер.

**Почему это не косметика.** Прежняя разбивка резала дату посередине — год
оказывался расколот между двумя группами, и сверить ПИН с паспортом глазами было
нельзя. Структура у ПИНа жёсткая (`parsePin`), и разметка поля обязана её
повторять.

Формат применён и к вводу (`formatPinInput` — мастер первого входа, форма профиля,
форма договора), и к показу (`formatPinForDisplay` — карточка сотрудника, «Обо
мне»). Показ — отдельная функция: туда приходит значение из базы, и молча
обрезать его нельзя — если там не четырнадцать цифр, это надо увидеть, а не
спрятать за форматированием.

**Каретка пережила смену группировки бесплатно.** `caretAfterDigits` держится за
число цифр перед курсором, а не за смещение в символах, — ровно поэтому пробелы
можно двигать как угодно.

**Правки тестов.** Три ожидания в мастере и одно в карточке сотрудника были
записаны строками старого формата. В тесте про каретку сместилась и точка
вставки: тест печатает по позициям символов, а группы теперь другие — суть
проверки (курсор не улетает в конец) сохранена, ожидание приведено к факту.

---

## Длинный КПД читается в диалоге, а не прокруткой в карточке (2026-09-05, НЕ ВЫКАЧЕНО)

**Цифры, из-за которых переделано.** На проде 109 КПД: 52 длиннее 400 символов,
средняя длина 506, максимум 2444. То есть прокрутка внутри карточки была бы не
исключением, а нормой — а это второй скролл поверх горизонтальной дорожки, и
жест уходит то в текст, то в ленту.

**Как сделано.** Карточка стала превью: что не поместилось, гасится градиентом,
под ним подпись «Читать полностью», вся карточка — кнопка, открывающая диалог с
крупным кадром и полным отчётом во всю ширину.

**Обрезку определяет измерение, а не длина строки.** 33 отчёта из 109 в формате
`doc` — это блоки, и посчитать по символам, поместятся ли они, нельзя.
`ResizeObserver` сравнивает `scrollHeight` с `clientHeight`: ширина карточки
меняется вместе с окном, а с ней и число строк, поэтому наблюдатель, а не разовая
проверка. Заодно это обходит запрет линтера на синхронный `setState` в эффекте.

**Фон карточки стал непрозрачным** (`bg-card` вместо `bg-muted/40`): градиент
обязан совпадать с фоном, а поверх полупрозрачного любая заливка читается светлой
полосой вместо растворения текста.

**Карточка без отчёта не кликабельна** — открывать нечего, и кнопка обещала бы
текст, которого нет.

---

## Лента КПД стала дорожкой карточек с кадром прихода (2026-09-05, ВЫКАЧЕНО)

Вертикальный список «как чат» заменён горизонтальной дорожкой: обложка — кадр
прихода, под ней имя, время и текст отчёта.

**Обложка — селфи прихода, а не аватар.** Решено по данным прода: кадр есть у
102 смен из 123, аватар заполнен у 1 аккаунта из 46. `ShiftPhoto` уже умел
ленивую загрузку через IntersectionObserver — кадр тянется, только когда карточка
попала в область видимости, иначе сорок карточек дали бы сорок одновременных
запросов, а общий ThrottlerGuard считает их по IP.

**Высота карточек фиксирована** (`h-80`), текст прокручивается внутри. Сначала
сделал по高 контенту (`items-start`) — низ дорожки выглядел рваным, потому что
отчёты разной длины. Растягивать карточку под отчёт нельзя: они бывают в экран
длиной.

**`DayWithoutReport` получил `shiftId`** — у отметившегося есть смена, значит есть
и кадр; без этого поля обложки у них не было бы.

**Прежнее правило сохранено.** Тест `should_show_nothing_but_the_time_when_there_is_no_report_yet`
запрещает объяснять словами, что отчёта нет. Первая версия добавляла «КПД пока не
написан» и ломала его — вернул: подпись осталась только у освобождённых по
должности, там другой смысл («и не должен»).

**Проверено в браузере** на пяти засеянных сменах: карточки, прокрутка стрелкой,
заглушка «Кадра прихода нет», длинный отчёт прокручивается внутри карточки.
Тестовые смены удалены.

---

## Кадрирование аватара и правка профиля в диалоге (2026-09-05, НЕ ВЫКАЧЕНО)

**Кроп написан на canvas, без библиотеки.** Проверить актуальность внешнего
кроппера поиском не вышло, а задача узкая: один квадратный кроп, без поворота и
свободных пропорций. `AvatarCropDialog` держит масштаб и сдвиг, рисует круглую
маску, на выходе даёт JPEG 512×512 — вдвое крупнее экранной рамки, потому что на
ретине аватар занимает вдвое больше физических пикселей.

Минимальный масштаб — `cover`, сдвиг ограничен `clampOffset`: пустых углов в
кадре не бывает **по построению**, а не по внимательности человека.

Порядок шагов: файл → `prepareImageForUpload` → кадрирование → отправка.
Подготовка идёт ДО кадрирования не случайно: HEIC браузер не нарисует вовсе, а
полноразмерный снимок с телефона тормозил бы перетаскивание.

**Правка профиля переехала в диалог.** Раньше ячейки карточки превращались в поля
на месте, а кнопки управления фото висели в шапке всегда — даже у того, кто
просто смотрит свою страницу. Теперь карточка только показывает, а всё, что
меняется, собрано в `EditMyProfileDialog`: фото первым, дальше поля. `ProfileCard`
похудел с 297 строк до read-only разметки.

Фото сохраняется сразу, отдельно от формы: у него свой запрос, и держать снимок
до нажатия «Сохранить» значило бы потерять его при отмене.

**Грабли react-hooks.** Линтер `Calling setState synchronously within an effect`
поймал две попытки подряд — в диалоге переименования роли и здесь. Оба раза
лечится одинаково: наполнять состояние в момент открытия, а не эффектом на
каждое изменение входных данных.

**Проверено в браузере** (Chrome, локальный стенд): выбор файла → круглая рамка →
перетаскивание → зум → сохранение; кадр появился в форме, в шапке и в меню
профиля; удаление вернуло инициалы.

---

## Своё фото ставит сам сотрудник + аватар в ленте перестал «висеть» (2026-09-05, НЕ ВЫКАЧЕНО)

**Аватар для сотрудника.** Раньше фото ставил только администратор из карточки
(`POST /accounts/:id/avatar` под `accounts.manage`) — за собственным лицом человек
шёл к нему. Добавлены `POST/DELETE /accounts/me/avatar`: аккаунт резолвится из
сессии, идентификатор не передаётся, поэтому право не нужно и чужую карточку не
тронуть. Маршруты объявлены ВЫШЕ `:id/avatar` — иначе `ParseIntPipe` споткнулся бы
о литерал «me» и ответил 400, те же грабли, что и с `GET/PATCH me`.

Компонент `features/edit-my-avatar` на странице «Обо мне» переиспользует
`prepareImageForUpload`: HEIC с айфона конвертируется в JPEG, любое изображение
ужимается. Превью показывается сразу, при ошибке снимается и объясняется причина.
Логину без карточки (служебный `admin`) кнопок не показывается вовсе.

**Отменено прежнее решение.** Запись от 2026-07-20 гласила «фото — admin-only», и
тест `exposes no photo upload/remove controls` его охранял. Это было продуктовое
решение, а не техническое ограничение; владелец его отменил, тест переписан под
новую спецификацию.

**Аватар в ленте КПД «висел в воздухе».** Квадрат `size-12 rounded-none` был
приклеен к левому краю карточки, а высота карточки зависит от длины отчёта — под
квадратом оставалась полоса фона, и он читался как обрезанный блок. Растянуть его
на всю высоту нельзя: отчёты бывают в экран длиной. Аватар стал круглым `size-9`
и встал в строку с именем, как везде в приложении; отчёт получил всю ширину.

**Фото в ленте по-прежнему не показывается** — только инициалы. Это осознанно:
`GET /accounts/:id/avatar` тянется поштучно, и лента на сорок человек упёрлась бы
в общий ThrottlerGuard по IP.

---

## Переименование роли в интерфейсе (2026-09-05, НЕ ВЫКАЧЕНО)

Ручка `PATCH /roles/:id` существовала с самого начала, и мутация `useRenameRole`
во фронте была написана — но ни к одной кнопке не подключена. Переименовать роль
можно было только через SQL. Теперь карандаш в строке роли открывает
`RenameRoleDialog`.

**Код роли показан отключённым полем, а не спрятан.** Иначе непонятно, почему
переименованная роль по-прежнему зовётся `direktor` во всех остальных местах.
Менять его нельзя: на него ссылается `user.role` у каждого логина, это миграция
данных, а не правка подписи.

**Кнопка есть у любой роли, включая системную** — в отличие от удаления. Название
это подпись в интерфейсе; запрет на удаление системной роли держит вход в систему,
а к её имени отношения не имеет.

**Поле наполняется при открытии диалога, а не эффектом.** Первая версия
синхронизировала `name` с `role.name` через `useEffect` — линтер справедливо
поймал каскадный рендер, да и набранное стёрлось бы, обновись список под руками.

---

## Напоминание «отметься» больше не приходит в выходные (2026-09-05, ВЫКАЧЕНО)

**Жалоба.** Сотрудникам в субботу и воскресенье приходило «отметьтесь на работе».

**Причина.** `sendDueReminders` сверял только время суток с графиком подразделения;
календарь в расчёт не входил вовсе, и суббота ничем не отличалась от вторника.
При этом выходные система уже различала — но только в отчётах (`isWeekend` для
ленты месяца). Знание было, до напоминаний не доходило.

**Что сделано.** `isWeekendDay` вынесен из `ActivityService` в `attendance/work-date.ts`
и применён к напоминанию о приходе: в сб/вс блок пропускается целиком, включая
запрос к базе за получателями.

**Что НЕ тронуто и почему.** Напоминание «заверши день» в выходные остаётся: оно
уходит только тем, у кого смена ОТКРЫТА, то есть кто работал — по делу в любой
день. Утренний вопрос про КПД тоже: он спрашивает лишь тех, у кого есть незакрытая
автозакрытием смена, и окно у него 24 часа (`FOLLOWUP_WINDOW_HOURS`) — заглуши его
в субботу, и вопрос за пятничную смену не пришёл бы уже никогда, к понедельнику
она выпадает из окна.

**Отметка в выходной работает как прежде** — в `openShift` проверок на день недели
нет и не появилось. Тишина напоминаний и запрет отметки — разные вещи; на это есть
отдельный тест, чтобы никто не «дочинил» одно вместе с другим.

**Праздники и перенесённые субботы не покрыты.** Правило чисто календарное:
31 августа для него рабочий день. Календарь исключений — отдельная задача.

**Данные на момент правки:** график заведён один («Центральный аппарат», 09:00–18:30,
45 человек), напоминание получали 37. За всю историю по субботам 2 смены, по
воскресеньям 0.

---

## Роль решает, сдают ли её люди КПД (2026-09-05, НЕ ВЫКАЧЕНО)

Миграция `AddRoleWritesKpd1786600000000`, колонка `role.writesKpd`, по умолчанию `true`.

**Зачем.** Отчёт ждали от каждого, кто отметил день, — других вариантов система не
знала. Но у водителя или охранника день выглядит так же (приход, уход), а
рассказывать нечего: их молчание попадало в «Без отчёта» наравне с забывшими, и
утренний вопрос уходил им каждое утро.

**Где признак работает.** Два места, и оба важны:
- `AttendanceService.accountsAwaitingReport` — освобождённые не получают утренний
  вопрос. Условие добавляется в запрос ТОЛЬКО когда такие роли есть, иначе план
  запроса не меняется вовсе.
- `ActivityService.dayReport` — у карточки появляется `writesKpd`, и лента пишет
  «КПД по должности не требуется» вместо пустоты. Из ленты человек не исчезает:
  он приходил, и время прихода — факт, который руководителю нужен.

**Роль лежит на логине, а сотрудник — в `account`.** Связь идёт через ключ логина
(`loginUsernameOf`, вынесен в `common/`), а не через прямой внешний ключ: его нет.
В SQL это `lower(u.username) = lower(COALESCE(a.telegramUsername, a.username))`.

**Дефолт `true` — не мелочь.** Выкат не должен менять поведение ни одной роли; кто
не сдаёт КПД, решает администратор, снимая переключатель осознанно. То же в форме
создания роли и в тесте `should_expect_kpd_by_default`.

**`PATCH /roles/:id` без поля `writesKpd` его не трогает.** Форма переименования шлёт
одно название, и читать её молчание как «снять галочку» значило бы менять то, чего
никто не просил.

**Грабли тестов.** Radix `Switch` меряет элемент через `ResizeObserver`, которого в
jsdom нет — падали три чужих теста страницы ролей. Полифилл добавлен в
`vitest.setup.ts` рядом с `matchMedia` и `scrollIntoView`.

---

## Смена пароля командой боту (2026-09-05, НЕ ВЫКАЧЕНО)

`/newpassword <пароль>` в личке с ботом меняет пароль. Кириллическое написание
`/новый-пароль` работает как алиас — Telegram считает командой только латиницу,
поэтому оно приходит обычным текстом и ловится `bot.hears` по регулярке.

**Почему без старого пароля.** Команда существует ровно для тех, кто пароль забыл.
Личность подтверждает канал: `telegramChatId` проставляется только при привязке
через бота, значит написать может лишь владелец этого Telegram-аккаунта. Это тот
самый side-channel из рекомендаций — он отделён от пути входа (веб, ПИН + пароль).

**Главный риск и что с ним сделано.** Пароль, написанный в чат, остаётся в истории
Telegram навсегда — на всех устройствах и в облаке. Поэтому бот **удаляет
присланное сообщение** сразу (`ctx.deleteMessage()`; Bot API разрешает удалять
входящие сообщения в личных чатах). Удаление идёт ДО обращения к базе: bcrypt
намеренно медленный, и всё это время пароль висел бы в переписке. Если удалить не
вышло — пароль всё равно меняется, но ответ другой, с просьбой удалить вручную.
Молчать об этом нельзя: человек остался бы уверен, что следов нет.

**В группах команда отклоняется.** Там пароль уже прочитали все, а чужое сообщение
бот удалить не может — прав администратора у него нет. Ответ прямо говорит, что
пароль скомпрометирован. Без этой ветки один промах чатом раздал бы пароль отделу.

**Лимит попыток** (`PasswordAttemptLimiter`, 5 за 10 минут на чат) — не против
угона, а против того, чтобы поток сообщений запускал bcrypt без остановки.

**`loginUsernameOf` вынесен в `common/login-username.ts`.** По формуле логина
(`telegramUsername ?? username`) теперь ходят два независимых места: `AccountsService`
и `UsersService`. Разъехавшись, они дали бы «пользователь не найден» у существующего
человека. Инжектить `AccountsService` в `UsersService` нельзя — вышел бы цикл.

**Чего это НЕ закрывает.** Сессии по-прежнему не гасятся сменой пароля:
`JwtStrategy.validate` смотрит только `disabledAt`, так что ранее выданные токены
живут до истечения `JWT_EXPIRES_IN`. Для «забыл пароль» неважно, для «пароль увели» —
дыра. Закрывается полем `passwordChangedAt` и сравнением с `iat` токена.

---

## Владелец системы: администраторы больше не равны (2026-09-05, ВЫКАЧЕНО)

Миграция `AddUserIsOwner1786500000000`, колонка `user.isOwner`.

**Зачем.** Роль `admin` — `isSuperuser`, и её носители были равны: любой мог снять
роль с любого другого. Единственной защитой был запрет менять роль САМОМУ СЕБЕ,
а он от чужой руки не спасает — второй администратор мог разжаловать владельца.

**Как.** Флаг на логине (`user`), а не на роли: роль — данные, её выдают из
интерфейса, и «неприкосновенная роль» досталась бы второму человеку первым же
назначением. Логин переезжает вместе с человеком (`renameLogin` при смене
Telegram-хэндла сохраняет строку), поэтому флаг переживает смену хэндла.
Единственность держит частичный уникальный индекс `UQ_user_single_owner`, а не
код: два владельца снова означали бы равных.

**Запрет стоит в сервисах, а не в контроллерах.** К одной операции ведут два
маршрута — `/users/:id/role` и `/accounts/:id/role` (страница «Пользователи»
ходит во второй), плюс удаление аккаунта, которое гасит логин и отнимает доступ
тем же способом. Защита у одного входа оставила бы открытыми другие.

**Грабли миграции.** `UPDATE … RETURNING` в TypeORM отдаёт `[rows, affected]`, а
не массив строк: проверка `length !== 1` ложно срабатывала на корректных данных.
Итоговая версия не зависит от формы ответа — пишет через `INSERT … ON CONFLICT`
и отдельным запросом убеждается, что владелец в базе ровно один и тот самый.

**Логина может не быть.** Аккаунт заведён, а человек ни разу не входил — так
выглядит любая копия базы, снятая до его первого входа (ровно так и оказалось
локально). Миграция заводит логин сама, как это сделал бы первый вход: общий
пароль `123456` с требованием сменить, роль — первая с `isSuperuser`. Пустая
база (тесты, новая установка) пропускается; база с людьми, но без владельца —
падает, потому что защита, которую нечем пометить, не существует.

**Чего это НЕ даёт.** Пароли по-прежнему нельзя посмотреть — в базе bcrypt-хэши.
Сброса чужого пароля в системе нет вовсе (есть только `POST /users/me/password`);
если сотрудник забыл пароль, админ помочь не может — это остаётся дырой в UX.

---

## Чужой `telegramUsername` пустил сотрудника в админскую сессию (2026-09-04, ИСПРАВЛЕНО НА ПРОДЕ)

Правка **данных прода**, не кода. У аккаунта 39 (Каныбеков Максатбек, `+996700533298`)
стояли Telegram-данные владельца: `telegramUsername = 'zhaanysh'` и тот же
`telegramChatId = 8633232505`, что у аккаунта 7 (Каныбек уулу Жаныбек).

**Чем это было опасно.** Логин выводится как `COALESCE(telegramUsername, username)`,
и оба аккаунта давали один логин `zhaanysh` → строку `user` id=2 с ролью `admin`.
`resolveLogin` ищет ПИН в аккаунте и возвращает этот логин, структуру ПИНа не
разбирая (`auth.service.ts:115`), поэтому вход Максатбека по **своему** ПИНу —
включая временный — открывал администраторскую сессию владельца. Собственная
строка `user` id=42 (`maksatbek_kanybekov`, роль `user`) существовала, но чужой
`telegramUsername` её перебивал.

**Как исправлено.** Аккаунту 39: `pin = '20412199201061'` (настоящий: 14 цифр,
ведущая 2, дата рождения 04.12.1992), `telegramUsername` и `telegramChatId` → NULL.
Логин стал `maksatbek_kanybekov` → роль `user`. Прежние значения для отката:
`pin = '00996700533298'`, `telegramUsername = 'zhaanysh'`, `telegramChatId = 8633232505`.

**Что из этого следует для кода.** `AssignTemporaryPins` падает при коллизии
логинов, но это разовая защита на момент миграции — коллизия появилась ПОСЛЕ неё.
Значит путь, которым проставляется `telegramUsername`, коллизию не проверяет, и
она может возникнуть снова. `findByLoginUsername` при двух совпадениях
возвращает `null` (fail-closed), а вот `findLoginUsernameByPin` этой защиты не
имеет — именно поэтому вход проходил. Уникального индекса на
`lower(COALESCE("telegramUsername","username"))` в базе нет. На 2026-09-04
коллизий в базе 0.

**Заодно посчитано:** 46 активных сотрудников, 29 прошли мастер полностью,
17 сидят на временном ПИНе (`00` + телефон) — из них 6 входили и остались на
пароле `123456`, 11 не входили ни разу.

---

## Раздел «Активность» стал «КПД»: лента отчётов по дням (2026-08-27, ВЫКАЧЕНО)

Ветка `feature/kpd-day-feed`, коммиты `3454161`, `3816ff4`, `76ad812`, `9b2bb34`.
Три прохода ревью кода, последний чистый.

Раздел получил вторую вкладку: слева дни месяца, справа лента КПД за выбранный день, в
конце два **раздельных** списка — «Без отчёта» (отметился, не написал) и «Не отмечались
вовсе» (смены нет). Разговоры разные, поэтому и списки. Месячная таблица переехала во
вторую вкладку целиком, ничего не потеряно.

**Маршрут `/day` не новый — он был мёртвым.** Существовал с фильтром «только с флагами»
и не вызывался ниоткуда. Занят под ленту. Новый маршрут ровно один — список дней.

**ГЛАВНЫЙ УРОК ДНЯ: юнит-тест на query builder не проверяет SQL.** Мок возвращает то,
что ему положили, — и оба серьёзных бага задачи он пропустил, а нашлись они прогоном по
живой базе и прогоном под чужим часовым поясом.

1. **Драйвер отдаёт колонку `date` как JS-Date на МЕСТНОЙ полуночи.** Сопоставление дней
   разваливалось молча: все счётчики нули при трёх существующих сменах. `String()` даёт
   «Thu Aug 27 2026…», а `toISOString()` на маке (+06) — вообще предыдущий день. Лечится
   приведением к тексту в самом SQL (`TO_CHAR`), тогда часовые пояса не участвуют.
2. **`currentDay()`/`currentMonth()` считали «сегодня» часами сервера.** Контейнер в UTC —
   первые шесть часов бишкекских суток раздел открывался на вчерашнем дне. Баг был
   старый, но лежал ровно на пути фичи. Переведены на `workDateOf`.

**Тесты бэкенда теперь всегда `TZ=UTC`** (`npm test`). Причина: первый вариант теста на
пояс проходил и над сломанным кодом, потому что мак сам в бишкекском поясе — то есть
локальный прогон регрессию бы пропустил. Под UTC он падает, и все 942 теста зелёные.

**Правило, подтверждённое трижды за день:** прогонять новый тест против заведомо сломанной
версии. Так поймано, что `not.toBeNull()` над `srcObject` — пустая проверка (в jsdom
неназначенный читается как `undefined`), и что половинчатая правка колонок не покрыта.

**Ревью поймало то, чего тесты не видели:** два новых представления одного числа считали
его по-разному (отметка отключённого сотрудника попадала в делимое, а сам он в штат — нет:
слева «нет 34», в ленте 35 имён), и надпись «Выберите день слева» появлялась ровно там,
где выбирать нечего, — потому что день выводится из списка и состояния «дни есть, но не
выбран» не существует.

**Выкатка 2026-08-27, `main` = `6f5fa29`.** Миграций в задаче нет — деплой только
пересобрал код. Проверено на живых данных прода: за 27-е 22 отметки, 15 КПД, 23 не
отметились (22 + 23 = 45, ровно все действующие); за 26-е список дней говорит `absent: 33`,
лента перечисляет 33 имени — сошлось. При этом 6 + 33 = 39, а не 45: шесть аккаунтов
завели позже 26-го, и отбор с `createdAt` справедливо не считает их прогулявшими.

**Как проверять прод-эндпоинты, не вынося секрет наружу:** токен подписывается ВНУТРИ
контейнера (`docker compose exec -T backend node -e ...`, `process.env.JWT_SECRET`), оттуда
же идёт запрос на `localhost:3000`. И `payload.sub` — это id из таблицы **`user`**, а НЕ
id аккаунта: с account.id стратегия отдаёт 401, и легко решить, что сломан эндпоинт.

**Осознанно не закрыто:** отчёт сотрудника, отключённого после того дня, из ленты пропадает
вместе с ним; списки не сдавших и `IN (:...ids)` не ограничены по длине — на сорока
сотрудниках это ничто, порог наступит без предупреждения.

---

## Съёмка при отметке вернулась: веб + Telegram, выбор камеры (2026-08-27, ВЫКАЧЕНО)

Решение убрать селфи отменено. Ветка `feature/restore-photo-capture`, коммиты `c97d313` + `4f27751`.

**Вернуть буквально было нельзя — «как было» содержало два дефекта.**

1. **Кадры не переживали пересборку.** `/data/attendance-photos` лежал внутри контейнера, тома не
   было. Это выяснилось накануне при выкатке: единственный снятый кадр исчез вместе со старым
   контейнером. Добавлен том `attendance_photos`.
2. **Колонка была `NOT NULL`.** За сутки без съёмки появилось 16 смен без кадра, и `NOT NULL` на
   них не встанет. Колонка вернулась `nullable`; обязательность кадра для новых отметок держит
   проверка на входе — это правило приёма, а не свойство хранимых данных.

**Главный урок задачи — камеру включает тот, кому она нужна, и выключает, когда закончил.**
Хук `useCamera` при переезде в `shared/lib` стал поднимать поток на монтировании, а `stop` из
деструктуризации выпал. Последствия нашлись только ревью, тестами не ловились:

- Mini App просил разрешение на камеру у человека, который пришёл **оставить КПД**, и держал
  индикатор съёмки горящим всё время, пока тот печатал отчёт. До сноса съёмки было наоборот —
  камера поднималась только когда сервер отвечал «день не отмечен», и гасилась в двух местах.
- Кнопка «Попробовать снова» на сайте **доламывала** камеру: экран отказа не рисует `<video>`,
  поэтому в момент удачной повторной попытки поток привязывать было не к чему — `srcObject`
  оставался пустым навсегда, а состояние уже говорило «готово». Выход был один: закрыть и открыть
  диалог. В Mini App той же ошибки не было — там подсказка нарисована **поверх** экрана съёмки, а
  не вместо него. Два входа в одну функцию вели себя по-разному, и рабочим оказался не тот,
  который писали позже.

Теперь хук не включает поток сам; `autoStart` оставлен только диалогу — тот существует ради съёмки
и гаснет размонтированием.

**`ATTENDANCE_PHOTO_DIR` — грабли онбординга.** Переменную вернули в код, но не в
`backend/.env.example`. ONBOARDING велит `cp .env.example .env` и «заполни минимум `DB_*`,
`JWT_SECRET`, остальное не трогай» — и новый разработчик получал `/data` в корне ФС, который без
sudo не создаётся: каталог не появляется, любая отметка отвечает 503, причина нигде не написана.
В `.env.example` теперь **активным стоит рабочий локальный путь** `./data/attendance-photos`;
прод её не требует вовсе — дефолт в коде равен точке монтирования тома. `backend/.gitignore`
закрывает `/data`: фотографии сотрудников в истории git необратимы.

**Про тесты.** Первая версия проверки «после повторной попытки видно картинку» проходила и над
сломанным кодом: в jsdom у `<video>` нет `srcObject`, неназначенный читается как `undefined`, и
`not.toBeNull()` был пустой проверкой. Обе охранные проверки после этого прогнаны против заведомо
сломанной версии и упали — только так и стоит принимать тест на баг, который уже случился.

**Ревью нашло ещё:** комментарий у `deleteShift` утверждал, что удалять нечего кроме строки, — а
код под ним удалял кадр; каталог кадра строился по UTC и расходился с `workDate` на отметках
раньше 06:00; провал переноса файла после зафиксированной вставки отвечал 500 на **уже отмеченный**
день, повторно отметить который нельзя; наложение двух `start()` оставляло первый поток открытым.

**Выкатка 2026-08-27, `main` = `f8d0091`.** Прод-`.env` лежит в **корне** `~/control_like/.env`
(подаётся через `env_file:`), а НЕ в `backend/.env` — там его нет вовсе. `ATTENDANCE_PHOTO_DIR` в нём
отсутствует, и это правильно: дефолт в коде `/data/attendance-photos` совпадает с точкой монтирования
тома. Том `control_like_attendance_photos` создался при `up -d --build`.

**Главное проверено делом, а не на слово:** положил файл в `/data/attendance-photos`, сделал
`docker compose up -d --force-recreate backend` — файл пережил пересоздание. Именно на этом шаге
кадры пропадали раньше. Миграция применилась (`checkinPhoto | text`, nullable), 21 существующая
смена читается, ошибок в логе нет, `ssi-dev.com`, `/checkin` и `/api/health` отдают 200.

**Что осталось непроверенным:** камера в Mini App на живом телефоне. Локальный стенд через
`trycloudflare` этого доказать не смог — quick-туннели разваливаются (`control stream encountered a
failure`), адрес меняется при каждом перезапуске, а вместе с ним слетает разрешение на камеру.
Проверять надо на проде: домен постоянный, сборка production. Три грабли того дня, чтобы не
наступить снова:

- **Кнопка меню Mini App живёт в двух экземплярах — глобальная и персональная для чата, и
  персональная перекрывает глобальную.** `getChatMenuButton` БЕЗ `chat_id` показывает глобальную и
  врёт про то, что видит сотрудник. Спрашивать надо с `chat_id`. Если адрес Mini App сменится, у
  всех, кто уже общался с ботом, останется старый — до их следующего `/start` или `/day`, и увидят
  они не ошибку, а пустое окно с роботом.
- **У владельца два Telegram-аккаунта** — `@zhanysh_dev` (id `6188679966`, он в базе) и `@zhaanysh`
  (id `8633232505`). Не чинить привязку по одной строке `/start` в логе: спросить, каким заходит.
- **`telegramUsername` править только через `AccountsService`.** Это ключ логина
  (`loginUsernameFor = telegramUsername ?? username`); прямой `UPDATE` в базе не переносит строку в
  таблице `user`, и вход на сайт отваливается с 401.

**Разрешение на камеру спрашивается заново, когда меняется адрес сайта** (оно привязано к origin), а
в dev-режиме ещё и дважды за открытие из-за `StrictMode`. На проде оба источника исчезают. Остаётся
известный баг Telegram на Android — Desktop выбор запоминает, Android переспрашивает; это чинится на
их стороне, не нашей.

---

## Персональные данные коллег закрыты правом (2026-08-26, выкачено)

**Что было и почему это дыра, а не приватность.** `GET /accounts` и `/accounts/:id` не были закрыты ничем, кроме авторизации, и отдавали сущность целиком: ПИН, телефон, `telegramChatId`, токен привязки. Список тянули лента дней рождения и Календарь — страницы, открытые всем. Клик по коллеге открывал карточку с ПИНом и телефоном.

После перехода на вход по ПИНу это перестало быть вопросом приватности: **ПИН — идентификатор входа**, а у 35 сотрудников пароль общий до первой смены. Любой сотрудник мог кликнуть коллегу, прочитать ПИН и войти под ним.

**Ревью нашло вторую такую же.** Сплошной обход всех контроллеров (а не поиск причины конкретной жалобы) показал: `GET /submissions` открыт так же и отдаёт ПИН, телефон, дату рождения и **`verificationCode`** — код подтверждения Telegram, секрет аутентификации. Approve и reject рядом закрыты правом, чтение списка забыли.

**Решение — два маршрута, а не одна форма по правам.** Маршрут, меняющий форму ответа в зависимости от того, кто спросил, — место, где однажды забудут ветку. `GET /accounts/directory` отдаёт всем авторизованным только имя, фото, день рождения и Instagram; полные — под `accounts.view`.

**Колонки перечислены в `select`, а не отрезаны после выборки.** Отрезать — значит однажды не заметить новую колонку и отдать её. Тест сверяет весь список ключей, а не «нет ли ПИНа».

**Как искать такое впредь:** обойти все `*.controller.ts` и найти маршруты, над которыми нет ни `@RequirePermission`, ни `@Public()`, ни классового декоратора. Одна команда, и находит класс проблемы вместо одного случая.

**Осталось открытым осознанно:** `monitoring` (посты и кто лайкнул), `scraper` (видео), `whatsapp/status`, `instagram/status`. Персональных данных уровня ПИНа там нет; `tasks` открыт намеренно. Отдельная задача.

**Проверено на проде обеими ролями:** сотрудник — 403 на `/accounts`, `/accounts/:id`, `/submissions` и 200 на справочник без ПИНа и телефона; администратор — как раньше.

---

## Вход только по ПИНу, временные ПИНы (2026-08-26, выкачено)

ПИН появился позже системы и только у центрального аппарата: на проде он был у 3 сотрудников из 38. Остальные входили по номеру через галочку «У меня нет ПИН». Галочка убрана, вход остался один — по ПИНу.

**Временный ПИН** — `00` плюс двенадцать цифр номера. Ключевое: настоящий ПИН начинается с 1 или 2 (`PIN_LEADING_DIGITS`), поэтому **ведущий ноль сам означает «временный»** — отдельной колонки-флага не нужно, и разойтись со значением ей негде. Правило вынесено в `isGenuinePin` по обе стороны.

**`resolveLogin` больше не разбирает структуру.** Строгий разбор не пустил бы временный ПИН вовсе. Источник истины — хранимое значение: есть в базе, значит рабочий идентификатор. По той же причине снята клиентская проверка с формы входа, но НЕ с мест, где вводят настоящий ПИН (мастер, карточка сотрудника, форма контракта).

**Пароль 123456 пришёл сам** — логина у этих 35 не было, `ensureLoginUser` заводит его при первом входе с `DEFAULT_PASSWORD` и `mustChangePassword`.

**Что нашло ревью плана (4 прохода, 5 Critical):**
- Файл со списком уходил в `docs/` — то есть в git: ФИО, телефоны и рабочие ПИНы 35 человек осели бы в истории навсегда и уехали ко второму разработчику. Пишется на рабочий стол.
- Миграция — момент, когда 35 спящих аккаунтов разом становятся входибельными. Логин выводится как `COALESCE(telegramUsername, username)`; при совпадении второй по своему ПИНу попал бы **в чужую сессию**. Миграция теперь проверяет коллизии и падает, ничего не изменив (на проде их 0).
- Карточка сотрудника у админа перестала бы сохраняться для всех 35: поле ПИНа заполняется хранимым значением, а строгая проверка гейтила `canSave`. Временный ПИН там больше не ошибка, а пояснение.
- Мастер говорил «Вы вошли по номеру WhatsApp» — путь исчез, текст стал бы ложью в первом же окне.
- Пароль `198237645abc` из шпаргалки на рабочем столе **уже нерабочий**: аккаунта с `username = 'admin'` нет, а вход по имени пользователя убрали раньше. Шпаргалку стоит поправить.

**Проверено на проде:** миграция дала 0 без ПИНа / 35 временных / 3 настоящих; вход по временному ПИНу 200, по номеру 401, `mustSetPin: true`. Файл `~/Desktop/Вход в систему — ССИ.docx` на 35 человек сформирован из продовых данных.

---

## Выкатка на прод 2026-08-26

Залито всё, что сделано за две сессии: роли и права из базы, продление контрактов с историей, учёт дня без селфи с отметкой из веба. `main` = `8817035`, запушен на GitHub, выкачен `./deploy.sh` (сервер был доступен только по локальной сети — Tailscale выключен).

**Проверки ДО выкатки — обязательны, две миграции падают намеренно:**
- `DropShiftPhotoAndLimitToOnePerDay` бросает исключение, если у кого-то две смены за календарный день. На проде было 0 дублей при 4 сменах.
- `CreateRoles` бросает, если в `user.role` есть значение вне сида. На проде ровно `admin(2)`, `hr(1)`, `user(4)`.

Не проверив это, деплой уронил бы бэкенд: миграции применяются при старте контейнера, и провал означает, что приложение не поднимется вовсе.

**Результат:** три миграции применены, контейнеры `healthy`, https://ssi-dev.com отвечает 200. У роли `hr` права `contracts.view` + `contracts.manage` — рассылка о сроках контрактов теперь уходит именно кадровику (на проде он один), а не администраторам.

**Кадры удалять не пришлось.** Каталог `/data/attendance-photos` жил **внутри контейнера**, а не в томе (у backend смонтирован только `wa_auth`). Единственный снятый кадр исчез вместе со старым контейнером при пересборке. Побочный вывод: селфи на проде и раньше не переживали пересборку — хранилище было эфемерным, о чём никто не знал.

**Путь проекта разошёлся с инструкцией.** `~/Desktop/СЕРВЕР — как управлять.md` называет папку `~/Desktop/ССИ/control_like`, а работа идёт в `~/Desktop/ССИ/nod`. `deploy.sh` считает путь от себя, поэтому выкатывается верно, но инструкцию стоит поправить.

---

## Продление контракта: один договор и история вместо второй строки (2026-08-26)

**Что было и почему это баг.** «Продлить» создавало ВТОРОЙ контракт, а прежний оставался с датой окончания в прошлом и без расторжения. Статус выводится из дат (`contract-status.ts`), состояния «продлён» в системе не было вовсе — значит прежняя строка оставалась «просроченной» **навсегда**: не уходила из счётчика, не уходила из фильтра и попадала в ежедневную сводку кадровику каждый день до скончания века.

Воспроизведено вживую: продлил Сейдееву, «Всего» стало 29, «Действуют» 19, а «Просрочены» так и осталось 4 — старая строка на месте.

**Вторая беда, всплывшая по дороге.** Форма продления требовала ПИН и район, потому что заводила человека заново. У 27 контрактов из 28 их нет — строки перенесены из кадрового списка. Кнопка «Оформить» у них просто не оживала, **и ничего не объясняло почему**: ни ошибки, ни подсветки полей.

**Как теперь.** Договор с человеком один, у него меняется срок, а каждое изменение — строка в `contract_extension` (было → стало, номер допсоглашения, примечание, кто и когда). Продление не спрашивает данных человека — он тот же, и обе беды закрываются разом.

**Решения, которые стоит помнить:**
- `previousEndDate` **хранится**, а не выводится из соседней записи истории: срок можно поправить через «Изменить», и цепочка разошлась бы с тем, что произошло.
- `contract.number` при продлении не перезаписывается — это номер основного договора, по которому его ищут в бумагах. Номер допсоглашения живёт в строке истории.
- `hrNotifiedDaysLeft` сбрасывается: контракту, которому оставался день, записан порог 5, и без сброса предупреждения по новому сроку не было бы вовсе.
- Сокращение срока через продление отклоняется — это правка контракта, иначе история «продлений» хранила бы сокращения.
- **Колонка «Срок» сменила смысл**: строка — весь срок службы, а не один подписанный документ. Отдельные документы видны в истории; в таблице есть отметка «продлевался N раз».

**Продление требует заполненного договора (правка того же дня).** Пересечение ловится только при заполненном ПИНе — `contractsWithPin` для пустого возвращает `[]`, и у строк из кадрового списка защиты не было вовсе. Поэтому продление стало точкой, где данные обязаны быть полными: `CONTRACT_REQUIRED_FIELDS` — ФИО, ПИН, должность, район, зеркально на сервере и на фронте. Кадровик и так возвращается к строке в этот момент, и дыры закрываются по одной вместо того, чтобы плодить ещё одну неполную запись.

Кнопка «Продлить» у неполного договора помечена `aria-disabled`, а НЕ `disabled`: браузер не шлёт события наведения на отключённый элемент, и подсказка — единственное, что объясняет причину, — до человека бы не дошла. Ровно на этом кадровик спотыкался до правки: кнопка была серой и молчала. Теперь она называет, чего не хватает, и куда нажать. Все кнопки в строке действий получили подсказки.

**Проверено на живой базе:** продление Сейдеевой (без ПИНа и района) — контрактов осталось 28, просроченных стало 3, история записана; сокращение срока отклонено с внятным текстом; каскад при удалении контракта уносит историю. База возвращена в исходное состояние.

---

## Роли и права переехали из кода в базу (2026-08-25)

**Задача:** админ-панель управления доступами без хардкода + документация для передачи проекта.

**Что было.** Роль — union-тип `'admin' | 'hr' | 'user'` в `user.entity.ts`, доступ раздан 51 декоратором `@Roles` по 12 контроллерам, фронт дублировал то же двумя хардкодами (`RequireAdmin`, `ADMIN_ONLY`). Любая правка прав требовала деплоя.

**Ключевое решение — `user.role` не мигрировали.** Колонка была `varchar` и осталась `varchar`, получив внешний ключ на `role.code` (а не на `role.id`). Значения `admin`/`hr`/`user` стали валидными в момент сева трёх ролей, и все 20+ мест, читающих `user.role`, продолжили работать без правок. Миграция таблицы `user` не понадобилась вообще.

**Каталог прав — в коде, роли — в базе.** Право без маршрута, который его проверяет, — пустая галочка в интерфейсе, поэтому выдумать его из админки нельзя. Из базы редактируется только распределение прав по ролям. Research (`.claude/research/rbac-admin-panel.md`) отверг CASL и Casbin: у нас плоский RBAC, а их DSL — вторая система понятий рядом с кодовой базой.

**Что нашло ревью плана и чего не случилось бы без него:**
- Исходный план сеял кадровику `cv.view`, хотя анкеты кандидатов ему сегодня закрыты — миграция тихо расширила бы доступ к персданным.
- `POST /contracts/notify` админский, хотя остальной реестр кадровику открыт; модель «раздел × 2 операции» этого не выражает. Отсюда появились «особые операции» — сейчас ровно одна.
- `RolesGuard` подключался вручную (`@UseGuards` в каждом из 12 контроллеров): забытая строка молча оставляла маршрут без защиты. Новый guard — глобальный `APP_GUARD`.

**Три флага роли.** `isSuperuser` — иначе новое право в каталоге отрезало бы администратора от новой страницы, включая саму страницу ролей. `isSystem` — `admin` и `user` не удаляются. `isDefault` — роль новых логинов, ровно одна.

**Кэш** прав живёт в памяти процесса и сбрасывается на любой записи. Важно: **правка ролей напрямую в SQL требует перезапуска бэкенда** — через API кэш сбрасывается сам.

**Проверено вживую:** сотрудник получает 403 на кассу, после выдачи `fund.view` + `fund.manage` — 200, после снятия `manage` чтение остаётся, запись снова 403. Всё без перезапуска.

**Документация:** `docs/ROLES.md`, `docs/ARCHITECTURE.md`, `docs/ONBOARDING.md`, `docs/GITHUB-ACCESS.md`. Закрыты плейсхолдеры в `CLAUDE.md` (описание проекта, критичные flows).

**Что нашло ревью кода (исправлено во второй итерации):**
- `setPermissions` был третьим и единственным неприкрытым путём к self-lockout: смена роли сотрудника проверялась, а снятие `roles.manage` с роли — нет. Добавлен `assertSomebodyElseManagesRoles`, считающий способные роли **по состоянию после изменения**, плюс четыре теста.
- Первый в проекте цикл между слайсами одного слоя FSD: `entities/session` ↔ `entities/role`. Не падал только потому, что обратное ребро — `import type` и стирается компилятором. Тип `Permission` переехал в `shared/model`.
- Удаление роли теперь спрашивает подтверждение, как остальные необратимые действия в проекте.

**Грабли из этой же сессии:** во фронтенде **нет конфига prettier**. Прогон `npx prettier --write "src/**/*"` применил дефолты (двойные кавычки, точки с запятой) вопреки стилю кодовой базы и переписал 346 файлов, сломав тест `checkin-no-file-input.test.ts`, который проверяет текст исходника. Форматировать фронт этой командой нельзя — либо точечно, либо сначала завести конфиг.

**Найдено при аудите, не чинилось (отдельные задачи):**
- `contracts.controller.ts:31` ссылается на `MyContractController`, которого в проекте нет → сотрудник не видит свой договор, вопреки комментарию.
- `GET /api/whatsapp/status` открыт любому авторизованному.
- `SettingsModule` не импортирован в `app.module.ts` (работает транзитом через `AccountsModule`).

---

## Контракт — самостоятельная запись, а не ссылка на сотрудника (2026-08-24)

Исходное решение («контракт ссылается на `account`, чтобы не плодить второй реестр людей») стояло
на неверной предпосылке: считалось, что контрактник уже заведён в системе. Его там нет вовсе —
доступа к приложению у контрактников не бывает, и выбирать в форме было не из кого.

- **ПИН, ФИО, должность и район — собственные колонки контракта.** Это не дублирование реестра, а
  свойство кадрового документа: он фиксирует, кем человек был на момент подписания.
- **Связь с `account` удалена целиком**, вместе с ней — личные напоминания сотруднику и блок «мой
  контракт» на главной. Оба пути работали только для того, у кого есть вход, то есть ни для одного
  контрактника. Вернуть можно сопоставлением по ПИНу — сейчас его нет.
- **`Account` остался в модуле** — на нём держатся АДРЕСАТЫ рассылки (`digestRecipients` джойнит
  его с `user`). Убрать его вместе со связью значило бы уронить Nest на старте и выключить
  единственного живого потребителя — сводку кадровику. Поймано ревью плана до написания кода.
- **Обязательность полей живёт в DTO и форме, а не в схеме.** В базе `pin` и `district` nullable:
  27 перенесённых строк их не имеют. Новую запись без них завести нельзя, а перенесённая помечена
  в реестре как незаполненная — получается рабочий список на дозаполнение.
- **Пересечение сроков сверяется по ПИНу и только по нему.** ФИО в кадровом списке сокращены до
  инициалов, «Акматова Ж.» и «Акматова Инабат Аббасовна» слились бы в одного человека. Пустой ПИН
  не сверяется ни с чем.
- **Замок по ПИНу — `pg_advisory_xact_lock(hashtext(pin))`.** Прежняя защита от одновременной
  вставки держалась на блокировке строки `account`; со связью она ушла, и первая версия правки
  прикрыла это неверным комментарием («второе увидит первое») — в READ COMMITTED соседняя
  транзакция незакоммиченных строк не видит. Поймано ревью кода. Пустой ПИН не запирается: один
  хэш на все 27 строк выстроил бы их в очередь.
- **27 строк из «Контрактники 2026-г.» перенесены миграцией, а не скриптом**: прод-образ собирается
  `npm ci --omit=dev`, `ts-node` в нём нет. Идемпотентность — `NOT EXISTS` по ФИО и дате начала,
  откат удаляет ровно эти строки и не трогает заведённые кадровиком (проверено вживую).
- **Строка №1 (Бейшекеев Э.Б.) не перенесена** — в документе у неё нет ни одной даты, а срок и есть
  смысл всего реестра. Заводится руками.

---

## Поиск аккаунта по логину стал fail-closed (2026-08-20)

Перепривязка Telegram из профиля «не работала»: человек жал кнопку, шёл в бота, нажимал «Старт»,
а в его профиле ничего не менялось.

**Причина — данные, а не кнопка.** На логин `inter_500` претендовали две карточки: настоящая
(id 7) и тестовая (id 52, «test»), обе с одним и тем же `telegramChatId`. `findByLoginUsername`
делал `findOne` и брал **первый попавшийся** — выпадала тестовая. Токен персональной ссылки
выдавался ей, привязка уходила ей же.

- **Данные почищены** (с подтверждения пользователя): удалена карточка id 52 и активный
  мусорный логин `123asd` без карточки. Каскадом ушла одна тестовая смена; задач, комментариев и
  предложений на них не было. Бэкап `control_like_pre-cleanup_20260820_102924.sql.gz`.
- **Код стал fail-closed.** `findByLoginUsername` при нескольких совпадениях возвращает `null` и
  пишет в лог id конфликтующих карточек — тем же правилом, что `findLoginUsernameByPin`,
  `findLoginUsernameByPhone` и привязка по номеру. Здесь его просто забыли.
- **Почему отказ лучше подмены:** «профиль не привязан» человек видит и приходит с вопросом, а
  тихая работа не с тем аккаунтом не видна никому — именно так тестовая карточка и собрала на
  себя чужой Telegram.
- `telegramUsername` уникальным в схеме по-прежнему не объявлен: есть легаси-строки, и уникальный
  индекс потребовал бы отдельной чистки. Fail-closed закрывает последствие, не причину.

---

## Привязка Telegram одним «Старт»: персональная ссылка с токеном (2026-08-19)

Вопрос пользователя: бот в заявке понимает, на кого записывать, — почему после входа на сайт
нужны какие-то дополнительные проверки, почему нельзя просто начать? Ответ: незачем. Человек уже
авторизован, система знает, кто он, и вопрос «кто вы» задавался только потому, что ссылка на
бота была голой.

- **`account.telegramLinkToken` + `telegramLinkTokenExpiresAt`**, `GET /telegram/link` отдаёт
  `https://t.me/<bot>?start=<token>`. Нажал кнопку → «Старт» → привязано. Ни номера, ни логина.
- **Токен одноразовый и живёт 30 минут.** Ссылка без срока остаётся в переписке действующим
  ключом к чужому профилю; гасится тем же сохранением, что и привязка.
- **Живой токен переиспользуется**, а не выдаётся заново на каждый показ формы: иначе страница,
  открытая во второй вкладке, обесценивала бы ссылку из первой.
- **GET, хотя первый вызов заводит токен** — в пределах TTL возвращает тот же, поэтому повторный
  запрос ничего не меняет. Так кнопка остаётся обычной ссылкой и не ловит блокировку popup'ов,
  которая была бы при открытии окна после await.
- **Два вида токенов различаются попыткой, а не видом** (оба hex одной длины): бот сперва пробует
  привязку аккаунта, не вышло — идёт прежним путём заявки, где номер ещё и становится контактом
  заявителя, поэтому там он осмыслен.
- **Заодно чинится случай администратора:** обычный `/start` отвечал ему справкой и до привязки не
  доводил, а ветка с токеном стоит раньше проверки whitelist.
- **`personal` у `ConnectTelegramButton`.** Персональная ссылка только для своего профиля; там,
  где админ пересылает ссылку сотруднику (`add-account`, `edit-account`), она остаётся голой —
  иначе это был бы ключ к чужому профилю.

---

## Привязка Telegram — по номеру, без вопроса про Instagram (2026-08-19)

В мастере первого входа человек жал «Открыть бота», бот просил номер кнопкой, **выбрасывал его**
и спрашивал Instagram-логин — по нему и искал аккаунт. То есть шаг с номером не делал ничего, а
шаг с логином требовал вспомнить написание; при опечатке бот отвечал «логин не найден», и
привязка не доходила до конца.

- **Номера достаточно.** По нему же человек входит в систему (`findLoginUsernameByPhone`).
  Проверено на проде: 39 аккаунтов, 39 уникальных номеров, ни одного пустого и ни одного дубля.
- **`linkTelegramChatByPhone` — fail-closed на 0 и на ≥2**, тем же правилом, что и вход. На
  `phone` нет уникального индекса, поэтому уникальность — свойство данных, а не схемы: при
  двойнике не привязываем вовсе, вместо выбора наугад чужого профиля.
- **Общая часть привязки вынесена в приватный `linkTelegramChat`** — оба публичных метода (по
  логину и по номеру) обязаны одинаково пересчитывать ключ логина через `syncLogin`, иначе смена
  `telegramUsername` плодила бы второй логин.
- **Запасной путь оставлен.** Не нашли по номеру — спрашиваем Instagram, как раньше, и текст
  честно объясняет причину («этот номер не нашёлся в списке»). Без него человек с незаполненным
  номером остался бы без привязки вообще.
- **`normalizeTelegramPhone` переехала в `common/phone.constants`.** Telegram отдаёт номер то с
  «+», то без; определение было приватным в `submissions`, а понадобилось второму месту — копия
  разъехалась бы.
- Тексты в мастере первого входа и на «Обо мне» больше не обещают вопрос про Instagram.

---

## Кадровику — адресное предупреждение за 5 дней (2026-08-19)

Ежедневная сводка у кадровика уже была и покрывала всё в пределах тридцати дней, то есть и
пятый день тоже. Но строкой в списке — а список тем длиннее, чем больше контрактов. Просьба
пользователя: отдельное уведомление за 5 дней до конца.

- **Отдельное сообщение, а не строка в сводке.** Сводка отвечает «что на горизонте», это —
  «пора действовать вот по нему». Оба остаются: сводка страхует, предупреждение будит.
- **Свой набор порогов и своя колонка.** `HR_ALERT_DAYS_BEFORE = [5]` и
  `hrNotifiedDaysLeft`. Одна колонка на двоих гасила бы одно из двух сообщений: у сотрудника и
  кадровика пороги разные.
- **`thresholdFor` принимает список порогов аргументом.** Правило «самый тесный из достигнутых»
  и догон пропущенного дня — общие для обоих адресатов, поэтому механизм один.
- **Пойманный тестом баг: просроченный контракт уходил в предупреждение** с текстом «через **-7
  дней** заканчивается контракт». `thresholdFor` для `daysLeft < 0` отдаёт сигнальное значение
  независимо от списка порогов. Теперь `alertHr` отсеивает просроченные до вычисления порога: о
  них кадровик и так узнаёт из сводки, причём каждый день, пока их не закроют.
- **Адресаты те же, что у сводки** — `hr` и `admin`. В маленькой организации админ часто и есть
  отдел кадров; отдать предупреждение только роли `hr` значило бы, что при пустой роли его не
  получает никто.
- **Отметка ставится только после успешной отправки** — упавшая рассылка иначе выглядела бы
  доставленной и назавтра не повторилась.

---

## Дата только выбирается, набрать её нельзя (2026-08-18)

Решение пользователя: убрать ручной ввод во всех полях дат, оставить только календарь.

- **Одно место на всё приложение.** Сырых `<input type="date">` в проекте нет — все двенадцать
  мест ходят через `shared/ui/date-picker.tsx`, поэтому запрет это правка одного компонента.
- **Поле стало `readOnly`, а не превратилось в кнопку.** Так сохранились `id`, `aria-label`,
  `aria-invalid` и `<Label htmlFor>` во всех формах, и `getByLabelText(...).toHaveValue(...)`
  в тестах продолжает работать. Клик по полю и Enter/Space/↓ открывают календарь: поле только
  для чтения, которое на клик не отвечает, читается как поломка.
- **Почему это безопасно.** Ручной ввод стоял ради даты рождения («быстрее напечатать, чем
  листать календарь на тридцать лет назад»). Но в заголовке календаря уже переключаются год и
  месяц, поэтому 1990-й — это четыре нажатия. Без этой возможности запрет пришлось бы отклонить.
- **Очистка необязательной даты теперь только крестиком в календаре.** Раньше дату стирали,
  удалив текст; `userEvent.clear` по `readOnly` полю ничего не делает.
- **`formatDateInput` и `parseDateInput` удалены** вместе со своими тестами: после запрета их
  никто не вызывает, а мёртвый разбор формата — приглашение вернуть ввод обратно.
- **Тесты:** `pickDate` и `clearDate` в `shared/lib/test-utils` водят по настоящему календарю
  (год → месяц → день). Заголовок в них исключается из выбора явно: он остаётся поверх сетки и
  совпадает с ней по подписи — «2026» и там, и там, а «Май» не сокращается до трёх букв.

---

## Поиск в выпадающих списках (2026-08-18)

Списки в проекте оказались длиннее, чем их поле: названия ПССИ — это адреса на сотню символов
(«Биринчи май району Бишкек шаары — Биринчимай районунун эски сотунун имаратында…»), сотрудников
несколько десятков. В нативном `<select>` нужную строку можно найти только прокруткой.

- **Один компонент `shared/ui/searchable-select.tsx`**, а не поиск рядом с каждым полем. В форме
  контракта поиск сначала был отдельным `<input>` над `<select>` — это два элемента управления
  вместо одного и своя копия фильтра; заменено на общий компонент.
- **`ConfigOptionSelect` переписан внутри, API не тронут** — поиск получили сразу восемь мест
  вызова (добавление и правка сотрудника, «Обо мне», публичная регистрация, анкета кандидата),
  без единой правки в них.
- **Порог `SEARCH_MIN_OPTIONS = 8`.** Строка поиска над тремя пунктами — лишний фокус на пути к
  цели. Список приходит из настроек и в разных организациях разной длины, поэтому порог, а не
  решение «показывать всегда» или «никогда».
- **Ищем и по подсказке (`hint`), не только по подписи.** У сотрудника в подсказке должность,
  ПССИ и ПИН — кадровик с номером на руках находит человека, не зная, как записано имя.
- **`toLocaleLowerCase('ru')`**, а не `toLowerCase`: часть кириллических пар обычный вариант
  приводит не так, как ожидает читатель.
- **Короткие фиксированные списки оставлены нативными** (роль, статусы, размер страницы, пол,
  степень родства). Поиск там только мешает.
- **Найдено при проверке в браузере, а не тестом:** пока варианты грузятся с сервера, поле
  показывало «Загрузка…» **поверх уже сохранённого значения**, и форма правки на секунду
  выглядела пустой. Теперь «Загрузка…» перекрывает только пустое поле.
- **jsdom не реализует `scrollIntoView`** — заглушка в `vitest.setup.ts`, а не ветка в исходнике:
  прокрутка активного пункта это поведение браузера, а не логика компонента.
- **`selectOptions` в тестах больше не работает** для этих полей. Общий хелпер `pickOption`
  открывает список и нажимает на вариант.

---

## Срочные контракты: реестр кадровика и напоминания о сроке (2026-08-18)

Сотрудники по контракту работают три месяца. Срок кончался, ни кадровик, ни сам контрактник об
этом не вспоминали, и человек продолжал получать зарплату по истёкшему договору. Срок не хранился
нигде — ни в одной таблице.

- **Контракт ссылается на `account`, своего человека не заводит.** В задаче были названы поля
  «ПИН, ФИО, Должность, ПССИ» — все четыре уже есть в карточке сотрудника. Копия завела бы второй
  реестр людей, который разошёлся бы с первым в первый же месяц. Кадровик ищет сотрудника по ФИО
  или ПИН, остальное подставляется. **Цена:** контракт нельзя оформить человеку, которого ещё нет
  в «Пользователях», — форма прямо об этом говорит.
- **Статус не колонка.** `active` / `expiring` (≤30 дней) / `expired` / `terminated` / `upcoming`
  выводятся из дат при чтении. Хранимый статус становится ложью на следующий день после
  пропущенного крона. Считает только сервер и присылает готовыми `status` и `daysLeft`: фронт дат
  не считает вовсе, иначе браузер в другой зоне разошёлся бы с текстом уведомления.
- **Роль `hr` («Кадровик»)**, а не флаг у аккаунта: `@Roles(...)` уже принимал список, дропдаун
  роли в «Пользователях» уже был. Повышение действует без перелогина — роли в JWT нет.
- **Пороги напоминаний берутся как «самый тесный из достигнутых», а не сравнением на равенство.**
  `target = min{T ∈ [30,14,7,3,1,0] : T >= daysLeft}`, отправленное запоминается в
  `lastNotifiedDaysLeft`. Сутки простоя контейнера при сравнении на равенство съели бы порог
  целиком — а «за 1 день» пропустить нельзя, ради него всё и делается. Просрочка — отдельная ветка
  (`-1`): `min{T : T >= -1}` дал бы 0, и человек с истёкшим контрактом получил бы «сегодня
  последний день».
- **Продление обязано сбрасывать `lastNotifiedDaysLeft`.** Контракту, которому оставался день,
  записан порог `1`; после переноса срока на три месяца условие «следующий порог меньше
  предыдущего» не выполнилось бы уже никогда, и по новому сроку не ушло бы ни одного напоминания.
  Отказ пришёлся бы ровно на самый частый сценарий. Найдено на втором проходе ревью плана.
- **Просроченные повторяются в сводке кадровику каждый день**, пока контракт не продлят или не
  расторгнут. Одно уведомление в день окончания теряется ровно так же, как теряется память.
- **Автоматически отключать логин по истечении срока — не делаем.** Это кадровое и правовое
  решение; ошибочная дата обесточила бы работающего человека. Система доводит факт до кадровика и
  до самого сотрудника (свой срок виден на «Обо мне»), действие остаётся за человеком.
- **`GET /contracts/my` — отдельный контроллер.** `RolesGuard` читает метаданные через
  `getAllAndOverride([handler, class])`, поэтому метод без своих `@Roles` наследует классовое
  правило: в `ContractsController` сотрудник получал бы 403 на собственный контракт. Поймано
  ревью плана до написания кода.
- **Каскад.** `accounts.remove` **удаляет строку** `account` (`disabledAt` ставится логину, а не
  аккаунту), поэтому вместе с сотрудником уходит и история его контрактов. Принято ради
  единообразия с `shift`; понадобится история уволенных — нужен снимок ФИО/ПИН в самой строке
  контракта, отдельной задачей.

**Что поймало ревью кода (все три — про содержание того, что фича сообщает человеку):**

1. **Сообщение называло порог, а не остаток.** `employeeReminder` печатал `threshold`, и после
   пропущенного дня человек читал «осталось 7 дней», имея 5. Порог — это учёт «что уже
   отправляли»; в тексте должен стоять фактический остаток. Сообщение о сроке, называющее не тот
   срок, хуже отсутствия сообщения — по нему планируют.
2. **`findMine` сортировал по плановому `endDate`.** Расторгнутый досрочно контракт сохраняет
   прежнюю плановую дату, и она может быть позже конца нового: человек с живым контрактом видел
   на главной «Расторгнут». Сортировка — только по `effectiveEndOf`.
3. **Сводка не имела предела длины.** Лимит сообщения Telegram — 4096 символов, строка ~70; с
   ростом штата сводка не ушла бы **целиком** и молча (отправитель посчитал бы её в `failed`),
   вместе с блоком просроченных. Ограничение 15 строк на блок + хвост «…и ещё N»: обрезка обязана
   называть себя.

**Тесты не привязывать к литеральной дате.** Два теста `runDaily` покраснели в полночь: они
сверяли отметку дня со строкой `'2026-08-17'`, тогда как крон законно читает системные часы.
Ожидаемое значение считается той же функцией, что и код; фиксированный момент остаётся только
там, где от него зависят пороги.

**Проверено вживую** на локальной базе (не только юнит-тестами): миграция up и down, вход под
`hr` (200) и обычным пользователем (403), оформление, пересечение периодов (409), продление со
следующего дня (201), досрочное расторжение и освобождение остатка периода, 31 февраля (400),
`/contracts/my` под обычным пользователем (200 — та самая ловушка с гвардом), каскадное удаление
контрактов вместе с сотрудником. Тестовые записи удалены, `.env` восстановлен.

---

## Дата рождения читается из ПИН, поля даты в анкете больше нет (2026-08-14)

ПИН — не непрозрачное число: 1-я цифра 1 или 2, цифры 2–9 — дата рождения как `ДДММГГГГ`, дальше серийник. `20910200300383` = 09.10.2003. Спрашивать дату отдельно значило спрашивать одно и то же дважды и получать расхождение.

- **Парсер — в двух местах, синхронно.** `backend/src/common/pin.constants.ts` и `frontend/src/shared/lib/pin.ts`: `parsePin(value, today?)` → `{ok:true, birthDate}` либо `{ok:false, problem}` (`format` | `leading-digit` | `birth-date`), плюс `birthDateFromPin()`. Дублирование осознанное — тем же способом, что и `PIN_REGEX`, живущий по обе стороны с пометкой «kept in sync».
- **Дата проверяется через `Date.UTC` round-trip**, а не регуляркой: только так отлетают 31.02 и 29 февраля невисокосного года. Плюс год ≥ 1900 и дата не в будущем; `today` — аргумент, поэтому тест на «будущее» не протухнет.
- **Валидация на границе — `@IsPinWithBirthDate()`** (`backend/src/common/pin.validator.ts`), сообщение называет сломанную часть (длина / первая цифра / дата). `birthDate` из `CreateSubmissionDto` **удалён**: `whitelist: true` теперь отбивает payload с чужой датой, а не молча её роняет.
- **Сервер сам выводит дату**: `submission.birthDate = birthDateFromPin(dto.pin)` в `requestCode` и `createAndAwaitTelegram`. Клиент её не шлёт — расходиться нечему.
- **UI /register**: поле «Дата рождения» убрано, под ПИН показывается «Дата рождения: 09.10.2003» — заявитель видит, что именно сохранится. Ключ черновика поднят до `-v4` (старая форма черновика).
### Правило распространено на вход и мастер первого входа (2026-08-14, тот же день)

По просьбе пользователя строгий разбор применён везде, где ПИН вводится или проверяется.

- **`isValidPin` теперь = `parsePin(...).ok`**, а не «14 цифр». Одним этим ужесточились все формы: мастер первого входа, добавление и правка сотрудника, «Обо мне». Сообщение об ошибке в каждой из них выбирается по `pinProblemOf` → `pinProblemMessage`, а не «ПИН — ровно 14 цифр» на все случаи. `PIN_REGEX` остался как «похоже на ПИН» — более слабый вопрос, чем «настоящий ли он».
- **Вход:** `resolveLogin` различает ПИН и номер через `parsePin(cleaned).ok`. Четырнадцать цифр с невозможной датой — не ПИН, и запрос в БД по ним не идёт. Форма входа проверяет ПИН тем же правилом до отправки: иначе опечатка возвращалась бы как «неверный ПИН или пароль», и человек шёл бы менять пароль.
  - **Цена:** аккаунт со старым, не разбирающимся ПИНом по ПИНу больше не войдёт. Запасной путь в форме есть — «У меня нет ПИН — войти по номеру WhatsApp», а ПИН потом правится из профиля. В локальной БД такой ПИН один из двух (тестовый `12345678901234`); прод перед выкладкой проверить запросом из раздела ниже.
- **Мастер первого входа больше не спрашивает дату рождения, когда спрашивает ПИН** (`asksBirthDate = missing.includes('birthDate') && !needsPin`). Дату выводит сервер в `completeSetup` и она перекрывает присланную — из черновика могло остаться введённое руками значение. Когда ПИН уже задан, а даты нет, поле по-прежнему показывается.
- **`@IsPinWithBirthDate()` — на всех точках входа ПИНа**: `CreateSubmissionDto`, `CompleteSetupDto`, `CreateAccountDto`, `UpdateAccountDto`, `UpdateMyProfileDto`. Это зафиксировано тестом `common/pin.validator.spec.ts`, который гоняет один и тот же набор ПИНов через все пять DTO: правило, действующее в одной форме и не действующее в другой, — это способ выдать сотруднику ПИН, которым нельзя войти.
- **Осознанно оставлено:** админские формы («Пользователи», «Обо мне») по-прежнему показывают отдельное поле даты рождения рядом с ПИНом и не выводят дату из него — там заводят и сотрудников без ПИНа. Расхождение между набранной датой и датой из ПИНа эти формы не ловят.

**Проверка прода перед выкладкой** — есть ли ПИНы, которые перестанут пускать (только чтение):

```sql
select count(*) filter (where pin !~ '^[12][0-9]{13}$') bad_shape,
       count(*) filter (where substring(pin,2,2)::int not between 1 and 31) bad_day,
       count(*) filter (where substring(pin,4,2)::int not between 1 and 12) bad_month,
       count(*) filter (where substring(pin,6,4)::int not between 1900 and 2026) bad_year
from account where pin is not null;
```

---

## Удаление сотрудника не отзывало доступ: сессия жила дальше (2026-08-12)

Админ удалил Баатырбека — тот продолжал работать в открытой вкладке. Найдено пользователем на проде.

- **Причина:** `DELETE /accounts/:id` сносил только строку `account`. `JwtStrategy` проверяет существование **логина** (`user`), а его удаление аккаунта не касалось — токен оставался валидным до истечения куки. Вход заново был уже невозможен (ПИН/номер ищутся в `account`), но живая сессия не умирала.
- **Логин отключается, а не удаляется.** `user.disabledAt` (миграция `1784700000000`). Удалить строку нельзя: `task` (assignee/createdBy/**assignedBy**), `task_comment` и `proposal` ссылаются на неё с `ON DELETE CASCADE` — вместе с логином исчезли бы задачи, которые человек раздал **другим**. Проверено по схеме прода: на `account` ссылается только `fund_contribution` (CASCADE — история взносов удаляется вместе с сотрудником).
- **Две точки отказа:** `JwtStrategy.validate` отвергает `disabledAt !== null` (сессия умирает на следующем запросе, фронт по 401 сам уводит на `/login`), `findAssignable` не предлагает удалённых в качестве исполнителей. В `validateCredentials` проверки НЕТ и быть не должно — туда не дойти без живого аккаунта, а если аккаунт с тем же ключом снова есть, значит человека завели заново.
- **Отключённый логин перевыдаётся с нуля** (`ensureLoginUser`): новый временный пароль, роль `user`, `mustChangePassword`. Иначе новичок с тем же Instagram/Telegram-хэндлом (ключ логина) унаследовал бы пароль и роль удалённого — включая админскую. Это же чинит давнюю дыру с логинами-сиротами.
- **Миграция чинит уже удалённых:** логин без аккаунта = след удаления (логины заводятся только под аккаунт), кроме посевного `admin`. На проде предикат выбрал ровно 2 строки (`asdsdasdads`, `bvivg_`), админов не тронул — проверено прогоном `BEGIN … ROLLBACK` на живой базе. Без этого деплой чинил бы только будущие удаления, а Баатырбек остался бы в системе.
- **Удалённый может зарегистрироваться заново.** `approved` убран из `ALREADY_APPLIED_STATUSES`: одобренная заявка означает регистрацию ровно пока жив аккаунт, а его проверяет `findByPin` первым. Иначе человеку, которого админ удалил, форма отвечала «вы уже зарегистрированы, войдите» — в несуществующий аккаунт.
- **Проверено:** backend 555 тестов, lint/build чисто. **Задеплоено и проверено на проде** (см. ниже).

---

## Деплой 2026-08-12: три правки на прод + живая проверка

Выкачено `./deploy.sh` (rsync + `docker compose up -d --build`), перед этим дамп базы в `~/backups/control_like-pre-disabledAt.sql.gz` на сервере.

- **Миграция `AddUserDisabledAt1784700000000` применилась** при старте backend. Отключила ровно 2 логина-сироты (`asdsdasdads`, `bvivg_`), оба админских логина (`zhanysh_dev`, `indirabavv_`) не тронуты. SQL до этого прогонялся на живой базе в `BEGIN … ROLLBACK`.
- **Живые curl по публичному `POST /api/submissions`** (Instagram при `VERIFICATION_ENABLED=false` не дёргается, так что проверка ничего не стоит):
  - ПИН одобренной заявки, чей аккаунт удалён → **201** + deep-link (раньше был бы 409 «вы уже зарегистрированы»);
  - тот же ПИН повторно → **409 `ALREADY_SUBMITTED`**;
  - ПИН живого аккаунта → **409 `ALREADY_REGISTERED`**.
- **Тестовая строка удалена** (id 378, `zzz_deploy_check_zzz`). Проверялось на ПИН уже лежавшей в базе тестовой строки `test`, а не на реальном человеке: заявка с чужим ПИН и моим Instagram выглядела бы в очереди как настоящая.
- **Очередь «Заявки» на проде: 369 строк** (было 243) — теперь видны и неподтверждённые в Telegram.
- **В браузере не проверялось** — UI-часть (экран «Вы уже подали заявку», бейдж «Без Telegram», мастер первого входа) за человеком.
- **Внимание: прод собран из незакоммиченного рабочего дерева.** Ветка `feature/cv-questionnaire`, изменения не в git — следующий деплой из чистого чекаута их потеряет.

---

## Мастер первого входа держал взаперти: привязка Telegram — это чат, а не @username (2026-08-12)

Сотрудник, прошедший регистрацию и одобрение, входил и упирался в мастер: «подключите Telegram» показывался **даже после привязки**, а `canSubmit` требует `!needsTelegram` — значит человек не мог и пароль сменить. Полная блокировка входа, найдено пользователем на живом прогоне.

- **Причина:** `missingProfile` считал Telegram по колонке `telegramUsername`, а бот её намеренно **не** заполняет с 2026-07-26 (@username в Telegram необязателен — ловим телефон и `telegramChatId`). Одобрение заявки переносит на аккаунт только `chatId`. Итого: привязка есть, признак пустой, мастер спрашивает вечно. На проде 2 из 3 аккаунтов с рабочим чатом были без хэндла.
- **Признак переехал на `telegramChatId`** (`missingProfileOf` в `auth.service.ts`): именно чат — то, без чего напоминания не доходят, и именно его бот записывает всегда. Поле `ProfileField` переименовано `telegramUsername` → **`telegram`**: это не колонка, а «бот может писать сотруднику». `PROFILE_FIELDS` → `ACCOUNT_PROFILE_FIELDS` (только настоящие колонки), telegram добавляется отдельной веткой.
- **Та же ложь была в двух местах UI** — `/about-me` и админский `account-details-dialog` показывали «—» и кнопку «Подключить» привязанному человеку. Теперь при `telegramChatId` без хэндла — «Привязан». `Account` во фронте получил `telegramChatId` (бэк его и так отдавал в `/accounts/me` и `/accounts`, тип просто молчал).
- **Мораль на будущее:** признак «связь установлена» должен считаться по тому, что делает связь рабочей (чат), а не по тому, что удобно показать (@username). Проверено регрессионными тестами с обеих сторон: chatId без хэндла → `missingProfile: []`, хэндл без chatId → `['telegram']`.
- **Проверено:** backend 547 тестов, frontend 398, lint/build чисто. **Вживую не проверено** — нужен деплой и повторный вход тем же сотрудником.

---

## Повторная заявка: личность — это ПИН, а не Instagram (2026-08-12)

Человек, который уже подал заявку, получал красную ошибку «Такой аккаунт уже есть или ждёт проверки» и упирался в тупик: бот на старую deep-link отвечает «ссылка недействительна — отправьте заявку заново», а сайт заявку не принимает. Теперь повтор — это не ошибка, а спокойное «Вы уже подали заявку, ничего делать не нужно».

- **Идентичность — `pin`, не `instagramUsername`** (решение заказчика: это кадровая панель начальника, а не сервис про Instagram). `assertInstagramIsFree` → `assertNotAlreadyApplied(dto)`: сначала `accounts.findByPin` (новый метод), затем заявка по ПИН в статусах `ALREADY_APPLIED_STATUSES`. Проверка Instagram осталась **только** против живых аккаунтов — `account.username` уникален, и без неё одобрение падало бы позже, когда заявитель уже ничего не может исправить.
- **Три машинных кода в теле 409** (`ALREADY_SUBMITTED` / `ALREADY_REGISTERED` / `INSTAGRAM_TAKEN`) по образцу `INSTAGRAM_SESSION_EXPIRED`. Фронт читает их чистой `submissionConflictCode(error)` (`entities/submission/model/conflict.ts`) и показывает `AlreadyAppliedNotice` вместо красного блока; `INSTAGRAM_TAKEN` остаётся ошибкой поля — его заявитель обязан поправить.
- **`awaiting_telegram` теперь блокирует повтор И виден модератору.** Это связано: раз человеку сказали «ничего делать не нужно», админ обязан иметь возможность его принять, иначе сообщение — ложь. `MODERATION_STATUSES` += `awaiting_telegram`, в списке бейдж «Без Telegram» + предупреждение, что DM о добавлении не придёт (нет `telegramChatId`) — связываться по WhatsApp. Счётчик на кнопке «Заявки» считает `pending + awaiting_telegram`. На проде это 243 → 370 строк, из них 125 ранее невидимых.
- **Строка больше не переиспользуется по Instagram.** Раньше повторная отправка обновляла чужую `awaiting_telegram`-строку с тем же логином; при ПИН-идентичности это давало бы перезапись заявки другого человека. Теперь одна заявка на человека, повтор отбивается до записи.
- **Цена, принятая осознанно:** заявитель не может сам исправить опечатку (в ПИН, ФИО, Instagram) после отправки — только через админа (удалить/отклонить). Обновлять `awaiting_telegram`-строку по ПИН сознательно не стали: ПИН полупубличен, это дало бы подмену чужой непроверенной заявки.
- **Проверено:** backend 545 тестов (lint/build чисто), frontend 397 (lint/build чисто). **В браузере и на проде не открывалось** — задеплоить и проверить вживую за человеком.

---

## Мастер первого входа: ПИН на 14, обязательный Telegram, черновик (2026-08-07)

Три правки к окну «Заполните профиль». Дизайн: `docs/superpowers/specs/2026-08-07-account-setup-wizard-design.md`.

- **ПИН обрезается при вводе** — `formatPinInput` в `shared/lib/pin.ts` по образцу `formatKgPhoneInput`: цифры, максимум 14, группировка «1234 5678 9012 34». Раньше поле принимало сколько угодно и ругалось после ввода.
- **Telegram стал обязательным** (решение заказчика, отменяет прежнее). Отложить нельзя, «Заполню позже» для него не предлагается. **Цена принята осознанно:** у кого Telegram нет — останется в окне, оно не закрывается.
- **Форма сама узнаёт о привязке.** Хэндл пишет бот, часто с другого устройства, событий у формы нет — `useTelegramLinkWatcher` инвалидирует `sessionKeys.me()` раз в 3 секунды, пока ждёт, и останавливается сам. `useCurrentUser` сохраняет `staleTime: Infinity` для остального приложения.
- **Почему пропадали данные:** «Открыть бота» — ссылка `target="_blank"`; на телефоне это уход в приложение Telegram, а iOS выгружает фоновую вкладку — возвращение перезагружает страницу и стирает весь `useState`. Окно при этом не закрывается, поэтому пустые поля читались как «форма съела ответы».
- **Черновик в `sessionStorage`** (`model/setup-draft.ts`): переживает перезагрузку той же вкладки, умирает с вкладкой. Хранит ПИН и поля профиля, **пароли — нет**: их прочитает любой, кто откроет devtools на этой машине до закрытия вкладки. То же решение, что с паспортом в черновике анкеты.
- **Два теста переписаны, а не удалены** — они утверждали, что Telegram можно отложить. Старое обоснование сохранено в спеке как отменённое.
- **Проверено:** frontend 380 тестов (+11), lint/`tsc -b`/build чисто. **В браузере не открывалось.**

---

## Анкета кандидата: поля личного листка по учёту кадров (2026-08-05, итерация 5)

В анкету добавлены 17 полей классического «личного листка». Разделов стало 9: в «Раздел 1» дописаны пол, национальность, гражданство, паспорт (серия/номер + кем выдан) и домашний адрес; появился новый «Раздел 2. Дополнительные сведения» — партийность, учёная степень, научные труды, повышение квалификации, совместительство, пребывание за границей, выборные органы, правительственные награды, ранг/чин/звание, воинская обязанность с ВУС, военкомат.

- **Обязателен только «Пол»** (закрытый вопрос `male`/`female`). Остальные 16 — необязательные: кандидат без партии, степени и наград иначе печатал бы «не имею» десять раз, а это шум вместо данных. Решение заказчика, зафиксировано в спеке.
- **Обе группы легли в `answers`** (`personal`, `serviceRecord`), а не в колонки: список по ним не ищет и не фильтрует, а `answers` — как раз про «читаем, но не запрашиваем». Таблица не менялась.
- **`personal.gender` типизирован `CvGender | null`** при том, что форма требует ответа. Анкеты, отправленные до появления вопроса, его не содержат — миграция `1784600000000` дописывает обе группы со значениями `null` и **ничего не угадывает**. Подставить «мужской» по умолчанию в кадровом документе = выдумать факт о человеке.
- **Найдена и закрыта дыра в валидации:** `@ValidateNested()` на пропавшем целиком объекте молчит — спускаться некуда. То есть `motivation`/`behavioural` можно было не прислать вовсе, и в `answers` сохранился бы документ без ключа. Теперь у всех четырёх вложенных групп рядом стоит `@IsObject()`; покрыто параметризованным тестом.
- **Черновик в IndexedDB переживает добавление раздела:** `withAddedSections` дозаполняет отсутствующие группы пустыми при загрузке. Иначе форма монтировалась бы с `undefined` внутри и кандидат терял бы наполовину заполненную анкету на каждом деплое с новым вопросом.
- **Нумерация вопросов сдвинулась**: «Мотивация» 3.x → 4.x, «Поведенческие» 4.x → 5.x — она захардкожена в лейблах формы, карточки админа и PDF.
- **Полнота вопросов проверяется компилятором.** Списки — `Record` по ключам `CvServiceRecord` (`CV_SERVICE_RECORD_LABELS`, `QUESTIONS` в `section-additional.tsx`), а не массивы `{key, label}`: массив доказывает лишь что использованные ключи существуют. Проверено экспериментом — добавление 12-го поля в интерфейс роняет `tsc -b` в четырёх местах. Иначе новый вопрос сохранялся бы в БД и молча не показывался ни кандидату, ни в PDF.
- **Лимиты длины продублированы в zod** (255 / 5000, зеркало DTO) для **всех** текстовых полей анкеты, не только новых. Раньше первым переполнение замечал бэкенд, а ответить он может только общей 400 — форма показывала «проверьте обязательные поля», не назвав виновное. Границу сверил живым curl: 5000 → 201, 5001 → 400.
- **Правило без канала для ошибки — это не фикс, а перенос проблемы на клиент.** Первая версия этой правки навесила `.max()` на 19 существующих полей, у которых вызовы `Field`/`LongAnswer`/`Textarea` не передавали `error` и `aria-invalid`: форма переставала отправляться, показывая тот же общий баннер, а поле оставалось непомеченным. Теперь `error` проброшен во все три формы отрисовки (голая textarea в «О себе», `LongAnswer`, поле внутри повторяемой карточки), а счётчик символов показывает потолок (`5001 / 5000` красным) **до** попытки отправки. Покрыто параметризованным тестом по всем трём формам отрисовки.
- **Паспорт не пишется в черновик.** `forDraft` обнуляет серию/номер и «кем выдан» перед записью в IndexedDB: страница публичная, её же комментарий про хранилище говорит «may well be filled in on a shared computer», а паспорт — документ, удостоверяющий личность. Под обоими полями подпись «Не сохраняется в черновике», чтобы пустое поле после перезагрузки читалось как задуманное.
- **`npx tsc --noEmit` во фронте не проверяет НИЧЕГО** — корневой `tsconfig.json` это `files: []` + references. Реальный тайпчек — `tsc -b` (его гоняет `npm run build`). Поймано тем, что заведомо сломанный тип не дал ошибки; на этом же прогоне вскрылась настоящая ошибка типа в свежем `forDraft`, которую vitest не ловит.
- **Проверено:** backend 539 тестов, frontend 369, lint/`tsc -b`/build чисто с обеих сторон. Миграция прогнана локально — существующая строка получила обе группы с `null`. Живой curl через прокси фронта: 201 на анкету со всеми новыми полями (значения перечитаны из БД), 400 на `gender: "other"`, на отсутствующий `personal` и на ответ длиннее 5000. Тестовые строки удалены. **UI вживую не открывался** — локальный вход только по ПИН/номеру, браузерная проверка за человеком.

---

## Анкета кандидата: PDF-выгрузка для админа (2026-08-04, итерация 4)

Кнопка «PDF» в карточке анкеты открывает `/cv/:id/print` — печатную версию резюме со всем содержимым, **кроме приложенных файлов** (диплом, справка о несудимости, справка нарко). Research: `.claude/research/cv-pdf-export.md`.

- **Печать браузером, а не библиотека PDF — из-за кириллицы.** `@fontsource-variable/geist` собирается только в `latin` и `latin-ext`: кириллического сабсета в бандле НЕТ, русский на экране рисуется системным фолбэком. А `@react-pdf/renderer` не рендерит HTML — он требует `Font.register` с TTF/WOFF, где «все используемые символы обязаны присутствовать». То есть путь библиотеки = коммит шрифта на ~300–500 КБ **плюс** вторая копия всей вёрстки на примитивах `<Document>/<Page>/<Text>`, которую надо синхронизировать при каждом изменении вопроса. `html2pdf.js` отпадает иначе: растрирует, и в PDF нельзя ни найти, ни скопировать телефон. Движок печати браузера умеет всё это без единой зависимости.
- **Печать запускается только когда фото загружено.** `window.print()` снимает документ как есть; вызов раньше даёт PDF с пустой рамкой. Фото тянется authed-fetch'ем и инлайнится **data URL**, а не object URL — тот пришлось бы отзывать, и StrictMode ломает эту схему (см. итерацию 3).
- **Печатная страница задаёт свои цвета** (тёмный текст на белом), а не токены темы: приложение dark-only, и печать его фона — это залитый тонером лист. `@page { size: A4; margin: 0 }` + поля внутри документа + `break-inside-avoid` на секциях и строках таблиц.
- **Роут вне `AppLayout`** — иначе в PDF попал бы сайдбар. Гард `RequireAdmin`; проверено вживую: без сессии `/cv/2/print` редиректит на `/login`.
- **Хук фото живёт в `entities/cv-application`** (`useCvPhotoDataUrl`), не в виджете: иначе файл виджета экспортирует и хук, и компоненты, и это ловит `react-refresh/only-export-components`.
- **Компромисс, который стоит знать:** нельзя скачать файл одним кликом — открывается системный диалог печати, где надо выбрать «Сохранить как PDF» (Chrome запоминает). Если понадобится честное скачивание или серверная генерация для рассылки — возвращаться к `@react-pdf/renderer` и закладывать шрифт; печатная страница при этом остаётся полезной.
- **Проверено:** frontend 344 теста (в т.ч. «в PDF нет ни одного из трёх документов и ни одной ссылки»), lint/build чисто. **Сам PDF вживую не открывался** — для этого нужен вход админом (локально вход только по ПИН), это за человеком. В БД оставлена одна тестовая анкета (`id=2`, «Иванова Айгерим»), чтобы кнопку было на чём проверить; удаляется из таблицы на `/cv`.

---

## Анкета кандидата: черновик переживает перезагрузку (2026-08-04, итерация 3)

Ответы `/apply` сохраняются по мере заполнения и восстанавливаются после перезагрузки. Research: `.claude/research/cv-draft-persistence.md`.

- **IndexedDB (`idb-keyval` 6.3.0), а не localStorage — и это не вкусовщина.** В форме лежат `File`: обязательное фото и до трёх вложений. Web Storage хранит только строки, base64 вложения до 10 МБ переполнит квоту ~5 МБ. IndexedDB пишет через structured clone, который понимает `File` нативно, поэтому объект значений кладётся целиком одним ключом — без сериализации и без особого случая для файлов. `react-hook-form-persist` отвергнут ровно поэтому: он поверх Web Storage.
- **Восстановление через loader, а не `reset` в эффекте.** `useForm` читает `defaultValues` один раз, поэтому черновик читается ДО создания формы (`SubmitCvForm` грузит → рендерит внутренний `CvForm`). Иначе поля отрисовываются пустыми на тик — на форме такой длины это заметная вспышка.
- **Живой браузер поймал два бага, которых не видели тесты (jsdom мокает IndexedDB и StrictMode-эффекты):**
  1. **Фото из черновика не показывалось.** Превью ставилось только в обработчике выбора файла, а восстановленное фото в этой сессии никто не выбирал: кнопка говорила «Заменить фото», а рамка была пустая — читается как «фото потерялось».
  2. **`URL.createObjectURL` + `useEffect`-cleanup ломается под StrictMode.** Cleanup отзывает URL перед повторным прогоном эффекта, а мемоизированная строка та же — `<img>` получает уже отозванный URL и рисует битую картинку. Починено переходом на **data URL** через `FileReader` (нечего отзывать; фото и так даунскейлено). Заодно `setState` в колбэке ридера не нарушает `react-hooks/set-state-in-effect`, в отличие от синхронного варианта.
- **Приватность учтена явно**: TTL черновика 7 дней, удаление после успешной отправки, кнопка «Очистить черновик». Страница публичная и может открываться на общем компьютере, а в анкете ФИО, дата рождения, телефон и состав семьи.
- **Отказ хранилища не глушится**: приватный режим → баннер «Браузер заблокировал хранилище — ответы не сохранятся», форма продолжает работать. Молчаливого «вроде сохраняется» нет.
- **Проверено:** frontend 339 тестов, lint/build чисто. **Вживую в Chrome:** текст пережил перезагрузку без вспышки пустых полей; фото лежит в IndexedDB настоящим `File` (`photo.jpg`, `image/jpeg`, 759 Б) и после перезагрузки рисуется; «Очистить черновик» стирает запись из IndexedDB и обнуляет поля.

---

## Анкета кандидата: правки по макетам — состав семьи и документы (2026-08-04, итерация 2)

Ревизия анкеты по замечаниям заказчика. Схема переписана в **той же миграции** `1784500000000` (ветка не запушена, таблица пуста, фича нигде не развёрнута) — иначе в историю ушла бы пара create→alter для того, чего никогда не существовало. Локально: `migration:revert` → правка → `migration:run`.

- **Удалено:** `email`, `shift` (+ категория), «Какое направление вам интересно» и «Почему именно это направление» (`interests`/`interestsReason`), весь блок приоритетов (`priorities`), зарплаты и «Готов(а) выйти с» (`minSalary`/`desiredSalary`/`availableFrom`), колонка «Где применяли» у языков.
- **«Вакантная должность» теперь читает категорию `position`** — тот же список «Должности», что правится на «Конфигурации». Категории `vacancy`/`shift` удалены, `CONFIG_CATEGORIES` = `subdivision|position|city`. На `/cv` осталась одна плитка «Города»; пустой список должностей тоже попадает в предупреждение, но чинится на другой странице — поэтому в тексте прямо сказано, где.
- **6.1 не удалён вместе с разделом 6**, а переехал в «Мотивацию» как 3.4 (`motivation.dislikes`). Заказчик назвал заголовок раздела; вопрос сам по себе полезен. **Согласие оставлено**, хотя попало в тот же скриншот, что и зарплаты, — это правовое подтверждение, и с приходом справок оно стало нужнее. Обе трактовки помечены как решаемые.
- **Таблицы стали карточками** (`RowCard`/`RepeatableBlock`): строка из шести инпутов не живёт на телефоне без горизонтального скролла. Чипы разделов на мобиле скроллятся вбок, а не переносятся в три ряда; фильтры на `/cv` тоже стали колонкой до `sm`.
- **Новый раздел 6 «Состав семьи»**: `family[]` в `answers` (кем приходится / ФИО / дата рождения / место работы) + закрытый вопрос `relativesConvicted` (`no|yes|unknown`; «Не знаю» — настоящий ответ, а не пропуск). **Возраст не хранится и не принимается от клиента** — считается из даты рождения при показе (`ageFromBirthDate` в `shared/lib/birth-date.ts`), иначе два поля разъезжались бы со временем. DTO явно отвергает присланный `age` (whitelist).
- **Новый раздел 7 «Документы»**: отдельная таблица `cv_document` (FK CASCADE, `UNIQUE(applicationId, kind)`, `content bytea select:false`) на три вида — `diploma`/`criminalRecord`/`narcology`, PDF или изображение до 10 МБ. **Все три необязательны** — блокировать кандидата из-за неполученной справки хуже, чем принять анкету без неё; в баннере сказано, что две справки берутся через Тундук. Отдаются `GET /:id/documents/:kind` с `Content-Disposition: inline`; в админке это обычная ссылка, а не blob-fetch — API same-origin, кука уходит с навигацией, и PDF открывается нативно.
- **`ParseFilePipe` заменён ручной проверкой**: он смотрит одно поле, а тут их четыре (`FileFieldsInterceptor`), и сообщение должно называть конкретное вложение.
- **Разделов стало 8**, чипы и `SECTION_FIELDS` обновлены.
- **Проверено:** backend 530 тестов, frontend 321, lint/build чисто с обеих сторон. Живой curl: 400 на `email`/`shift` (whitelist ловит удалённые поля), 201 с приложенным дипломом, 400 на `text/plain` вложение, каскадное удаление уносит `cv_document`. Тестовые строки удалены. **Admin-UI и мобильная вёрстка вживую не открывались** — проверка в браузере за человеком.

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

> ⚠️ УСТАРЕЛО: «Виральные видео» удалены целиком 2026-11-10 (см. запись наверху).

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

- **`TELEGRAM_BOT_TOKEN` локально должен быть пустым.** Тем же токеном поллит прод (`ssi-dev.com`, живой). Telegram допускает один `getUpdates` на токен → второй инстанс ловит `409 Conflict`, и grammY роняет **весь** NestJS-процесс, а не только бота. При пустом токене `TelegramBotService` штатно пишет `Telegram bot is disabled` — предусмотренная ветка. Локально теряются только команды бота, веб-часть цела. Нужен бот локально → сначала гаси прод-бэкенд.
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
- **Публичный доступ (Cloudflare Tunnel):** домен `ssi-dev.com` (регистратор+DNS Cloudflare, аккаунт zhanybek). Постоянный именованный туннель `control-like` (UUID `2d598399-...`), конфиг `/etc/cloudflared/config.yml` (ingress `ssi-dev.com` → `http://localhost:80`), запущен как systemd-служба `cloudflared` (active+enabled, автозапуск). **Прод-адрес: `https://ssi-dev.com`** — апекс, не поддомен: `control-like.ssi-dev.com` из ingress убран и теперь падает в catch-all `http_status:404` (проверено `/etc/cloudflared/config.yml` 2026-08-07). Стабильный HTTPS, доступен всем без Tailscale. Хост меняется легко (route dns + config). Один домен → много проектов через поддомены. (Ранее был временный quick-туннель trycloudflare — снят.)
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

- **Регистрация — 2 шага** (`/start` открыт для всех в личке; админам показывает список команд): **шаг 1** — кнопка «📱 Поделиться номером» (`Keyboard().requestContact`), бот принимает `message:contact` (проверяет `contact.user_id === from.id`), ставит chat в `awaitingLogin` (in-memory Set) и просит **шаг 2** — Instagram-логин. Логин приходит обычным текстом → `message:text`-хендлер (**зарегистрирован ПОСЛЕ команд**, иначе перехватил бы `/notify` и др.; ранний `return` без `next()` рвёт цепочку grammY) → `handleContact`? нет: `completeRegistration(login, chatId, tgUsername)` → `AccountsService.linkTelegramChatByUsername` (матч по Instagram-логину, а не телефону — логин уникален, телефоны местами заглушки) пишет `telegramChatId` + `telegramUsername` (из TG-профиля). Не нашёл логин → «логин написан неверно, отправьте ещё раз» (остаётся в `awaitingLogin`). **Матч по логину, телефон — первый шаг/контакт (в лог).** ⚠️ Внутреннее доверие: кросс-проверки телефон↔логин нет, сотрудник теоретически может ввести чужой логин (для internal-tool ок). **⚠️ УСТАРЕЛО (2026-11-09):** «для internal-tool ок» оказалось захватом учётки (чужой профиль в Mini App, `/newpassword` меняет чужой пароль); привязка по Instagram-логину удалена — см. запись «Захват учётки через бот закрыт» в начале файла.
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

**Виральные видео → модалка на «Мониторинге»** (2026-07-30, ⚠️ УСТАРЕЛО — удалены 2026-11-10): страница `/scraper` удалена целиком (`pages/scraper`), пункт сайдбара «Виральные видео» (Flame) убран — скрапер стал четвёртой плиткой на `/monitoring` (предметная область та же, Instagram). Композиция страницы опущена в widget: `widgets/viral-videos` публично экспортирует теперь ТОЛЬКО `ViralVideosPanel` (форма хештега + секции по сборам); `ViralVideos` (секция одного сбора) стал внутренней деталью слайса — снаружи его больше никто не импортирует. Плитка `ViralVideosTile` — inline в `monitoring-page.tsx` по конвенции файла, `wide` (max-w-4xl) под сетку видео в 4 колонки, локальный state без `param` (страницы-детали у скрапера нет, переоткрывать модалку по URL некому). Сводка плитки: `идёт сбор · N%` при одном активном сборе, `идёт сбор · N` при нескольких (процент одного не выдаём за общий), `Ошибка` (destructive badge) при упавшем запросе — иначе `?? []` показывал бы «0 сборов» и читался как «сборов ещё не было» (NO FALLBACKS), иначе счётчик сборов. `useScrapeTasks` получил `refetchInterval` (3с пока есть активные задачи, потом сам останавливается) — без него живая сводка не оживала бы; предикат «сбор ещё идёт» вынесен в `entities/scraper/lib/isScrapeTaskActive` и переиспользован в `useScrapeTask` вместо дубля. Проверку `useIsAdmin` из панели убрал: `/monitoring` уже под `RequireAdmin`, а бэк отдаёт 403, который форма показывает текстом. Тесты: `viral-videos-panel.test.tsx` (3 — перенос со удалённой страницы + новый кейс на ошибку списка), `monitoring-page.test.tsx` (5, у страницы теста раньше не было), в sidebar-тесте убран ярлык «Виральные видео». Фронт: 40 файлов / 151 тест зелёные, lint (0 ошибок) + build зелёные. Спека: `docs/superpowers/specs/2026-07-30-scraper-monitoring-modal-design.md`.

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

**У админов не было способа привязать Telegram — команда `/link`** (2026-08-03, нашёл пользователь): после удаления полей ручного ввода единственным путём остался бот, но `/start` для «своих» (`isPrivateWhitelisted` — `TELEGRAM_ALLOWED_IDS` / `TELEGRAM_ALLOWED_USERNAMES`) отвечает справкой и до привязки не доводит. То есть у администраторов не осталось способа задать или сменить Telegram вообще — ровно та ошибка «интерфейс обещает путь, которого нет», что ловило ревью раньше. Добавлена команда **`/link`** (**⚠️ УСТАРЕЛО (2026-11-09):** шаг «Instagram-логин» удалён, `/link` привязывает только по своему номеру — см. запись «Захват учётки через бот закрыт» в начале файла): доступна всем в личке, поднимает тот же двухшаговый путь (номер → Instagram-логин) и через `linkTelegramChatByUsername` **перезаписывает** `telegramChatId` и хэндл — то есть ею же меняют привязку на другой Telegram-аккаунт. Добавлена в `HELP` (иначе админ, видящий только справку, о ней не узнает) и во все подписи в интерфейсе вместо «нажмите Старт». Урок: **удаляя способ ввода, проверь оставшийся путь под каждой ролью, а не только под обычным пользователем** — whitelist-ветка меняла поведение `/start` до неузнаваемости.

**Учёт прихода и ухода встроен в Control Like** (2026-08-17): сотрудник отмечает день из меню
существующего бота живым селфи (`/checkin`, Mini App), администратор видит «Активность сотрудников»
(`/activity`) — табель вместе с задачами и предложениями. Отдельный бот, отдельная база и туннель для
HTTPS не понадобились: всё это в Control Like уже есть. **Личность в Mini App** — подпись Telegram
`initData`, а не cookie-сессия: маршрут `/checkin` живёт вне `RequireAuth`, потому что сотрудник в
веб-интерфейс не залогинен; сотрудник находится по `account.telegramChatId`, который заполняет `/start`.
Панель — обычные JWT + `@Roles('admin')`. **Пять ловушек, каждая стоила бы прода.** (1) `telegramChatId`
— `bigint`, то есть **строка** в TypeORM, а из подписи приходит **число**: без `String(id)` совпадений
нет никогда и каждый получал бы «нажмите /start», уже нажав его. (2) Существующий обработчик
`bot.on('message:text')` не вызывает `next()`, поэтому **второй такой обработчик не сработал бы вообще**
— догоняющий отчёт встроен в тот же обработчик, после сценария регистрации и только при наличии
автозакрытой смены. (3) Джойн `account`↔`user` через `OR username/telegramUsername` может матчить **две**
строки `user` (ник в Telegram способен совпасть с чужим логином) и удвоить задачи или приписать чужие —
правильный ключ ровно один: `COALESCE(telegramUsername, username)`, как и заводит `ensureLoginUser`.
(4) Подпись читается из заголовка `X-Init-Data`, а не из поля формы, как описывало ТЗ: гварды в NestJS
работают **до** разбора тела, и при multipart поле формы гварду недоступно; иначе пришлось бы держать
два разных пути авторизации. (5) Из data-check-string исключается **только** `hash` — поле `signature`
(Bot API 8.0) остаётся, убрать его значит отвергать все настоящие запросы новых клиентов. **Схема:**
`shift` с частичным уникальным индексом `one_open_shift ON (accountId) WHERE checkoutAt IS NULL` —
двойной тап отбивает база, а не код (`orIgnore()` + пустой `RETURNING`); времена `timestamptz`, в
отличие от остальной схемы на наивном `timestamp`, потому что по ним считают часы, а телефон может
стоять в любом поясе. Кадр пишется во временный файл и переносится **после** успешной вставки — иначе
двойной тап оставлял бы на диске фото, на которое никто не сошлётся. `APP_TIME_ZONE` переехал из
`birthdays/birthday-date.util.ts` в `common/time.constants.ts` (за ним уже ходил `fund`), старый путь
реэкспортирует. **NO FALLBACKS:** нет каталога кадров — 503 только у учёта, остальное приложение живёт;
нет `OFFICE_IP`/координат — соответствующий флаг не вычисляется **никогда** и это пишется в лог при
старте, чтобы отсутствие флага не читалось как «проверено, чисто». Единственный тест проекта против
настоящего PostgreSQL — `shift.repository.spec.ts`: мок репозитория не может доказать ни партиальный
индекс, ни что `text[]` не превратился в `simple-array`. Ревью плана: `BLOCK` (колонка «Заявок» опиралась
на `account_submission`, у которого **нет связи с сотрудником** — это форма саморегистрации кандидата;
заменено на `proposal`) → `APPROVE`. Ревью кода: `NEEDS_FIX` (6 Critical) → `APPROVE`. Не проверено:
живой прогон в Telegram (нужен прод-токен и публичный HTTPS) и вид страниц глазами.

## 2026-08-24 — Общая шапка приложения

**Что:** `widgets/app-header` — закреплённая (`sticky top-0 z-30`) шапка на всех страницах. Слева бургер
и лого (только на мобиле, `lg:hidden`), справа «Оставить предложение» и меню профиля: аватар с ФИО
открывает выпадашку с «Мой профиль» (ведёт на «Обо мне») и «Выйти». Футер сайдбара с именем и выходом
удалён — два «Выйти» в интерфейсе приглашают нажать не тот.

**Почему так:** «Оставить предложение» висело плавающей кнопкой `fixed bottom-5 right-5` и накрывало
правый нижний угол таблиц; к своему профилю можно было попасть только через футер сайдбара, который на
мобиле спрятан в drawer. Обе вещи нужны с любой страницы — значит их место в шапке. Прежняя
`SidebarMobileHeader` (`lg:hidden`) удалена: новая шапка делает то же самое и на десктопе тоже.

**Грабли:** первая версия шапки была `bg-background/85 + backdrop-blur` (как была мобильная) — при
скролле строки таблицы читались сквозь неё насквозь. Фон сделан плотным `bg-background`.

**Доступность:** подпись кнопки предложения скрыта на узком экране (`hidden sm:inline`), но в jsdom
Tailwind-классы не применяются, поэтому парный `sr-only`-дубль давал имя «Оставить предложение
Оставить предложение». Решено `aria-label` на кнопке + `aria-hidden` на видимой подписи — имя стабильно
на любой ширине и в тестах.

`renderWithProviders` научился принимать `route` — без стартового адреса роутера переход «была на одной
странице, оказалась на другой» проверить нечем: MemoryRouter всегда начинал с «/».

Проверено глазами локально (десктоп): шапка не пропускает контент при скролле, меню открывается,
«Мой профиль» ведёт на «Обо мне». «Выйти» глазами не проверял (разлогинило бы живую сессию) — покрыто тестом.
Мобильную ширину увидеть не удалось — окно браузера не поддалось ресайзу; поведение покрыто тестами
(`app-header.test.tsx`, 4 теста).

## 2026-08-24 — Профиль уехал с главной на `/profile`

Карточка «Обо мне» была главной страницей («/»). Теперь она живёт на `/profile` и открывается из меню
профиля в шапке; ссылка «откройте профиль» в календаре ведёт туда же.

Главная (`pages/home`) — намеренно пустая, с подписью «Здесь пока ничего нет»: чем её занять, пользователь
решит позже, а совсем убирать пункт меню рано. Пустой экран с подписью читается как «пока ничего нет», а
не как сломавшаяся загрузка.

Редиректы гвардов (`RequireAdmin`, `RequireContractsAccess`, `RegisterPage`) по-прежнему ведут на «/» —
главная доступна всем ролям, так что это остаётся безопасным «домой».

## 2026-08-24 — Лента дней рождения на главной

`widgets/birthday-carousel` на главной: слева недавно прошедшие дни рождения, по центру
сегодняшний, справа предстоящие. Если сегодня не празднует никто, на границе прошедших и
предстоящих встаёт карточка-заглушка «Сегодня · Никто не празднует день рождения» (пунктирная
рамка), и лента открывается на ней — иначе центр занимала бы чужая дата и «сегодня» пришлось бы
вычислять глазами. Когда все дни рождения уже прошли, заглушка оказывается последней. Клик по
карточке открывает тот же `AccountDetailsDialog`, что и календарь. Скоуп — своё ПССИ, как в
календаре; логину без карточки сотрудника показывается объяснение, а не чужие дни рождения.

**Карточка:** дата дня рождения — шапкой сверху, под ней фото сотрудника большим квадратом во всю
ширину (`aspect-square`, `rounded-none` поверх круглого `UserAvatar` — tailwind-merge даёт
переопределить), ниже ФИО, должность, «через N дней» и возраст. Фотографии в карточках сотрудников
скоро появятся, и в ленте они главное, а не подпись к имени, — поэтому не аватарка-кружок.
Карточка-заглушка «сегодня» повторяет ту же шапку с сегодняшней датой.

**Данные:** новая чистая функция `birthdayTimeline` в `entities/account/lib/birthdays.ts` поверх
существующих `usableBirthDate`/`displayDay`. У каждого сотрудника ровно одно событие. Если день
рождения в этом году прошёл больше 60 дней назад (`TIMELINE_PAST_DAYS`), берётся наступление в
следующем году — иначе в декабре январские дни рождения читались бы как «330 дней назад».

**Почему без библиотеки** (`.claude/research/birthday-carousel.md`): нативный scroll-snap даёт
свайп, трекпад и клавиатуру бесплатно, а подсветка центра — три строки CSS
(`animation-timeline: view(inline)`, Safari умеет с версии 26). У Embla scale-эффект всё равно
обходной (свои трансформы конфликтуют с его собственными), и в jsdom он не тестируется.

**Грабли:**
- `offsetLeft` отсчитывается от ближайшего позиционированного предка, а лента им не является —
  центрирование уезжало на ширину сайдбара. Считается разница центров через
  `getBoundingClientRect`.
- Стрелки сначала двигали ленту на фиксированные 192px — при `scroll-snap: mandatory` браузер
  доводил её обратно к прежней точке привязки. Теперь стрелка шагает к соседней карточке, а
  «какая сейчас по центру» вычисляется из DOM (не хранится в состоянии: ленту крутят ещё и
  пальцем).
- Стрелки поверх краёв ленты накрывали крайние карточки — переехали в шапку виджета.
- jsdom не реализует прокрутку вообще: без мока `Element.prototype.scrollTo` вызов роняет
  компонент целиком.

**Не проверено глазами:** сама анимация шага по стрелке. Окно Chrome не выходило на передний
план, а в скрытой вкладке браузер замораживает и `requestAnimationFrame`, и плавный скролл
(`document.visibilityState === "hidden"`). Проверено, что цель шага считается верно: центр
переходит ровно на соседнюю карточку с остаточным смещением 0.

---

**Рассылки управляются по ролям** (2026-08-27, ветка `feature/mailing-subscriptions`): у каждой
из восьми рассылок появился свой код `mail.*` — `contracts`, `birthdays`, `fund`, `checkin`,
`workday_end`, `kpd`, `likes`, `comments`. Каталог — `MAILINGS` в `backend/src/auth/permissions.ts`,
галочки — блок «Рассылки» под матрицей прав на странице «Роли и доступы».

**Подписка — не право.** Коды лежат в той же таблице `role_permission` (вторая таблица принесла бы
свою миграцию и свой репозиторий ради строки «роль ↔ строка»), но `isPermission()` для них ложь, и
`@RequirePermission` их не принимает. Страж в `auth/permissions.spec.ts` проверяет, что ни один
маршрут не требует `mail.*`: подписки выданы всем ролям, включая `user`, — повесь такую на маршрут,
и «получать письмо» молча станет «иметь доступ».

**Роли с полным доступом рассылки выдаются** — и это единственное, что у них редактируется.
`ALL_PERMISSIONS` синтезируется в `roleView`, поэтому `mail.*` в него не входит: иначе интерфейс
показал бы администратору все рассылки отмеченными, а писем бы не было. На сервер матрица шлёт для
такой роли **только** коды `mail.*` — полный список прав сервер отклонит.

**Получателей считает одно место** — `MailingRecipientsService` (`backend/src/mailings/`).
`recipientsFor(код)` для рассылок, где подписка и есть вся выборка; `subscribedIds(код, кандидаты)`
там, где подсистема сама отобрала людей по данным («не отметился», «коллеги именинника») и подписка
только просеивает результат. `subscribedIds` **не спрашивает про чат с ботом**: «роль отписана» и
«человек не открыл бота» — разные вещи, и мониторинг отвечает на них по-разному
(`nobody-subscribed` против `nobody-reachable`). Пустой список кандидатов — это «никого», а не
«всех»: иначе напоминание отметиться ушло бы всей компании в день, когда отметились все.

**Грабли, найденные ревью:**
- Роль, созданная после выката, оставалась без подписок — и молча переставала получать письма
  (отличить от «сегодня не было повода» нельзя, рассылки ежедневные). `create` выдаёт
  `DEFAULT_MAILINGS` **одной транзакцией** с самой ролью: иначе упавшая вторая запись оставила бы
  роль без писем, а повтор упёрся бы в «роль с таким кодом уже есть».
- Матрица возвращала карточку «Полный доступ» **до** блока рассылок — функция была недоступна той
  самой роли, ради которой её просили.
- Поле `audience` никем не читалось; заменено на `defaultForNewRoles`, которое реально решает, что
  достаётся новой роли, и наружу не едет.

Миграция `SeedMailingSubscriptions1786100000000` повторяет прежнее поведение до последней роли:
`mail.contracts` — тем, у кого `contracts.manage` (так сводка и уходила), остальные семь — всем
ролям, включая суперюзерские. В день выката никто не потерял и не получил лишнего письма.

---

**Выкат 2026-08-27: свой КПД + управление рассылками по ролям.** Обе ветки
(`feature/kpd-self-service`, `feature/mailing-subscriptions`) слиты в `main` через `--no-ff`,
пересечения файлов ноль, конфликтов не было. Деплой — `SERVER=mak@10.80.10.128 ./deploy.sh`
(Tailscale в тот вечер не отвечал, локальная сеть работала).

**Проверено на живом проде после выката:**
- Обе миграции применились в порядке: `AddReportFormat1786000000000`, затем
  `SeedMailingSubscriptions1786100000000` («50 loaded, 52 found, 2 new»).
- Подписки легли ровно как задумано: `hr` — 8 (семь плюс сводка о договорах, у неё
  `contracts.manage`), `admin` (суперюзер), `user`, `zamestitel_direktora` — по 7 без сводки.
  То есть в день выката никто не потерял и не получил лишнего письма.
- `GET /api/roles/permissions` → 8 секций и 8 рассылок, `defaultForNewRoles` наружу не едет.
- `GET /api/attendance/me` → 200, `/api/attendance/activity/days` отдаёт дни с счётчиками.
- Ошибок в логе за пять минут после старта нет, бот поднялся (`long polling`).

**Грабли проверки прода:** у бэкенда глобальный префикс `/api` — `localhost:3000/roles/permissions`
изнутри контейнера отдаёт 404, нужен `/api/roles/permissions`. В контейнере **нет curl** — пробовать
эндпоинты только через `node -e` с `require("http")`.

**Огрех, приехавший с ветки КПД:** `expect(() => JSON.parse(...)).toThrow()` — стрелка возвращала
`any`, линтер бэкенда падал. Значит на той ветке `npm run lint` после последней правки теста не
перезапускался. Вывод: код выхода линтера в конвейере (`npm run lint | tail`) — это код `tail`,
а не eslint; проверять через `npm run lint > /tmp/log 2>&1; echo $?`.

---

**Свои рассылки** (2026-08-27, ветка `feature/custom-mailings`, фаза 1 из двух): администратор пишет
письмо сам — текст, аудитория, отправка сейчас или в назначенное время. Страница «Рассылки» под
новыми правами `mailings.view` / `mailings.manage` (разделов прав стало девять).

**Решения, которые стоит помнить:**
- **Расписание — таблица плюс минутный крон, а не задание в памяти.** `SchedulerRegistry` теряет
  задания при рестарте, а контейнер здесь пересобирается каждым `./deploy.sh`. Крон берёт всё, где
  `scheduledAt <= now()` И статус ещё `scheduled` — не «минута в минуту», иначе тик, пришедшийся на
  перезапуск, терял бы рассылку навсегда.
- **Захват строки одним `UPDATE ... WHERE status IN (...)`.** Крон и кнопка могут прийти в одну
  секунду; шлёт тот, чей запрос затронул строку. Иначе сотрудники получают письмо дважды.
- **Каждая рассылка в кроне отвечает за себя** — упавшая ловится и не задерживает следующие, иначе
  одна сломанная строка блокировала бы очередь на каждом тике, и молча.
- **Время переводит бэкенд**, а не браузер: `instantFromZoned(date, time, APP_TIME_ZONE)` в
  `common/time.constants.ts`. Отдай перевод браузеру — и администратор, зашедший из другой зоны,
  промахнётся на шесть часов. Тесты идут под `TZ=UTC` и это ловят.
- **Четыре счётчика, а не один:** `audienceCount` (кого касается), `reachableCount` (у кого есть чат
  с ботом), `sentCount`, `failedCount`. «Нет чата» и «Telegram не принял» лечатся по-разному.
- **Аудитория своей рассылки не спрашивает подписки `mail.*`** — список собрал человек руками.
- **`text[]`, а не `simple-array`** для ролей и подразделений: подразделение с запятой в названии
  разорвалось бы надвое (то же решение, что у `shift.flags`).
- **`retry_after` теперь соблюдается** в `TelegramSenderService` — один повтор. До этого 429 уходил
  в `failed`, и веерная рассылка отчитывалась «отправлено 37 из 40» без объяснения.

**Грабли этой фазы:** `mailing?.scheduledAt !== null` для `mailing = null` даёт **true**
(`undefined !== null`) — у новой рассылки сам собой открывался блок расписания и блокировал
сохранение. `TimePicker` в проекте — кнопка с выпадающим списком, а не поле: в тестах проверяется
`toHaveTextContent`, а не `toHaveValue`.

**Фаза 2 (не сделана):** редактирование текстов системных рассылок из интерфейса — план в
`.claude/plans/custom-mailings.md`, там же разобрано, почему текстов девять, а не восемь.

---

**Выкат 2026-08-27 (второй за вечер): свои рассылки.** Ветка `feature/custom-mailings` слита в
`main` через `--no-ff`, деплой `SERVER=mak@10.80.10.128 ./deploy.sh` (Tailscale снова не отвечал).

**Проверено на живом проде:** миграция `CreateCustomMailing1786200000000` применилась одна («1 new»);
таблица `custom_mailing` на месте с `text[]` у `roleCodes`/`subdivisions`, `timestamptz` у времён и
индексом `IDX_custom_mailing_due (status, scheduledAt)`; `GET /api/mailings/custom` → 200 `[]`;
каталог прав отдаёт девять разделов, `mailings` среди них; снаружи маршрут закрыт (401); минутный
крон отработал несколько тиков без единой ошибки в логе.

**Права никому не выданы** — `mailings.view` / `mailings.manage` стоят у нуля ролей, включая `hr` и
`direktor`. Раздел «Рассылки» сейчас виден только роли `admin` (у неё полный доступ по флагу). Это
ожидаемо: новое право не раздаётся само. Кому нужно — отмечать галочками на «Роли и доступы».

---

**Тексты системных писем правятся из интерфейса** (2026-08-27, фаза 2 ветки `feature/custom-mailings`):
страница «Рассылки» → вкладка «Системные тексты». Девять редактируемых текстов, не восемь: у
договоров их два — ежедневная сводка и адресное предупреждение по человеку.

- **Подстановки** — `{имя}`, `{ссылка}`, `{сумма}` и т.п., объявлены в `mailing-templates.catalog.ts`
  рядом со встроенным текстом. Опечатка в имени отклоняется при сохранении, а не уезжает в письмо.
  Обязательные (`ссылка` у постов, `сумма` у сбора, `сотрудник` и `дата` у договоров) выбросить
  нельзя — без них письмо бесполезно.
- **Пустое поле = вернуть исходный.** Строка в `mailing_template` удаляется, а не затирается
  пустотой: «текста не задавали» и «текст пустой» иначе стали бы одним состоянием.
- **Выкат ничего не меняет:** таблица создаётся пустой, встроенные тексты — те же константы, что
  работали раньше. Доказано существующими тестами: 1040 старых проверок остались зелёными **без
  правки ожиданий**, а двойник службы шаблонов в них отдаёт именно встроенный текст.
- **Приветствие — отдельная подстановка `{обращение}`**, а не `{имя}` внутри «Здравствуйте, …!»: у
  половины сотрудников ФИО не заполнено, и «Здравствуйте, !» читалось бы как поломка. Пустое имя
  убирает всю строку целиком, как было и раньше.
- **Сводка о договорах правится только заголовком** — блоки «просрочены» и «скоро заканчиваются»
  собираются из реестра, и пустой блок в письмо не попадает вовсе. Плейсхолдер `{список}` оставил бы
  висеть заголовок над пустотой.
- `telegram-reminder.util.ts` больше не собирает текст — только значения подстановок
  (`reminderValues`): чистая функция без внедрения зависимостей, за шаблоном ходит вызывающий.
- **Грабли тестов:** двойник `templates.render` — модульная константа, и `jest.clearAllMocks()`
  чистит вызовы, но НЕ подменённую реализацию. Подменённый в одном тесте шаблон протекал в
  следующие; лечится `beforeEach` на уровне файла, возвращающим встроенное поведение.

---

**Выкат 2026-08-27 (третий за вечер): тексты системных писем.** Ветка `feature/mailing-texts` слита в
`main`, деплой по локальной сети (Tailscale не отвечал весь вечер).

**Проверено на живом проде:** миграция `CreateMailingTemplate1786300000000` применилась одна;
`GET /api/mailings/templates` отдаёт **девять** текстов, у всех `custom: false` — то есть письма
уходят встроенными, ничего не изменилось; таблица `mailing_template` пуста; текст напоминания о
приходе слово в слово прежний («Доброе утро. Отметьте приход в приложении — это два тапа.»);
снаружи маршрут закрыт (401); за три минуты в логе ни одной ошибки, минутный крон рассылок тикает
молча.

**Итог трёх выкатов вечера:** свой КПД у сотрудника, управление рассылками по ролям, свои рассылки,
редактируемые тексты системных писем. Все под правами `mailings.view` / `mailings.manage`, которые
по-прежнему **не выданы ни одной роли** — раздел «Рассылки» видит только `admin` (полный доступ по
флагу).

---

**Время системных писем правится из интерфейса** (2026-08-28, ветка `feature/mailing-schedule`):
страница «Рассылки» → вкладка «Когда уходят». Четыре рассылки: КПД 09:00, дни рождения 09:00,
сбор 09:30, договоры 10:00 — раньше эти числа лежали константами в четырёх сервисах.

- **Крон тикает поминутно, а отправку сдерживает не расписание крона, а условие.** `timePassed(код,
  now)` отвечает ТОЛЬКО на «настроенное время сегодня уже наступило»; «сегодня уже слали» каждый
  сервис проверяет своей отметкой. У сбора она **месячная** — общая «отметка дня» заставила бы его
  объявляться каждый день.
- **Условие «время уже наступило», а не «ровно сейчас»** — тик, пришедшийся на перезапуск
  контейнера, раньше терял рассылку на весь день. Теперь она уходит на первом же тике.
- **У утреннего вопроса про КПД отметки дня не было вовсе** — при поминутном тике он спамил бы
  каждую минуту. Отметка `attendance_followup_last_asked_on` новая, ставится и в тихий день, и её
  **проставляет миграция сегодняшним днём**: иначе выкат после девяти утра задал бы вопрос второй раз.
- **Момент времени в каждый тик приходит аргументом** (`runDaily(now = new Date())`) — иначе проверка
  времени привязала бы четыре набора тестов к времени суток: `fund-collection.service.spec.ts` зовёт
  `runDaily()` без аргумента, и он был бы зелёным до 09:30 и красным после.
- **Приход и уход сюда не переносили** — по решению пользователя: их время своё у каждого
  подразделения и завязано на флаг «опоздание», настраивается в «Графиках смен».

**Грабли:** в `AttendanceScheduleService` поле `schedules` уже занято графиками смен, поэтому
расписание рассылок пришлось назвать иначе. В `TimePicker` часы и минуты — обычные кнопки с
одинаковыми подписями («11» есть в обеих колонках), выбор часа не сбрасывает минуты, а список
остаётся открытым — в тестах нужен `{Escape}` перед нажатием «Сохранить».

---

**Рассылки стали одним списком** (2026-08-28, ветка `feature/one-mailing-list`): страница «Рассылки»
больше не делится на «Свои», «Системные тексты» и «Когда уходят». Пользователь сказал прямо: «не
должно быть системных рассылок, есть только одни рассылки» — деление отражало устройство кода, а не
работу человека.

- **`GET /mailings`** — единый маршрут чтения (`MailingsOverviewService`): строка на рассылку с
  полями `kind`, `name`, `hint`, `texts[]`, `schedule`, `trigger`, `custom`. Порядок: восемь
  встроенных в порядке каталога `MAILINGS`, затем свои. Пишут по-прежнему специализированные
  маршруты — текст правится там, где живут подстановки, время там, где каталог часов.
- **`trigger`** объясняет, почему у строки нет времени: `time` (свой час), `shift-schedule` (приход и
  уход — время в «Графиках смен»), `manual` (лайки, комментарии и своя рассылка без времени).
  Четвёртого значения нет намеренно: у каждого должен быть производитель.
- **Поля `audience` в ответе нет** — строку «кому» собирает фронт: у него уже есть названия ролей из
  `useRoles()`, а повторять это на бэкенде значило бы затащить `RolesService` в модуль рассылок.
- **Один ключ кэша на всё.** Девять мутаций (текст, время, CRUD своих) сбрасывают `mailingKeys.all`.
  Раньше ключей было три; забыть новый — значит показать администратору неизменившийся экран после
  сохранения, и он решит, что кнопка не сработала.
- Удалены `system-texts-tab.tsx`, `schedule-tab.tsx` и запросы `useMailingTemplates`,
  `useMailingSchedules`, `useMailings`. **Девять проверок страницы переписаны, а не выброшены** —
  половина из них появилась как ответ на находки прошлых ревью.

Поведение писем не изменилось: 1093 теста бэкенда зелёные без правки ожиданий.

---

**Выкат уронил прод, и это поймал не гейт, а пользователь мог бы поймать первым** (2026-08-28).
После выката расписания и единого списка бэкенд ушёл в цикл перезапуска:

```
Nest can't resolve dependencies of the AttendanceScheduleService (..., ?).
Please make sure that the argument SettingsService at index [5] is available in the AttendanceModule context.
```

Причина: задача с расписанием добавила `SettingsService` в конструктор `AttendanceScheduleService`,
но `AttendanceModule` не импортировал `SettingsModule`. Починка — одна строка (`8db53c0`).

**Почему это прошло все гейты.** Ни lint, ни build, ни тесты не поднимают контейнер Nest: в
юнит-тестах зависимости подменены двойниками через `Test.createTestingModule({ providers: [...] })`,
поэтому граф модулей в них вообще не участвует. `tsc` тоже молчит — типы сходятся, не хватает только
проводки. Забытый импорт модуля не ловится ничем локальным.

**Что теперь мешает повторить.** `deploy.sh` больше не считает выкат успешным по `docker compose ps`:
«Up 1 second» пишется и для контейнера, который через секунду упадёт. Скрипт ждёт до минуты, пока
`http://localhost/api/health` не ответит 200, и падает с ненулевым кодом, если приложение не
поднялось, — с готовой командой посмотреть логи. Проверено на живом сервере: живой адрес даёт 200,
несуществующий — 404, мёртвый бэкенд — 502 от nginx.

**Правило на будущее:** трогаешь конструктор службы — проверь, что её модуль импортирует модуль
новой зависимости. Гейты об этом не скажут.

---

**Лента КПД за день переделана в сплошные карточки** (2026-08-28, ветки
`feature/checkin-time-without-report` и `feature/day-feed-cards`). Началось с дыры: блок «Без
отчёта» называл только имена, а спрашивают у него обратное — «человек сегодня приходил и во сколько
ушёл?». Пока КПД не написан, время смены — единственное, что про его день известно.

- **Отдельного блока «Без отчёта» больше нет.** Отметившийся без КПД — тот же человек и тот же
  день, просто рассказать о нём пока нечего; его карточка стоит в конце того же списка и состоит
  из одной шапки. Отдельный список внизу остался только у «Не отмечались вовсе»: у них нет ни
  времени, ни отчёта — карточке нечем наполниться.
- **Порядок — по времени сдачи, а не прихода** (решение пользователя: «кто сдал раньше — тот
  выше»). КПД пишут при уходе, поэтому ключ сортировки — `checkoutAt`. У открытой смены отчёт мог
  появиться только правкой администратора: такую ставим по приходу, иначе она вывалилась бы из
  порядка совсем. Ключ несётся рядом с записью (`written[]`), потому что в самой `DayEntry` времена
  уже строки для показа и сортировать пришлось бы разбором «09:00» обратно в дату.
- **`DayWithoutReport`** добавляет к `DayPerson` время (`checkinTime`, `checkoutTime`, `duration`,
  `isOpen`) и пометки смены (`flags`, `flagsTitle`). Флаги здесь не для полноты: опоздал и не
  написал — как раз тот, к кому идут с разговором, и терять на нём «опоздание» хуже всего.
- **`describeSpan` один на всех** — `09:20 → 18:14 · 8 ч 54 мин`, у открытой смены
  `09:20 → ещё на смене`. Ветвится по `checkoutTime === null`, а не по `isOpen`: факт тот же, но
  эта ветка сужает тип, и подставлять пустую строку вместо отсутствующего времени не приходится.
- **Аватар — квадрат внутри карточки**, не кружок рядом: `size-12 rounded-none` плюс
  `overflow-hidden` на карточке. Размер фиксирован, чтобы квадрат не растягивался в полосу на
  отчётах в экран длиной. `cn` — это `twMerge`, поэтому `rounded-none` перебивает зашитый в
  `UserAvatar` `rounded-full`.

Карточка сотрудника в «Сводке за месяц» время показывала и раньше — там смена рисуется целиком
независимо от отчёта. Дыра была только в дневной ленте.

---

**Панель фильтров на «Пользователях»** (2026-09-06, `features/filter-accounts`). Слева от таблицы —
район сверху, должности под ним. Что здесь было неочевидно:

- **«Район» — это `pssiName`.** Отдельного поля отдела в модели нет; в справочнике
  `config_option` категория называется `subdivision`, в UI карточки — «Подразделение (Название
  ПССИ)», в таблице колонка «ПССИ». Фильтр назван «Район» словами пользователя, значение — то же
  `pssiName`. Умолчание — `CENTRAL_OFFICE_PSSI_NAME`, оно же зеркалит дефолт колонки на бэке.
- **Список районов строится по сотрудникам, а не по справочнику.** В `config_option` 57
  подразделений, и их значения — длинные строки с адресами («Жумгал району Нарын областы — …»), а у
  сотрудников стоят короткие («ПССИ Нарын»). Справочник и данные разошлись; для фильтра источник
  истины — то, что реально проставлено в карточках.
- **Выбор одиночный в обоих фильтрах** (решение пользователя: «сделай только селект, чтобы нельзя
  было выбрать несколько»). Первая версия давала должностям множественный выбор переключателями —
  не прижилось.
- **Район — селект, должность — открытый список** (следующая правка пользователя: «по выбору
  должности не селект, а пусть просто будет как лист стоять»). В строке списка настоящий
  `input[type=radio]` под `sr-only`: одиночный выбор так и читается скринридером, стрелки внутри
  группы работают сами. В e2e по нему нельзя кликать — поверх лежит подпись; жать надо `label`.
- **`fieldset` вокруг списка обязан иметь `min-w-0`.** У него собственная минимальная ширина по
  содержимому, и строки с `truncate` (они `nowrap`) растягивают группу за край карточки: счётчики
  уезжают под обрез.
- **Панель закреплена `lg:sticky lg:top-[4.5rem]`** — 3.5rem высоты общей шапки (она тоже sticky,
  z-30) плюс зазор. Работает потому, что колонка стоит в `lg:items-start` и ни один предок не режет
  overflow.
- **Пустое значение селекта = «все»**, и подписано это плейсхолдером: `SearchableSelect` на пустом
  значении показывает именно плейсхолдер, а не подпись выбранного пункта, поэтому «Все районы»
  задаются сразу и пункту списка, и `placeholder`.
- **Пустые варианты не выкидываются.** Выбранный район и выбранная должность остаются в списке со
  счётчиком `0`, даже когда там никого нет. Иначе включённый фильтр исчезал бы из панели и продолжал
  молча резать выборку — таблица пустая, причина не видна.
- **Счётчик должностей — по выбранному району, а сам список — по всем.** Поэтому «Директор 0 чел.» в
  Нарыне остаётся пунктом, а не пропадает.
- **Тесты страницы «Пользователи» теперь требуют `pssiName` в фикстурах**: умолчание фильтра —
  центральный аппарат, запись без ПССИ в таблицу не попадёт. И `localStorage.clear()` в
  `beforeEach`, иначе выбор течёт из теста в тест.
- **E2E-заглушки — предикатом по `url.pathname`, не glob-ом.** `page.route('**/api/roles**')` ловит
  и исходники Vite (`/src/entities/role/api/roles-api.ts`), после чего страница остаётся без
  модулей: белый экран без единой ошибки в отчёте. Тот же капкан у любого `**/api/<что-то>**`.

**Аватарки — квадрат, а не круг** (2026-09-06, решение пользователя). Форма живёт одним местом —
`shared/ui/user-avatar.tsx`, `rounded-lg` и на фото, и на инициалах; всё остальное наследует её через
`AccountAvatar`. Локальные копии стиля нужно править вместе с ней: превью и оверлей загрузки в
`features/edit-my-avatar/ui/my-avatar-editor.tsx` держат ту же форму своими классами, иначе фото на
время загрузки круглое, а после — квадратное. Осознанное исключение — карточка в ленте дней
рождения: там `rounded-none`, фото во всю ширину карточки.

**Выпадающий список выбирает направление по своей высоте, а внутри диалога — по его краю**
(2026-09-06, `shared/ui/searchable-select.tsx`). Было: одна константа `PANEL_ESTIMATED_HEIGHT = 280`
на все случаи, а внутри диалога панель вообще всегда рисовалась вниз (`absolute mt-1`). У подвала
таблицы с пагинацией это выглядело поломкой: список «Показывать по» раскрывался за нижний край
диалога и висел на затемнённом фоне.

- **Высота считается по вариантам** (`estimatePanelHeight`): пункт 36px, вторая строка с подсказкой
  +16px, поле поиска 37px, ограничение списком 240px. Четырём пунктам нужно ~150px, а не 280 — и
  решение о направлении наконец соответствует тому, что реально нарисуется.
- **Границы — окно, а внутри диалога сам диалог** (`[data-slot="dialog-content"]`). Исключение:
  если в диалоге тесно с обеих сторон (< 160px), границей снова становится окно — показать три
  строки хуже, чем выйти за рамку.
- **Список ужимается по месту** — `maxHeight` ставится на `<ul>` вместо прежнего `max-h-60`.
- В диалоге панель по-прежнему без портала (там ловушка фокуса Radix), но теперь получает
  `bottom-full`/`top-full` по расчёту.

**Видимость своего Instagram — переключателем в карточке профиля, не в модалке** (2026-09-06,
решение пользователя). `features/edit-my-profile/ui/instagram-visibility-switch.tsx`, стоит в
`ProfileCard` под сеткой полей; форма правки этого поля больше не отправляет вовсе — источник один.

- **Сохраняется сразу**, отдельным PATCH `{ showsInstagram }`, без «Сохранить».
- **Пока запрос в пути, показывается выбранное значение** (`update.variables`), иначе переключатель
  отскакивает назад до ответа сервера и читается как сломанный. Отказ возвращает сохранённое
  значение и печатает ошибку рядом — молчаливый откат человек принял бы за успех.
- **«Мой профиль» добавлен в сайдбар** (`/profile`, иконка UserRound, без права): раньше туда вело
  только меню под аватаркой в шапке.

---

**Локализация: русский + кыргызский** (2026-09-06, начата). Решение пользователя: два языка с
переключателем, охват — веб и Telegram-бот; печатная форма резюме и отчёты остаются на русском
(пользователь их не отметил). Перевод делаю я, вычитка — за носителем.

- **Инструмент — i18next + react-i18next** (вернули: он уже жил здесь до `fbeea17`). Каталоги
  лежат в бандле (`shared/i18n/locales/{ru,ky}.json`), а не грузятся по сети: их два.
  Research — `.claude/research/kyrgyz-localization.md`.
- **Язык хранится в двух местах намеренно.** `localStorage` отвечает за первый кадр (профиль
  приезжает запросом, а меню нужно раньше), `account.language` — за бота: адресат бота это
  карточка, а не логин, логина у сотрудника может не быть. Переключение пишет в оба.
  Локальный выбор главнее серверного; из карточки язык берётся только там, где выбора ещё не делали.
- **Месяцы и дни недели — из `Intl`, а не списком в коде** (`monthNames`, `weekdayNamesShort`).
  Две таблицы по двенадцать строк разъехались бы. Кыргызский ICU даёт «Январь…» (заимствования,
  как и принято в официальных текстах КР) и свои дни недели («шейш.», «жек.»).
- **`vitest.setup.ts` поднимает i18n на весь прогон** — компоненты в тестах рендерятся без точки
  входа, и `t()` без инициализации отдаёт ключи. Язык там русский: ожидания тестов написаны на нём.
- **Тест `locales.test.ts` держит каталоги в согласии**: недостающие ключи, осиротевшие ключи и
  непереведённые значения. У последней проверки есть явный список заимствований
  (`SAME_IN_BOTH_LANGUAGES` — «Мониторинг», «Календарь»), иначе она ловила бы их каждый раз.
- **Фронт переведён целиком** — 785 ключей в каталоге. Исключение одно: печатная форма резюме
  (`cv-print-view`) осталась на русском, она в охват не входила.
- **Бэкенд: системные тексты бота и Mini App** — `common/i18n/attendance.ky.ts` плюс
  `attendanceTexts(language)`. Русский набор остался там, где лежал (`attendance/attendance.texts.ts`):
  на него ссылаются каталог рассылок и тесты. Язык берётся из карточки: бот знает только telegram-id,
  поэтому связь «чат → карточка → язык» живёт в `AttendanceFollowupService.textsForTelegramUser`.
- **Редактируемые рассылки остались одноязычными намеренно.** Тексты напоминаний (`mail.checkin`,
  `mail.kpd` и прочие) админ правит в интерфейсе — это данные в БД, а не строки в коде. Сделать их
  двуязычными значит завести второе поле текста и второй редактор; это отдельная задача, и её никто
  не ставил.

---

**Откомандирование сотрудников** (2026-09-06, ветка `feature/secondment`). У сотрудника есть родное
подразделение (`pssiName`) и, когда он откомандирован, принимающее (`secondedTo`) со сроками
(`secondedFrom`, `secondedUntil`). План и ревью — `.claude/plans/current-plan.md`,
`.claude/reviews/code-2026-09-06_21-30-00_secondment-iter1.md`, research — `.claude/research/secondment.md`.

- **Правило живёт в одном месте** — `backend/src/accounts/lib/secondment.ts`,
  `effectiveSubdivision(account, onDate)`. Через него проходят семь мест: график смены и флаг
  опоздания, напоминания о приходе и уходе, ночное автозакрытие, лента и сводка КПД, CSV-выгрузка,
  аудитория рассылки.
- **Дата передаётся аргументом, а не берётся внутри.** У смены она своя (`workDate`), у сводки —
  конец месяца, у фильтров — сегодня. Перевод, оформленный днём, не переписывает график уже
  открытой смены.
- **Возврат автоматический, по дате.** Ночного сценария, «возвращающего» людей, нет намеренно:
  упавший сценарий оставил бы половину организации в чужом районе, и заметили бы не сразу.
- **У правила два двойника, и это неизбежно.** Автозакрытие и подбор аудитории рассылки фильтруют в
  SQL — для них `secondment.sql.ts`. Их согласие с чистой функцией проверяет
  `secondment.sql.spec.ts` против настоящего PostgreSQL (`control_like_test`), как
  `shift.repository.spec.ts`.
- **Дни рождения и календарь — единственное исключение**: там человек виден коллегам обоих
  подразделений, чтобы не выпасть из родного коллектива на полгода.
- **Справочнику сроки не отдаются.** `directory()` возвращает уже посчитанное `secondedTo`, поэтому
  у календаря своя функция `relatedSubdivisionsOf(pssiName, secondedTo)`: считать по срокам, которых
  в справочнике нет, значит всегда получать «не откомандирован» — на этом ревью и поймало баг.
- **Даты — строками ISO**, как `birthDate`: колонка `date` вернулась бы объектом `Date` и разошлась
  бы со всеми остальными датами приложения.
- **Проверка целостности — по итоговому состоянию карточки** (`secondmentProblem` в сервисе), а не
  декоратором DTO: частичный `PATCH` присылает одно поле, и судить о нём можно лишь вместе с
  сохранённым. Клиентское зеркало правила — `entities/account/lib/secondment.ts`, одно на обе формы.
- **Строки интерфейса здесь русские литералы**: ветка отведена от `main`, где локализации ещё нет.
  При слиянии `feature/kyrgyz-localization` их нужно перевести вместе с оставшимися.

---

**Учёт присутствия заменён ежедневным КПД** (2026-09-09, ветка `feature/kpd-only`). Решение
пользователя: отметок прихода и ухода больше нет — ни селфи, ни геопозиции, ни времени. От рабочего
дня остаётся текст, и модуль `attendance` стал модулем `kpd`.

- **Таблица `shift` → `daily_report`**, от неё остались `accountId`, `workDate`, `report`,
  `reportFormat`, `createdAt`, `editedByAdmin`. Отсутствие строки и есть «КПД не сдан»: `report`
  объявлен NOT NULL, пустой строки не бывает. Строки без отчёта миграция удалила — они означали
  «отметился, но не написал», а без времён от них ничего не оставалось.
- **Времена, координаты, IP и пути к кадрам удалены необратимо.** `down` восстанавливает структуру,
  но не данные — так честнее, чем создавать видимость отката. Файлы кадров база не знает: их
  удаление — работа развёртывания.
- **Пометка «правил администратор» пережила отмену учёта** и переехала из массива `flags` в колонку
  `editedByAdmin`: она про сам КПД, а не про присутствие. Остальные флаги (опоздание, чужой IP,
  автозакрытие) описывали приход и ушли вместе с ним.
- **Писать и править можно за любой прошедший день**, за будущий — нельзя. Запись идёт
  `INSERT ... ON CONFLICT DO UPDATE` по `one_report_per_day`, а не чтением с последующей записью.
- **Напоминание одно**, в конце рабочего дня (`mail.kpd`, умолчание 17:30 вместо прежних 09:00),
  время правится в разделе «Рассылки». Рассылки `mail.checkin` и `mail.workday_end` удалены вместе с
  подписками. В выходные напоминание не уходит.
- **Графики смен (`shift_schedule`) удалены целиком** вместе с тайлом на «Конфигурации»: они задавали
  время напоминаний и границу опоздания, а теперь время одно и лежит в расписании рассылок.
- **Права `attendance.*` переименованы в `kpd.*`** — миграция правит строки в `role_permission`
  UPDATE'ом, иначе роли молча потеряли бы доступ к разделу.
- **Переменная `ATTENDANCE_MINIAPP_URL` стала `KPD_MINIAPP_URL`**, а `OFFICE_IP`, `WORKDAY_START`,
  `WORKDAY_END`, `AUTO_CLOSE_HOURS`, `ATTENDANCE_PHOTO_DIR` не нужны вовсе. На проде `.env` не в git —
  переименовать руками до деплоя, иначе бот не поставит кнопку меню.
- **Mini App переписан на TanStack Query.** Первая версия держала состояние в `useState` и меняла его
  из эффекта — линтер справедливо назвал это каскадом перерисовок. Провайдер Query оборачивает и
  маршрут `/kpd`, так что запрос там уместен так же, как на остальных страницах.

---

**Оргструктура: дерево подчинённости, метрики задач, оповещение** (2026-09-14, ветка
`feature/org-tree`). Главное, что выяснилось на исследовании: иерархии в системе не было вообще — ни
`managerId`, ни `parentId`, ни отдельной таблицы. Задача оказалась не «показать то, что есть», а
«завести то, чего нет», и это переопределило весь план.

- **Связь хранится на аккаунте, а не на пользователе** (первая версия — `account.managerId`,
  self-FK `ON DELETE SET NULL`; 2026-09-17 заменена на должности, см. ниже). Задачи ссылаются на
  `user`, аккаунты на `user` не ссылаются вовсе — их связывает совпадение логина (`JOIN "user" u ON
  u."username" = COALESCE(a."telegramUsername", a."username")`), приём взят из `KpdActivityService`.
  Иерархия — кадровый атрибут, и место ей рядом с должностью и подразделением.
- **Иерархия — по должностям, а не по людям** (2026-09-17, по замечанию владельца: «если поменяется
  наш руководитель, все мы сиротами останемся?»). `account.managerId` убран; вместо него таблица
  `org_position` (`title` + `pssiName`, уникальная пара; `parentId` self-FK `SET NULL`) и
  `account.positionId` (FK `SET NULL`). Подчиняется должность должности, человек лишь занимает место:
  сменился начальник — подчинённые остались под той же должностью, вакантное место видно в дереве
  пунктиром. Это стандартная «position management» из HRIS (обоснование —
  `.claude/research/org-positions-hierarchy.md`). Источник правды по названию по-прежнему текст
  `account.position` + `pssiName`: на каждой записи карточки `AccountsService` через
  `org/position-resolver.ts` находит-или-создаёт узел (гонку двух одинаковых INSERT ловит
  уникальность, 23505 → повторный поиск). Кадровик правит только структуру: подчинение
  (`PATCH /org/positions/:id/parent`), вакантные должности (`POST /org/positions`, `DELETE` — только
  пустой и без подчинённых, иначе 409), список сотрудников без должности (`GET /org/unplaced`) с
  отсылкой в карточку. Оповещение осталось человеку (`POST /org/holders/:accountId/nudge`),
  «выше ли» считается по цепочке должностей; коллеги на одной должности друг другу не начальники.
  Метрики — по должности (задачи всех, кто на ней и под ней). Ветка не влита, поэтому миграция
  `AddAccountManager` не дополнена, а **заменена** `CreateOrgPositions` (бэкфилл узлов из
  `position`/`pssiName` действующих карточек); на демо-стенде `managerId` снесён руками, старая
  строка миграции удалена, а `org_position.parentId` проставлен SQL-ом — из `managerId` его вывести
  нельзя, эти связи были про людей.
- **Карточка — человек, узел — должность** (2026-09-17, после показа: «почему объединил сотрудников
  в одну карточку? давай отдельно каждого», затем «ноды шире, но ниже; должность или подразделение
  как legend у fieldset»). Узел рисуется рамкой с подписью на кромке — слева название должности,
  справа подразделение и счётчик подчинённых должностей, — а внутри по строке на человека: своё
  фото, имя, меню и справка по наведению/касанию. Вакансия — пунктирная рамка со строкой
  «Вакантно». Ширина 320 px (`md:w-80`), метрики одной строкой (значок, цифры, полоса, процент) —
  карточка стала вдвое ниже. Метрики с сервера теперь по каждому человеку (`holders[]` вместо
  `own`; логин через LEFT JOIN, чтобы человек без логина получил нули, а не пропал): на общей
  должности у каждого своя полоса под именем, направление — в отчёркнутом подвале. Действия
  получили `holderId`: с ним пункт в меню строки этого человека, без него — в меню каждой строки
  (действие над должностью). Первая попытка — общая карточка со списком имён — отвергнута
  владельцем, стопка отдельных карточек с подписью сверху отброшена мной: линия от вышестоящей
  приходила в зазор между карточками.
- **Правки после показа рамок** (2026-09-17): рамка карточки — та же, что у окна полотна (1 px
  `--border`, без тени и `ring`; статус меняет только цвет); в подписи на кромке — одно название
  должности, подразделение ушло в справку (рядом «Заместитель директ…» резалось); «Свои задачи» в
  справке не показываются при 0 из 0. **Границы панорамы — до середины окна**: край дерева может
  дойти до центра экрана (директор в центре при прокрутке влево до упора, дальняя колонка — вправо),
  прежнее «края не заходят внутрь окна» владельцу было тесно.
- **Второй показ рамок** (2026-09-17): «нет рамки» — `border-border` на `bg-card` в тёмной теме
  не читался; карточка теперь на фоне страницы (`bg-background`), рамка — единственная граница,
  ровно как у окна полотна. Подразделение вернулось в подпись справа (владелец спросил, куда делось
  ПССИ), карточка расширена до 416 px, чтобы длинные названия поместились рядом. **«Рёбра криво»
  — схлопывание поля**: `mt-2.5` под подпись на кромке схлопывалось наружу `.org-tree-node`,
  раскладка мерила карточку без него, ветка стояла на 10 px ниже расчёта, линии приходили мимо
  середин; теперь это `pt-2` обёртки — измеряется вместе с карточкой. **Панорама — до середины
  крайней КАРТОЧКИ**, а не края дерева: раскладка отдаёт половины крайних карточек (`inset`),
  `keepInView` учитывает их с масштабом.
- **Пункт меню всплывает в карточку** (нашлось только в браузере): меню действий и диалог
  подтверждения — порталы Radix, в DOM лежат в `<body>`, но в дереве React остаются детьми карточки.
  Нажатие по пункту (`div[role=menuitem]`, не `button`) доходило до `onClick` карточки и
  переключало ветку заодно с действием. Теперь карточка игнорирует всё, чего нет в её собственном
  DOM (`currentTarget.contains(target)`); регрессионный тест с `createPortal` в
  `org-tree.test.tsx`.
- **Циклы ловит СУБД, а не код**: все обходы — `WITH RECURSIVE ... CYCLE col SET flag USING path`
  (PostgreSQL 14+, у нас 17). Испорченные данные не подвешивают запрос, а помечают строку. Проверено
  вживую: в тестовую базу заведено кольцо, запрос вернулся.
- **Метрик две, и обе честные**: `own` (свои задачи) и `subtree` (сам и все под ним), один
  рекурсивный CTE на весь запрос — никакого N+1. «Выполнено» = статус `Принято`, как в КПД, иначе
  цифры в двух разделах разошлись бы.
- **Cooldown оповещений — таблица `org_nudge`**, она же журнал. Без Redis и очередей: их в проекте
  нет, а заводить инфраструктуру ради счётчика пар «кто кому» — плохой обмен. Строка пишется только
  после успешной отправки, иначе неудача блокировала бы повтор.
- **Порядок отказов в оповещении важен и зафиксирован тестами**: нет карточки отправителя → нет
  получателя → не предок (суперюзер проходит) → бот не настроен (503) → Telegram не привязан (422) →
  рано (429 с `nextAllowedAt`). Каждый следующий ответ дороже предыдущего в диагностике.
- **Telegram вживую не проверен**: в этой среде нет токена бота. Успешная отправка и живой 429
  покрыты четырнадцатью юнит-тестами `org-nudge.service.spec.ts`, но не браузером.
- **Дерево на фронте — не React Flow.** Разметка остаётся деревом (`ul` / `li`, роли WAI-ARIA),
  связи — рамки на псевдоэлементах, узлы не перетаскиваются: графовый редактор со своими узлами и
  фокусом заменил бы дерево с ролями на набор прямоугольников. Пять примитивов (popover, hover-card,
  alert-dialog, progress, toast) собраны из зонтика `radix-ui`, который уже в lock-файле, — ноль
  новых зависимостей. **А вот d3 в проект вошёл** (правка после третьего показа): места карточек
  считает `d3-hierarchy`, полотно двигает `d3-zoom` (плюс `d3-selection` и три `@types` —
  в сборку типы не попадают). Рисует по-прежнему вёрстка: d3 отвечает только за арифметику мест и
  за разбор жестов. Запрет на d3 из первой постановки задачи **снят владельцем** 2026-09-14 вместе с
  требованием согласовывать каждую зависимость — «используй всё, что считаешь нужным». Выдирать d3
  обратно не надо; обоснование выбора — `.claude/research/org-tree-tidy-layout-zoom.md`.
- **Дерево растёт вбок, а не вниз** (правка после первого показа). Пирамида умножает ширину на число
  детей на каждом уровне и перестаёт помещаться на третьем; горизонталь добавляет одну колонку
  постоянной ширины.
- **Родитель по центру детей, и при раскрытии с места не сходит** (правки после второго и третьего
  показов). Владелец хочет классическую схему: между двумя детьми — посередине, при трёх — вровень со
  средним, дети расходятся от его линии вверх и вниз. Первая попытка «не двигать родителя» была
  выравниванием по верху (ветка росла вниз) — отвергнута: «дети должны выходить из центра, а не
  вниз». Правильное решение — центрирование плюс **удержание**: холст полотна сдвигается на сдвиг
  середины нажатой карточки тем же переходом, каким едут карточки, — в сумме она стоит в каждом кадре.
  Держится только узел, нажатый человеком (`api.lastToggled`), — подгрузка корней и раскрытие по
  умолчанию раскладываются от верха; после структурного изменения якорь живёт ещё 1,5 с, чтобы
  поймать приезд метрик детей. Держать надо середину, а не верх карточки: скелетон загрузки на миг
  растит карточку, и верх с серединой расходятся на 18 px.
- **Полотно двигает трансформация, а не прокрутка** (переделка после третьего показа). Окно
  (`overflow: clip`, высоту меряет `use-panel-height.ts`) ловит жесты, холст внутри едет и
  масштабируется `transform` (`use-tree-zoom.ts` на `d3-zoom`). Прокрутка не годилась: удержание
  узла требует запаса, страница в 900 px при дереве в 400 px прокручиваться не может вовсе — узел
  уезжал на 106 px. Колесо — панорама, Ctrl/⌘+колесо и щипок — масштаб, перетаскивание — панорама,
  кнопки −/+/1:1/«вписать». Масштаб 25–200 %, и дерево нельзя увести из окна целиком (`keepInView`).
  На телефоне полотна нет: список с отступом, там родитель над детьми и держать нечего.
- **Линии рисует уровень, длины даёт раскладка.** Уровень стоит у правого края карточки родителя на
  её середине; размах вертикали (`--org-fan`) и расстояние до неё (`--org-reach`) приходят из
  `use-tree-layout.ts`, а отрезок к карточке ребёнка рисуется на самой карточке
  (`.org-tree-node::before`) — ради телефона, где карточка стоит сверху ветки.
- **Демо-дерево живёт в докере `nod-pg-test`** (порт 55432, БД `control_like`; бэкенд поднят с
  `PORT=8010` и переменными окружения, `backend/.env` нет). 23 аккаунта `demo.*`, пароль у всех
  `Test2026!`, директор — ПИН `10101198000011`. С 2026-09-17 дерево — 15 должностей: Директор →
  Зам по кадрам (→ Менеджер по обучению → Тренер; Специалист по подбору; Делопроизводитель) и Зам по
  операциям (→ Начальник ПССИ Бишкек → Специалист; Старший специалист Нарын → Специалист, Инспектор;
  Старший специалист Ош → Специалист, Инспектор). Четыре уровня, на «Специалистах» по 2–3 человека.
  Справочник `config_option` дополнен подразделениями и должностями из этих узлов (для диалога
  «Добавить должность»); `launch.json` в `.claude/` поднимает оба сервера с нужными переменными. Задачи — сентябрь
  2026, у четверых задач нет вовсе (карточка без метрик, 60 px против 94) — это нарочно, для
  проверки смешанных высот. Пороги: Эргешова 0 из 5, Сулайманов 6 из 6.
- **FLIP выкинут вместе с прокруткой.** Перестроения идут чаще, чем длится переезд (раскрыл → через
  100 мс приехали метрики детей → раскладка сменилась снова), и FLIP ловил недоигранную
  трансформацию как место назначения — узлы дёргались на 12–24 px вбок. Теперь место пишется
  переменными `--org-x` / `--org-y`, а едет `transition: translate`: прерванный переход CSS
  продолжает с той точки, где его застали. Размеры для раскладки берутся из `offsetWidth/Height`
  (без трансформаций), высоты сторожит `ResizeObserver`.
- **Метрики мониторинга не моргают при раскрытии**: ключ запроса включает набор id, и без
  `placeholderData` каждое первое раскрытие стирало прогресс у всего дерева на время ответа (карточки
  94 → 60 px и обратно). Прежний ответ держится только в пределах того же месяца — цифры августа под
  заголовком «Сентябрь» были бы ложью.
- **Справка о человеке — одна, по наведению и по фокусу, на весь узел** (`HoverCard` из `radix-ui`).
  Раньше было две: по ховеру на имя и по клику на карточку в онбординге. Триггер Radix зовёт
  `preventDefault()` на `touchstart`, а React вешает его как passive — вызов холостой, в консоли
  телефона на каждое касание «Unable to preventDefault inside passive event listener» (известный
  radix-ui/primitives#2278). Клики от этого не страдают; на касание карточка получает фокус, и
  справка открывается — это и есть путь для телефона. `Tooltip` не подошёл: на касании он не
  открывается вовсе. Живьём с пальцем не проверено.
- **`event.preventDefault()` в `onSelect` пункта Radix-меню не откладывает закрытие, а отменяет
  его.** Пункт оставался висеть под открывшимся диалогом и обнаруживался на экране, когда диалог
  закрывали. Нашлось только в браузере — ни типы, ни тесты этого не видят.
- **Контролируемому диалогу и поповеру Radix возвращает фокус в никуда**: возвращает он его на
  триггер, а триггера у них нет. Общий `shared/ui/return-focus.ts` запоминает, откуда ушли; в меню
  фокус переводится на кнопку действий ещё до открытия диалога, потому что сам пункт исчезнет.
- **`ZoomTransform.toString()` — формат SVG, а не CSS**: `translate(69,24)` без единиц. CSS такую
  запись молча отбрасывает, и холст стоит на месте, хотя библиотека уверена, что подвинулся. Час
  ушёл на поиски, потому что ошибки нет нигде — ни в консоли, ни в типах. Своя `cssTransform()`.
- **Полотно подключается в `useLayoutEffect`, а не в `useEffect`.** Раскладка в своём
  `useLayoutEffect` сразу ставит первый вид, а `useEffect` полотна к тому времени ещё не отработал:
  `behavior.current` был `null`, и самая первая установка трансформации тихо терялась — холст
  оставался без `transform` вовсе. Эффекты идут в порядке вызова хуков, полотно вызвано раньше
  раскладки.
- **Фокус доводится по нарисованной матрице, а не по конечной.** Обработчик мерил карточку посреди
  перехода, а сдвиг считал от конечной трансформации: при быстром ходе стрелками узел не доезжал.
  Теперь экранный прямоугольник переводится обратно в координаты дерева через
  `DOMMatrixReadOnly(...).inverse()` от того, что нарисовано сейчас.
- **Набор действий полотна собран `useState(() => ...)`, а не `useMemo`.** Компилятор React
  справедливо отказывается сохранять мемоизацию, чьё тело читает `ref.current`
  (`react-hooks/preserve-manual-memoization`), а вынести тело в функцию-фабрику и передать ей ссылки
  нельзя — это уже `react-hooks/refs` «Cannot access refs during render». Набор обязан быть
  стабильным: он стоит в зависимостях раскладки.
- **Нажатие по карточке целиком раскрывает узел** (правка после четвёртого показа) — то же, что
  Enter: действие страницы, а без него раскрытие. Нажатия по кнопкам и ссылкам внутри карточки до
  неё не доходят, иначе кнопка раскрытия сработала бы дважды и тем закрыла ветку обратно. Курсор
  решает CSS по `data-clickable`: класс Tailwind проигрывает по весу селектора «руке» полотна.
  Стрелка раскрытия после этого убрана совсем (правка там же): осталась плашка с числом
  подчинённых — счётчик, а не кнопка. Свёрнутый узел держит её заполненной, раскрытый — контуром;
  состояние читалке сообщает `aria-expanded` на самом узле, а число сказано словами для чтения с
  экрана — «3» на слух ничего не значит.
- **Память раскладки привязана к самому дереву.** Страница держит заглушку, пока дерево не пришло, и
  возвращается уже с новым холстом в начале координат, а `previous.current` — обычная ссылка, она
  остаётся. Раскладка сочла бы это продолжением и вместо первого показа поставила бы холсту то, что
  он якобы уже имел, — то есть ничего.
- **Холст рисуется сразу же, как подключается полотно, и без перехода.** Трансформацию библиотека
  держит на окне и при повторном подключении сохраняет, а со стиля холста её снимает очистка. Без
  этой строки дерево на первом же движении выезжало бы из угла — например, когда окно переходит
  порог в 768 px и список сменяется полотном.
- **Холст выносится из потока только на полотне.** Правило `position: absolute` стояло без привязки
  к раскладке, и в списке на телефоне дерево вылезало за правый край экрана (415 px в окне 343 px),
  а окно оставалось нулевой высоты.
- **`lucide-react` больше не отдаёт иконки брендов** — `Instagram` из пакета убран. В проекте вместо
  него давно `AtSign`, Telegram — `Send`.
- **Колесо снимает переход само, иначе панорама идёт ступеньками.** Обработчик начала жеста
  отличает жест человека от программной установки по исходному событию, а у `translateBy` его нет —
  для библиотеки колесо выглядит программным вызовом. Класс перехода оставался с прошлой раскладки,
  и каждый щелчок колеса ехал свои 260 мс: вместо панорамы получались ступеньки. Перетаскивание этим
  не страдало — там событие настоящее.
- **Границы панорамы — по краям дерева, а не «хоть что-то в окне».** Прежнее правило оставляло в
  окне 96 px дерева, то есть позволяло уехать почти в пустоту; полос прокрутки у полотна нет, и
  возвращаться оттуда нечем. Теперь дерево больше окна — края не заходят внутрь, дерево меньше окна —
  остаётся в нём целиком. Библиотека на нашем месте ставила бы меньшее дерево по центру
  (`d3-zoom` `constrain`), здесь оно только прижимается к ближайшей границе: центрирование двигало бы
  дерево само по себе, в том числе узел, который движение обязано держать на месте.
- **Скрытая панель браузера останавливает время документа.** `document.visibilityState` —
  `hidden`, `document.timeline.currentTime` не растёт, и все переходы с анимациями стоят на нулевом
  кадре: холст показывает единичную матрицу вместо своей трансформации, каждый уровень — свои
  стартовые `-12px` из `org-branch-in`. Замеры `getBoundingClientRect` в таком окне врут, и на них
  легко придумать несуществующий баг раскладки (придумал, час потерял). Перед замером положений —
  `for (const a of el.getAnimations()) a.finish()`, иначе меряется первый кадр, а не результат.
- **Ссылки в справке — `https://www.instagram.com/{handle}/` и `https://t.me/{handle}`**
  (`shared/lib/instagram.ts`, `telegram.ts`, компоненты в `shared/ui/handle-links.tsx`).
- **Не ставить `telegramUsername` логин-аккаунту ради теста.** Аккаунт связан с `user` по имени:
  `loginUsernameOf(a) = telegramUsername ?? username`. Проставил `asylttnn` директору — сессия стала
  показывать чужое имя, а строка роли пропала. Колонку вернул в `NULL`.
- **Дерево на всех трёх видах начинается свёрнутым** (правка после четвёртого показа): раскрытое
  целиком, оно с первого экрана заваливает сорока незнакомыми именами. Для этого у
  `defaultExpanded` появилось значение `'none'`. У КПД раскрытие управляемое, и
  `defaultExpanded` там не работает вовсе — свернули его собственным правилом: открыто только то,
  что открыл человек. Заодно это и меньше запросов: пустое множество раскрытых значит пустой список
  запросов за уровнями.
- **Телефон и Telegram показывались только в онбординге.** Слот `renderExtraDetails` был подключён
  к одному виду из трёх, хотя кадровику контакты нужнее всех. Общий `pages/org/ui/contact-lines.tsx`
  — во всех трёх. Строка Telegram появляется только при заполненном `account.telegramUsername`, а он
  в демо-данных пуст: просто проставить его нельзя, он же имя логина
  (`loginUsernameOf(a) = telegramUsername ?? username`) — в тестовой базе он проставлен вместе с
  переименованием `user.username`, как это и делает бот в проде.
- **Иерархию наполняет кадровик через вид «Кадры».** Готовый список обещан позже — когда придёт,
  завести отдельную миграцию данных. Миграция схемы не сеет ничего.
- **Вкладок на странице нет — вид выбирают списком в выезжающей панели** (`pages/org/ui/view-picker.tsx`
  на новом примитиве `shared/ui/sheet.tsx`, тот же Radix Dialog, что и у обычного диалога, только
  прижатый к краю). Три вкладки над одним и тем же деревом читались как три раздела, которых нет;
  панель спрашивает прямо — «что показать». Кнопка-открывашка живёт в `actions` у `PageContainer`
  и показывает текущий вид; при одном доступном виде её нет вовсе. Вид живёт в адресе как `?view=`,
  незнакомое или запрещённое значение — структура (ссылка может пережить снятое право).
- **«Мониторинг задач» переименован в «КПД»** (просьба владельца): раздел «Мониторинг» в меню уже
  занят Instagram, а считаются здесь ровно те задачи, что и в КПД — статус «Принято». Вместе с
  названием переехали файл (`monitor-tree.tsx` → `kpd-tree.tsx`), константа (`MONITOR_THRESHOLDS` →
  `KPD_THRESHOLDS`) и ключи перевода (`org.tabs.*` → `org.views.*`, `org.monitorTitle` →
  `org.kpdTitle`). По-кыргызски КПД — «ЭАК», как в меню.
- **Целое дерево не запрашивается на виде КПД:** `useOrgTree(enabled)` получил выключатель, как у
  соседнего `useOrgRoots`. Раньше страница держала все три вкладки в одном `Tabs` и тянула дерево
  всегда, хотя КПД грузит уровни сам.
- **Должность стала персональной: одно место — один человек** (2026-09-21, ветка не влита,
  по просьбе владельца «1 человек = 1 нода» и «не может быть, чтобы у одного человека было
  несколько непосредственных руководителей»). До этого «Специалист ПССИ Нарын» был одной
  должностью на троих, и единственная в демо развилка — «Старший специалист ПССИ Ош» на
  двоих с двумя подчинёнными должностями — означала ровно двух начальников у каждого
  подчинённого. Теперь троим специалистам отвечают три должности с одним названием.
  Страх владельца «уйдёт директор — все сиротами останемся» относился к `managerId` на
  человеке; здесь подчинение по-прежнему между должностями, а место — не человек: уволился
  (карточка удалена) — место осталось вакантным вместе с подчинёнными, пришёл новый с той же
  должностью в карточке — занял его. Что сделано и почему:
  - **Миграция `CreateOrgPositions` переписана на месте** (ветка не влита — по прецеденту
    `AddAccountManager`): без `UQ_org_position_unit_title`, бэкфилл — по месту на каждого
    сотрудника с должностью (номера мест берутся из последовательности в CTE, FK и индекс
    добавляются после бэкфилла), и **уникальный частичный индекс `UQ_account_position_holder`
    на `account(positionId)`** — правило «один человек» держит база, не код. На демо и в
    `control_like_test` старая миграция откачена руками (`DROP TABLE org_position`, строка из
    `migrations` удалена) и прогнана новая; демо-дерево пересобрано SQL-ом: подчинённые
    разделённой «Старший специалист Ош» отданы держателю с меньшим id (Абдуллаев), Кадырова
    осталась без подчинённых. Владелец на вопрос «кому отдать» не ответил — выбор мой,
    поправить можно в интерфейсе.
  - **Подбор места (`position-resolver.ts`) следует за НАЗВАНИЕМ, а не за человеком**: пара
    не менялась — карточка на своём месте; менялась — самое давнее свободное место с новой
    парой (`VACANT_POSITION_SQL`), иначе новое корнем. Прежнее место остаётся вакантным с
    подчинёнными. Переименовывать место вместе с человеком отвергнуто: повышенный до
    начальника должен занять вакантное место начальника с его людьми, а не превратить своё
    место в ещё одно «начальник» рядом. Цена — исправление опечатки в должности заводит
    новое место, старое остаётся вакантным, кадровик удаляет его руками.
  - **Гонка за одно свободное место** — вторая запись упирается в индекс; `AccountsService.
    saveOnPosition` отличает её по имени ограничения (`isSeatTaken`, только этот индекс —
    уникальность ПИНа не глотается) и подбирает место заново, один раз. Подбору сообщается
    место, которое карточка занимает В БАЗЕ (`held`), а не в памяти: в памяти после гонки
    лежит перехваченное.
  - **`includeInactive` убран**: выключенный сотрудник место не освобождает (после возвращения
    он должен оказаться на своём месте, и индекс не даст посадить второго), а спрятать его
    значило бы показать место вакантным, каким оно не является. Держатель показывается всегда,
    выключенный — приглушённым (`opacity-60`) с пометкой «выключен» в справке.
  - **DTO**: `holders: OrgHolder[]` → `holder: OrgHolder | null`; метрики `holders[]` →
    `own: TaskCount` (свои задачи держателя, нули у вакансии). Из ядра дерева ушли `holderId`
    у действий и `rate` из состояния узла — были нужны только стопке людей на одной должности.
  - **Вид «Кадры» убран**: структура одна на всех, а правка в ней — по праву `org.manage`
    (`structure-tree.tsx` вместо `hr-tree.tsx` + `onboarding-tree.tsx`). Кто именно может
    править — вопрос к ролям в БД, роли в коде не перечисляются. Ключи `org.views.hr*` и
    `addPosition.exists` удалены из обоих словарей; `org.inactive` добавлен.
  - **Линия связи теперь приходит точно в середину рамки.** Раньше место под подпись на
    кромке (`pt-2`) входило в бокс узла, и середина узла стояла на 4 px выше середины рамки —
    линии заходили чуть выше, чем ждёт глаз (владелец: «не везде такой сдвиг, вроде маленький,
    но напрягает»; с несколькими людьми на карточке сдвиг был больше). Теперь узел — это
    рамка, подпись выступает наружу, а её выступ пропускает просвет между соседями
    (`SPACING.sibling` 12 → 16, `group` 20 → 24, в списке `--org-row-gap` 0.5 → 1 rem плюс
    `padding-top` у корня).
  - **Карточка ужата** (владелец по скрину КПД: «давай уменьшим, а то как-то криво» — карточка
    416 px с полями не влезала третьим уровнем и резалась краем окна): ширина 416 → 352 px
    (`md:w-88`), поля `px-2 pt-3 pb-2` → `px-1.5 pt-2.5 pb-1.5`, строка человека `py-0.5`,
    коридор между уровнями `SPACING.column` 44 → 36. На 1440×900 три уровня стоят целиком.
  - **Кнопки страницы — в заголовке, одной строкой с выбором вида** (владелец: «почему кнопка
    выбора месяца ниже описания… сделай на уровне… не ломая на других страницах… сделай
    специальный пропс»). `PageContainer` не трогался: `OrgPage` собирает в его `actions`
    строку `MonthPicker` (только КПД) + «Добавить должность» (структура при `org.manage`) +
    `OrgViewPicker`, а состояние месяца и диалог `AddPositionDialog` живут на странице;
    `KpdTree` получает `month` пропсом, `StructureTree` кнопку и диалог добавления больше не
    держит (у него остались действия карточки, `ChangeParentDialog` и строка «без должности»).
    На телефоне `PageContainer` сам ставит `actions` под описание — как на всех страницах.
  - **Кнопка меню проявляется по наведению или фокусу** (`group/card` на элементе узла —
    фокус со стрелок приходит именно туда), остаётся при открытом меню и во время действия,
    на устройствах без наведения видна всегда (`[@media(hover:none)]`).
  - Границы панорамы «середина крайней карточки — до середины окна» проверены живьём на
    1440×900: влево до упора — директор в центре, вправо — дальняя колонка в центре, по
    вертикали так же.
  - **Раскрыл узел — дети в середине окна** (2026-09-22, владелец: «раскрываю Осмонову — и
    чтобы Саттаров и Молдокулова были в центре экрана»). `centerBranch` заменил `revealBranch`
    (тот двигал полотно минимально и только если ветка не влезала): середина столбца детей
    ставится в середину окна по обеим осям всегда, даже если дети и так были видны. Родителя на
    узком полотне (уже, чем родитель + коридор + полребёнка ≈ 564 px от левого отступа; на
    ноутбуке) это уводит за левый край — намеренно, середина отдана детям; вариант «держать
    родителя у отступа» отвергнут, потому что резал детей правым краем, то есть возвращал
    жалобу. Ставится в середину один раз — когда пришли собственные дети нажатого узла; на
    первом кадре (скелетон) и при последующих перестроениях в окне удержания (метрики детей)
    работает прежнее удержание нажатого узла, чтобы не дёргать полотно, которое человек мог уже
    потянуть. Сворачивание — по-прежнему удержание; после него мир сужается, и `keepInView`
    сам подтягивает колонку к середине. Тесты `use-tree-layout.test.ts` (7).
  - **Слияние с main 2026-09-23**: конфликтовали только дописанные хвосты — `kpdCard` в обоих
    словарях (main добавил `dialogHint`/`tooShort`, мы — блок `org`) и шапка `MEMORY.md`.
    Настоящий конфликт git не показал: из main приехала `AddSubmissionPasswordHash` с тем же
    числом `1787200000000`, что и у `CreateOrgPositions` — при равных timestamp порядок решает
    порядок загрузки файлов, а не дата. Своя сдвинута на `1787250000000` (между пришедшей и
    `CreateOrgNudge`, который ссылается на `org_position`), запись в локальных БД переименована
    руками, порядок проверен прогоном всех миграций на чистой базе.
  - **Первый прогон `jest` после новой миграции падает** (~20 тестов): `org.sql.spec.ts` и
    `secondment.sql.spec.ts` делят тестовую БД и обе зовут `runMigrations()` в `beforeAll`, а
    jest гоняет сьюты параллельно — гонка. Дальше миграция применена, и прогоны зелёные. Это
    не регресс ветки: лечится прогоном миграций до тестов либо `--runInBand`.
- **Список узлов КПД обходится от корней, а не собирается мешком.** Раньше `nodes` складывал корни и
  результаты всех живых запросов за детьми в одну `Map`. Свёрнутый директор уносил ветку с экрана,
  но запросы за его внуками оставались живы, и внуки оставались в списке — уже без родителей.
  `buildTree` считал их корнями и выстраивал в один плоский столбец рядом с директором («1 и 3+
  уровни становятся flat»). Теперь список — обход в ширину от корней через детей раскрытых узлов,
  недостижимое отбрасывается. Заодно раскрытие стало `Set` вместо карты переопределений: та на
  сворачивании писала `false` каждому узлу из `nodes`, то есть теряла раскрытие внуков. Тесты —
  `pages/org/ui/kpd-tree.test.tsx`, оба падают на версии до правки.

### Ревью ветки `feature/org-tree` (2026-09-23): 12 правок

Гонки закрыты транзакциями и замками — ни ацикличность дерева, ни пауза между оповещениями
ограничением базы не выражаются, держать их может только приложение:

- **Переподчинение** (`OrgService.setParent`) — проверка круга и запись в одной транзакции под
  `LOCK_ORG_TREE_SQL` (`pg_advisory_xact_lock`, один номер на все правки иерархии: круг может
  пройти через любые узлы, не только через правящиеся сейчас). Порознь два переподчинения,
  проверенные каждое по своей половине дерева, вместе замыкают кольцо — и обе ветки пропадают
  с экрана по `NOT isCycle`.
- **Удаление должности** (`OrgService.remove`) — `LOCK_POSITION_SQL` (`SELECT … FOR UPDATE`)
  конфликтует с `FOR KEY SHARE`, который берёт проверка внешнего ключа при посадке на место.
  Иначе сотрудник, севший между проверкой и удалением, молча слетал бы по `ON DELETE SET NULL`.
- **Оповещение** (`OrgNudgeService`) — место в журнале занимается ДО отправки, под
  `LOCK_NUDGE_PAIR_SQL` (замок на пару, а не на таблицу), неудачная доставка его освобождает.
- **Карточка + должность** (`AccountsService.placeAndSave`) — подбор места может ЗАВЕСТИ
  должность, поэтому подбор и запись карточки в одной транзакции: откат уносит должность с
  собой, иначе в дереве оставалась бы вакансия, которую никто не заводил.

Остальное:

- **`nodeIds`/`parentId` больше не дают 500**: `@IsInt` пропускает `1e20` (`Number.isInteger`
  истинно), а `::int` падает уже в драйвере. Границу держит `@Max(MAX_DB_INT)` на входе.
- **Сумма по поддереву считает РАЗЛИЧНЫЕ задачи** (`count(DISTINCT t."id")`): на один логин
  могут смотреть две карточки (`COALESCE(telegramUsername, username)`), и сложение собственных
  чисел должностей удваивало задачу. Проверено спекой против живого PostgreSQL: 8 вместо 5.
- **`positionKey` тримит и `pssiName`**: DTO у него пробелы срезает, а поле в карточке
  свободное — «ПССИ Ош » заводило рядом второй, неразличимый на глаз узел.
- **Обход КПД помечает посещённые**: кольцо в данных иначе гоняло очередь вечно, а защита
  `breakCycles` стоит дальше по конвейеру. Без отметки сьюта висит до таймаута.
- **Отказ действия узла логируется** (`use-org-tree.ts`): раньше `void run().finally()` без
  `catch` превращал упущенную ошибку в unhandled rejection и навсегда оставлял пункт с
  крутилкой. Через `Promise.resolve().then(...)` — чтобы синхронный бросок тоже стал отказом.

**`--org-panel-top` перемеряется по ПРЕДКАМ полотна, не по `body` и не по самому полотну.**
Первый вариант правки вешал `ResizeObserver` на `document.body` — и молчал: оболочка держит
`body` в `min-h-screen`, его размер не меняется никогда (проверено в браузере, ноль вызовов).
Само полотно от блока, вставленного над ним, тоже не меняет размера — только съезжает вниз.
Высоту набирает цепочка между полотном и оболочкой, поэтому наблюдают её целиком. Ради этого
элемент кладётся в состояние: наблюдателю нужен сам элемент, а не ссылка.

**Ловушка проверки в браузере:** пока панель предпросмотра скрыта, `document.hidden === true`,
`requestAnimationFrame` не идёт и `ResizeObserver` НИЧЕГО не доставляет — сломанный вариант
выглядит рабочим, рабочий сломанным. Перед проверкой всего, что висит на наблюдателях или на
кадрах, панель надо вывести вперёд (`tabs_select` + скриншот) и убедиться, что rAF идёт.

## 2026-09-28 — Чат кабинетов: срезы ① и ② (ветка feature/cabinet-chat)

- **Коммиты без пуша** по решению владельца: `7732a50` — срез ① без голосовых; от него
  `feature/cabinet-chat-voice` (`11c711e`) — MVP голосовых, вливается позже. Голосовые вырезаны из
  основной ветки по просьбе владельца («в целом не нужны»); в ветке голосовых своя миграция
  `AllowChatVoice` расширяет CHECK видов — базовая `CreateChat` голосовых не знает.
- **Адрес треда — номер кабинета** (`/chats/1` = кабинет № 1), просьба владельца. API остаётся на id,
  страница находит кабинет по номеру в списке тредов. Ссылки колокольчика хранят номер, поэтому
  `CabinetsService.update` переписывает их в той же транзакции при смене номера (иначе после обмена
  номерами уведомление вело бы в чужой тред).
- **Список тредов** — только с перепиской и открытый; поиск и «Новый чат» — по всем кабинетам.
- **Задачи в треде**: задача и карточка пишутся одной транзакцией (`TasksService.insert(manager, …)`).
  Задачи шлют события (`task.status_changed/updated/removed`), чат их слушает — прямой импорт
  замкнул бы круг. У `chat_message.taskId` НЕТ внешнего ключа: удалённая задача оставляет номер,
  по нему карточки находятся и показывают «задача удалена» (номера задач не повторяются).
- **Баг «пустое голосовое»** был шире голосовых: обработка медиа грузила вложение до отправки и
  потом делала `save()` целиком, затирая `messageId`. Любое видео, отправленное во время
  перекодирования, отвязывалось так же. Теперь обработка пишет только поля файла.
- **`roomWith` сначала читает**: INSERT … orIgnore на каждый запрос истории жёг sequence и писал WAL.
  И копия объекта во `values()`: TypeORM дописывает в него id/createdAt, и findOneOrFail по нему
  не находил строку (микросекунды createdAt).
- **Фокус после «Ответить»/«Изменить» в меню сообщения**: Radix держит ловушку фокуса, пока меню
  открыто, и возвращает фокус на кнопку при закрытии — действие запускается в `onCloseAutoFocus`.
- **Dev-стенд**: `nest start --watch` после промежуточной сборки с ошибкой может не перевыпустить
  файл (tsbuildinfo считает его готовым) — `rm dist/*.tsbuildinfo` и рестарт backend. SQL-спеки
  (`org.sql`, `secondment.sql`) гонять с DB_* стенда (127.0.0.1:55432) и `--runInBand`.
- **Демо-вход**: 8 сотрудников рассажены по кабинетам 1/3/7а/10/12 в `scripts/dev-seed-cabinets.sql`
  (настоящие ПИНы, дата рождения и фиктивный чат с ботом — иначе мастер первого входа).
- **Прочитано = человек у окна** (просьба владельца 28.09): вкладка видна, окно в фокусе и была
  активность за 15 с (`shared/lib/attention.ts`, `useAttention`). Только тогда тред отмечает
  прочтение (сразу, пауза 250 мс лишь склеивает серию) и сообщает серверу «смотрю в тред» — в фоне,
  без фокуса или в простое сервер снова шлёт тост/колокольчик. `scroll` активностью НЕ считается:
  ленту прокручивает и само приложение при новом сообщении, и простой превращался в чтение.
- **Красная вспышка бейджа** была от двух перезапросов списка тредов до отметки прочтения: на
  новое сообщение и на событие «прочитано» от самого отправителя. Теперь в читаемом треде список
  обновляется локально (`showInRoomList`) и сверяется через 1,5 с; чужое прочтение меняет только
  `peerReadSeq` на месте, перезапрос — лишь на своё.
- **Цвета имён и кабинетов**: 8 мягких оттенков `--name-1…8` (oklch, WCAG ≥ 5:1 в обеих темах) +
  `-inverse` для своего пузыря (`bg-primary`). Цвет по id человека/кабинета (`nameColor`); ради этого
  в цитате и «переслано от» появился `authorId`.

## 2026-09-28 — Чат: файлы без дублей, сжатие, плеер, просмотрщик, меню и ссылки

Просьба владельца: место на диске ограничено — сжимать на бэке (разжимает клиент); пересылка
не копирует файл; один и тот же файл (побайтно после очистки метаданных и сжатия) не хранится
дважды; видео и фото — библиотеками; меню по правому клику; ссылки в тексте. Исследование —
`.claude/research/chat-media-storage.md`.

- **Три слоя вместо одного `chat_attachment`** (правка незапушенной `CreateChat`, dev-база
  пересоздана): `chat_file` — готовый файл, UNIQUE `(kind, sha256)` итоговых байтов;
  `chat_attachment` — загрузка (кто, имя, `sourceSha256`, `boundAt`), ссылается на файл;
  `chat_message_attachment` — вложение в сообщении. Пересылка пишет только ссылки. Удаление
  сообщения снимает его ссылки; загрузки и файлы без ссылок убирает почасовая уборка.
- **MinIO дедупа не даёт** — он в приложении: хэш исходника (тот же файл второй раз не
  обрабатывается — видео не перекодируется) и хэш результата (тот же снимок с другими EXIF сходится
  в один файл: sharp даёт побайтно одинаковый WebP, это закреплено тестом).
- **Гонка «уборка ↔ привязка»**: привязка обновляет `chat_file.linkedAt` в своей транзакции,
  уборка удаляет только файлы без ссылок, не привязанные больше часа, и повторяет условия в самом
  DELETE. Объекты нового файла — под его id (`chat/files/<id>/…`), не под хэшем: удаление старого
  файла не заденет новый с тем же содержимым. Черновой объект загрузки — `chat/uploads/<id>`.
- **Сжатие** (проверено вживую): фото → WebP ≤ 2560, без EXIF (7.6 МБ → 1.8 МБ); видео → H.264
  CRF 25 ≤ 1080p ≤ 30 к/с, без метаданных (4K60 21.5 МБ → 1080p 0.8 МБ), экономное H.264 только
  перепаковывается; документы → Brotli, если ужимается ≥ 10 %, отдаются с `Content-Encoding: br`
  (без `br` в Accept-Encoding сервер разжимает сам). Документ теперь тоже «обрабатывается», и
  карточка файла до готовности показывает «Обрабатывается…», а не ссылку.
- **Плеер — Media Chrome 4.19** (не Vidstack: latest 0.6 под React 18; не Video.js 10: RC).
  Подписи — `addTranslation` из наших каталогов (`chat.player.*`), язык — атрибут `lang`.
  Одиночное видео играет в пузыре; из альбома — в просмотрщике.
- **Просмотрщик — yet-another-react-lightbox 3.32** (зум, счётчик, скачивание, подпись; видео —
  свой тип слайда с плеером чата). **Ловушка**: YARL рисует соседние слайды заранее, и видео с
  автозапуском играло за кадром — поэтому `VideoPlayer` получает `active` (слайд на экране) и
  встаёт на паузу при перелистывании.
- **Контекстное меню** — Radix ContextMenu на строке сообщения, пункты общие с «⋯»
  (`message-actions-menu.tsx`); плюс «Копировать ссылку» на ссылке и «Скопировать выделенное».
- **Ссылки** — linkifyjs `find` (+ своя разрезка в 20 строк), только http(s) и mailto.
- **Автомод Claude 28.09 весь день отвечал «no verdict»**: работа шла в Accept edits, команды —
  через один скрипт в песочнице сессии с «always allow».

## 2026-09-28 — Срез ③: уведомления Chrome (Web Push) и Telegram-дайджест

Исследование — `.claude/research/web-push-digest.md`.

- **Правило доставки в одном месте** (`NotificationsService.push`): смотрит в тред — ничего; вкладка
  на экране — сокет (тост); ни одной на экране — ещё Web Push во все подписанные браузеры; не в сети —
  ещё `tgDigestDueAt` через `CHAT_TG_DIGEST_DELAY_MIN`. Назначенная задача в дайджест не идёт — её
  исполнитель получает в Telegram сразу. Тост и уведомление браузера вместе не приходят.
- **Web Push** (`web-push` 3.6.7): подписка принимается только на домены push-сервисов (иначе SSRF —
  сервер сам шлёт запросы на адрес подписки); 404/410 удаляют подписку; `topic` = тред, недоставленное
  заменяется. Отписка — `POST /push/subscriptions/unsubscribe` (адрес подписки не в URL). VAPID-тройка
  задаётся целиком или никак (частичная — ошибка запуска); без неё переключателя на сайте нет.
- **Подписка — браузера, не человека**: выход из аккаунта отписывает браузер у push-сервиса; при входе
  подписка переотправляется и привязывается к вошедшему.
- **Дайджест** (`ChatDigestService`, раз в минуту): одним UPDATE … RETURNING помечает строки
  отправленными — не больше одного раза; у вернувшихся в сеть срок снимается; одно сообщение на
  человека со всеми тредами и задачами. Проверено вживую: строка ушла через тестового бота, Telegram
  ответил «chat not found» (у демо фиктивные чаты), строка помечена.
- **Проверка пуша без браузера**: `web-push` всегда ходит по https (http-приёмник даёт EPROTO) —
  приёмник на https с самоподписанным сертификатом + `NODE_EXTRA_CA_CERTS` у процесса-отправителя,
  расшифровка `http_ece` ключом подписки. Встроенный браузер Claude уведомления запрещает сам
  (`permission: denied`) — включение переключателя в живом Chrome требует нажатия человека в запросе
  разрешения.
- `CHAT_TG_DIGEST_DELAY_MIN` читает `NotificationsConfig` (было в `ChatConfig`); общий разбор чисел
  из окружения — `common/env.ts` (`positiveIntEnv`). VAPID стенда — в `docker-compose.dev.yml`.

## 2026-09-29 — Срез ④: Mini App чата в Telegram

- **Вход**: `POST /api/chat-app/session` — подпись `initData` (общий `checkInitData` с КПД) → та же кука
  `access_token`, но JWT со `scope: 'chat'` на 12 ч. Кука, а не Bearer: `<img>`, `<video>` и сокет
  заголовков не шлют. На https кука Mini App `SameSite=None; Partitioned` (в Telegram Web приложение во
  фрейме), на http-стенде — Lax. Общие опции — `auth/session-cookie.ts`.
- **`TokenScopeGuard`** (глобальный): токен «только чат» проходит лишь на `@ChatScope()` — чат, загрузки,
  `GET /accounts/:id/avatar`, `PATCH /tasks/:id` (статус из карточки). Проверено вживую: `/chat/*` 200,
  `/accounts`, `/tasks`, `/notifications`, `/push`, `/auth/me` — 403; поддельная подпись — 401.
- **Фронтенд**: `chat-app.html` + `src/app/chat-app.tsx` — MemoryRouter (у WebView нет адресной строки),
  `?peer=<номер>` открывает тред, кнопка «Назад» Telegram возвращает к списку, тема из
  `colorScheme`, язык из карточки. Страница чатов и карточка задачи узнают «поверхность» через
  `ChatSurfaceContext` (в Telegram — весь экран и без ссылки на страницу задачи). Типы Telegram
  WebApp переехали в `shared/lib/telegram-web-app.ts` (КПД пользуется ими же).
- **Бот**: `/chat` — inline-кнопка `web_app` (кнопка меню остаётся за КПД); «Открыть» под
  уведомлением о задаче и в дайджесте — `web_app` на нужный тред, если задан `CHAT_MINIAPP_URL`, иначе
  страница сайта (https). `TelegramButton` — `{ url }` или `{ webApp }`.
- **Проверка без Telegram**: SDK берёт подпись из `#tgWebAppData=…` адреса — подписанный тестовым ботом
  initData (скрипт в контейнере, токен не печатается) открывает Mini App во встроенном браузере. Команду
  `/chat` вживую не проверить: нужен настоящий аккаунт Telegram у тестового бота.
- **Ловушка dev-браузера**: на localhost сессия Mini App (Lax) перезаписывает куку сайта в том же
  браузере — после проверки Mini App сайт в этой вкладке отвечает 403 до повторного входа. В Telegram
  хранилище своё, конфликта нет.

## 2026-09-29 — Лента на virtua, «Кто прочитал» выпадашкой, вкладка «Задачи», тосты сверху

- **Лента треда — `virtua` (`Virtualizer`)** вместо `@tanstack/react-virtual` (удалён). Замер на треде в
  3000 сообщений (каб. 1 ↔ каб. 3, оставлен владельцем для ручной проверки): на старой ленте каждая
  подгрузка прошлого сдвигала экран на 32 px (спиннер в потоке) и на кадр теряла строку под глазами
  (поправка `scrollTop` раньше перерисовки). Теперь `shift` на рендер подгрузки держит экран от низа —
  0 px, 0 кадров; спиннер поверх ленты. В DOM 11–16 строк при сотнях загруженных, прод-сборка — 60 fps.
- **Правила ленты** (`widgets/chat-thread/ui/transcript.tsx`): «у низа» — по настоящей раскладке
  (`scrollHeight − scrollTop − clientHeight`), не по оценкам виртуализатора; первый показ скрыт и
  прижимается к низу каждый кадр, пока высота не устоится (карточки задач выше оценки выталкивали
  последнее сообщение на 883 px); `ResizeObserver` на ленте и её рамке держит низ, когда догружаются
  фото, растёт поле ввода, открывается клавиатура. Переход к сообщению центрует по номеру каждый кадр
  до устойчивого места и 1,5 с не догружает прошлое (страница сверху сдвигала номера посреди прокрутки).
- **shadcn `message-scroller` отвергнут**: он не виртуализирует — все сообщения в DOM, браузер лишь не
  рисует невидимые (`content-visibility`). `message`/`bubble` — обёртки со стилями, пузыри не меняли.
- **Потеря сообщения при открытии треда**: событие сокета, пришедшее, пока грузится первая страница,
  раньше выбрасывалось, а страница могла быть снята с базы до него. TanStack не отменяет первую загрузку
  без данных (`cancelRefetch` работает только при данных), поэтому `upsertMessage` ждёт, когда страница
  ляжет в кэш (`QueryCache.subscribe`), и дописывает сообщение — без второго запроса.
- **«Кто прочитал»** — `features/message-readers/ReadersPopover` у галочек (и из меню, после его
  закрытия — иначе возврат фокуса закрыл бы выпадашку). Время — `whenLabel`: «сегодня, 14:05», «вчера»,
  «в четверг» (6 дней), «неделю назад» (до 14 дней), дальше дата; дни — по календарю Бишкека; точная
  дата — в `title`.
- **Вкладка «Задачи»** в «Сведениях»: `GET /api/chat/rooms/:peer/tasks` — каждая задача один раз по
  последней карточке, удалённые (нет строки `task`) не показываются. Карточку рисует тред (слот
  `renderTask`): в ней кнопки статусов из фичи, а виджет «Сведения» фичи с задачами не знает. Статус
  обновляется вживую — любое событие сообщения вида `task` сбрасывает запрос вкладки.
- **Шторка «Сведений»**: её ширину задают правила стороны `data-[side=right]:w-3/4 max-w-sm` из `Sheet`,
  прежний `w-full sm:max-w-md` их не перебивал — на телефоне было 3/4 экрана. Теперь весь экран на
  телефоне и `max-w-md` на компьютере; кыргызские названия вкладок на телефоне листаются.
- **Тосты сверху** (`shared/ui/toast.tsx`), свежий — у края. **Поле ввода** — shadcn `input-group`
  (скрепка, текст, отправка в одной рамке; `field-sizing: content` — растёт по тексту, где браузер
  умеет). CLI shadcn в этом репо не понимает алиасы (кладёт в `frontend/@/…` и ставит npm-пакет `cn`) —
  компоненты переносить в `src/shared/ui` руками, `cn` удалять.
- **Встроенный браузер** в фоне: `visibilityState: hidden`, 0 кадров — `virtua` не меряет строки (они
  `visibility: hidden`), тост не показывается. Живую проверку ленты тогда гонять headless Chromium
  (скрипт Playwright, `chromium_headless_shell-1243` из кэша).
- **Стрелка «к списку» в треде** — не ссылка, а шаг по истории (`entities/chat/lib/navigation.ts`,
  просьба владельца 29.09): ссылка каждый раз добавляла запись, и системное «назад» возвращало в тред.
  Список и «Новый чат» открывают тред с `state: { fromChatList: true }` → стрелка делает `navigate(-1)`;
  без него (уведомление, страница задачи, прямой адрес) — `replace` на `/chats`. Кнопка «Назад»
  Telegram в Mini App — тот же `useBackToChatList`.
- **Плеер видео — тема Minimal из player.style** (`@player.style/minimal`, официальные темы Mux для
  Media Chrome) вместо своей панели. Своя панель прятала лишнее по ширине окна (`max-sm:hidden`), а
  вертикальное видео в пузыре — 180 px на широком экране: всё оставалось на панели, перемотка сжималась
  в ноль, кнопки наезжали. Тема раскладывает панель по ширине самого плеера (атрибуты `breakpointsm/md`
  у `media-controller`): узкий — пуск, перемотка, звук, полный экран; шире — время, громкость, PiP.
  Скорости воспроизведения в теме нет. Язык: `MediaController` темы в её shadow DOM, атрибут `lang` до
  него не дотянуть — `setLanguage` Media Chrome вызывается при смене языка интерфейса (язык у библиотеки
  один на страницу). После удаления зависимости vite в контейнере держит её в кэше оптимизатора
  (ENOENT) — лечится рестартом `nod-frontend-1`.

## 2026-09-29 — Меню сообщения, выбор, пересылка пачкой, вставка и сжатие картинок

- **Меню сообщения** мельче общих меню (`MENU_CONTENT/MENU_ITEM` в `message-actions-menu.tsx`). «Кто прочитал»
  — подменю при наведении (`ContextMenuSub`/`DropdownMenuSub` добавлены в `shared/ui`), число читателей
  грузится при открытии меню; выпадашка у галочек осталась. Правый клик по плитке/файлу знает вложение по
  `data-attachment-id`: «Копировать фото» (WebP → PNG в `ClipboardItem`, обещанием — Safari пишет в буфер
  только в пределах клика), «Переслать это фото/видео/файл» — если вложений в сообщении больше одного.
- **Выбор сообщений**: «Выбрать» в меню → кружки слева (кнопка поверх строки — клик по фото/ссылке в выборе не
  открывает их), панель вместо поля ввода: «Копировать» (одно — как есть, несколько — «Имя · каб. N, дата
  время» над текстом, `selectionText`) и «Переслать». Сняли последнее — выбор закончился; Esc — тоже.
- **Пересылка одна на всё**: `POST /api/chat/messages/forward {messageIds, parts?, peerCabinetIds,
  comment?}` вместо `/messages/:id/forward`. Сообщения одного треда, в его порядке, в каждый тред одной
  транзакцией (источники под `pessimistic_read`). `parts: [{messageId, attachmentIds}]` (было
  `attachmentIds` только для одного сообщения, заменено 29.09) — часть альбома: новое сообщение без
  подписи и без карточки задачи, вид по вложениям; вложение сверяется по связи с этим сообщением — та же
  загрузка лежит и в пересланных копиях. Комментарий — обычное сообщение сразу под пересланными в
  той же транзакции. Один получатель — диалог открывает его тред.
- **Вставка файла** работает, где бы ни был фокус в треде (слушатель `paste` на документе; своё поле ввода и
  другие поля — мимо). Перетаскивание было и раньше.
- **Сжатие картинок**: клиент (`compressImageForChat` в `shared/lib/image.ts`, рядом с аватарным) — PNG/JPEG/BMP
  больше 1 МБ или 2560 px → WebP 0,9 ≤ 2560 px (Safari: JPEG на белом, прозрачное — остаётся PNG), берётся
  только если меньше; APNG/GIF/WebP как есть; не прочитал — уходит исходник, и сервер объясняет ошибку.
  Сервер: PNG хранится без потерь, пока сжатие с потерями не вдвое меньше — из буфера любое фото приходит PNG.
- **«В сети» убрано** из шапки треда и «Сведений» по просьбе владельца. Вместо него (выбор владельца) в
  шапке — кто сидит в кабинете собеседника: «А. М. Осмонова, Б. Сталбеков», трое по имени, остальные «+N»,
  пусто — «в кабинете никого нет»; пока печатают — «печатает…». Сокращение — `shortPersonName`
  (`shared/lib/person-name.ts`: фамилия + инициалы, «уулу/кызы» инициалом не становятся). Присутствие
  по-прежнему приходит сокетом (стор `usePresenceStore` живёт), сервер им решает доставку.
- **Стенд**: после промежуточной сборки с ошибкой nest watch держит старый `dist` — новый маршрут отвечал 404.
  Лечение прежнее: `rm dist/*.tsbuildinfo` в `nod-backend-1` и его рестарт.
- **Команды бота из кода** (`telegram/bot-commands.ts`, `setMyCommands` на старте, личка, ru общий + ky для
  приложения на кыргызском): `/chat`, `/day`, `/newpassword`, `/link`. Раньше список команд у тестового бота
  был пуст: без `KPD_MINIAPP_URL` бот ставит вместо кнопки КПД «список команд», а он пустой — Telegram не
  показывал ни «Меню», ни кнопку. Итог по договорённости с владельцем: КПД — кнопка меню (Mini App), чат —
  `/chat` (+ «Открыть» под уведомлениями). На локальном стенде Mini App не откроются без публичного https
  (`KPD_MINIAPP_URL`, `CHAT_MINIAPP_URL` не заданы) — нужен туннель или проверка на проде.
- **Токен тестового бота в контейнере** — только в `/app/.env` (в окружение не проброшен): скрипты читают его
  `require('dotenv').config({ path: '/app/.env' })` внутри `nod-backend-1` и не печатают.

## 2026-09-29 — Серии в ленте: аватар у последнего сообщения, липкий к низу

- **Строка `virtua` — серия целиком** (`widgets/chat-thread/lib/series.ts` → `groupTranscript`): сообщения
  одного автора подряд, пауза < 5 мин, один день по Бишкеку; плашка дня и «Новые» всегда открывают строку.
  Иначе аватар не может ехать по серии: `sticky` не выходит за своего родителя, а родитель у каждого
  сообщения свой. Потолок серии — 30 сообщений (`SERIES_MAX_MESSAGES`): строка рисуется целиком.
- **Аватар** — в колонке `absolute top-2 bottom-0` во всю высоту серии, сам `sticky bottom-2` (полоса `h-2`
  под лентой): у последнего сообщения, а пока конец серии ниже экрана — у низа ленты, выше первого
  сообщения не уходит. Колонка `pointer-events-none` (в выборе клик доходит до кружка), в режиме выбора
  сдвигается вместе с `pl-9`. Аватары с обеих сторон — и свой кабинет, и я (просьба владельца 29.09).
- **Скругление** (как в Telegram, решение владельца 29.09): серия склеена у стенки — со стороны аватара
  углы `rounded-*-sm`, кроме верхнего у первого сообщения; свободная сторона всегда `rounded-2xl`, иначе
  длинный пузырь над коротким упирался бы в него острым углом. Подпись — у первого; над своей серией —
  «Вы» (`chat.you`): справа рядом стоят и коллеги по кабинету, без подписи не видно границы.
- **Прочитанным считается видимое**: `reportVisible` берёт строку у нижнего края и внутри неё последнее
  сообщение, чей верх выше края (`[data-seq]`), — иначе высокая серия отмечалась бы целиком. Переход к
  сообщению: сначала `scrollToIndex` серии, потом каждый кадр доводит саму строку до центра по DOM, пока
  она не встанет или лента не упрётся в край.
- **Скрытая панель браузера** рисует кадр примерно раз в полсекунды — `requestAnimationFrame`-циклы не
  доходят. Прогонять кадры снимками экрана (`screenshot` со `scale: 0.1` — каждый снимок рисует кадр).
- **Выбор протяжкой** (`lib/drag-select.ts`, просьба владельца 29.09): протяжка мышью внутри одного
  сообщения — обычное выделение текста (копировать кусочек); как только курсор ушёл в другое сообщение —
  выделение гасится (`removeAllRanges` на каждом шаге + `user-select: none` на ленте до отпускания) и
  включается выбор с кружками: от первого сообщения до того, что под курсором, плюс выбранное раньше.
  Курсор за лентой — берётся крайняя строка, у края лента прокручивается. Щелчок после отпускания
  глотается (снял бы отметку или открыл фото). Не трогает: касания, плеер, поля, полосу прокрутки.
- **Выбор отдельных фото из альбома** (`lib/selection.ts`, просьба владельца 29.09): выбор — карта
  `id сообщения → null (целиком) | Set id вложений`. Правый клик по фото/файлу в альбоме или пачке —
  «Выбрать это фото/видео/файл» рядом с обычным «Выбрать». В выборе у каждого фото и файла свой кружок
  поверх кружка строки (z-20 над z-10); у строки «частично» (`aria-checked="mixed"`, минус), щелчок по нему —
  альбом целиком; отметили все фото по одному — снова целиком. Счёт — по фото, чтобы не прыгал. Только
  `media`/`file` с несколькими вложениями: у задачи вложения — приложение к карточке. Копирование частичного
  альбома — без подписи, как уйдёт при пересылке.
- **Полоса выбора лежит поверх поля ввода** (`absolute inset-0`), поле под ней `invisible` + `inert`:
  раньше поле размонтировалось — блок прыгал на 10 px, и набранный черновик пропадал.
- **Демо-аватары на стенде** (не в сиде): фото с pravatar.cc в `account.avatar` у demo.bish2, demo.clerk,
  demo.director, demo.training. В треде каб. 1 ↔ 12 остались тестовые «Проверка прочтения: A/B» от
  Жээнбековой (seq 56, 57).

## Техдолг: файлы в Postgres (`bytea`) — отложено владельцем 29.09

- В базе, а не в MinIO: `account.avatar`, фото и документы анкет (`cv_application`, `cv_document`), чек и QR
  сбора (`fund_contribution`, `fund_setting`), превью постов (`monitored_post`). Заведено 21.07 (36a0a76), до
  появления MinIO. Главная беда аватаров — один размер (JPEG до 1024 px) на значок 32 px и каждый показ через
  Node и Postgres; кэш — сутки, без ETag.
- План, когда дойдёт: ключ в MinIO через `StorageService`, при загрузке `sharp` → 64/256/1024 WebP, адрес с
  версией `?v=<hash>` и `immutable`. Перенос прода в два релиза: ① новые колонки ключей, запись — в MinIO,
  чтение — ключ, иначе `bytea`; догонка — идемпотентная команда пачками `WHERE avatar IS NOT NULL AND ключ IS
  NULL` (ручная задача в GitLab CI, перезапуск продолжает с места); сверка: строк с байтами без ключа — 0,
  каждый ключ отвечает на HEAD. ② после бэкапа миграция удаляет `bytea` и двойное чтение, затем `VACUUM FULL`
  таблицы — место после DROP COLUMN само не вернётся. До ② байты целы, откат возможен на любом шаге.

## 2026-09-29 — Общее вместо точечного (просьба владельца)

- **Подпись кабинета** — только `cabinetLabel(t, cabinet)` из `entities/cabinet`: помощник был, но все 15 мест
  собирали `t('cabinets.label', …)` сами. **Поиск и порядок кабинетов** — `searchCabinets(list, query)` (номер или
  название, без регистра; по номеру через `byCabinetNumber`) — «Новый чат» и «Переслать в…».
- **Отметка выбора** — `shared/ui/check-mark.tsx`: `CheckMark` (`checked: boolean | 'mixed'`, `shape`, `onMedia`)
  и `CheckOverlay` (кнопка на всю карточку; положение кружка и слой — `className`). `AttachmentPick` в
  entities/chat — тонкая обёртка с подписью и слоем z-20; строка выбора — z-10; квадрат — в «Переслать в…».
- **Копирование** — `useCopyText()` из shared/ui: меню сообщения раньше глушило отказ буфера молча. Ключ ошибки
  `common.copyFailed` (был `chat.selection.copyFailed`). Встроенный браузер отказывает в записи в буфер
  («Write permission denied») — живьём видна только ветка ошибки; успех — тестами хука.
- **Тесты**: `chatMessage`/`chatAttachment` из `entities/chat/lib/test-fixtures` вместо шести копий фабрики,
  `stubFetchJson` в `shared/lib/test-utils`. Бэкенд: `AttachmentIdList({ min })` в `chat/dto/chat.inputs.ts` —
  один набор валидаторов списка загрузок на три DTO (тест DTO — `chat.inputs.spec.ts`).
- Не объединено (вне изменённых файлов): три кнопки «Скопировать» с надписью «Скопировано» (submit-account,
  subscribe-reminder, monitoring-post) — свой одинаковый таймер; ~60 тестов со своей подменой `fetch`.
- **Esc в треде** снимает выбор, только если нажатие не забрал слой поверх (Radix, закрываясь, вызывает
  `preventDefault`). Проверка «открыто ли окно пересылки» не годилась: React успевает применить закрытие и
  переподписать обработчик раньше, чем то же нажатие всплывёт до `window`.

---

## 2026-09-29 — Один Mini App: КПД + задания + чаты (ветка feature/unified-miniapp от feature/cabinet-chat)

**Решения владельца.** Кнопка меню бота — «Открыть» (ky «Ачуу») вместо «Написать КПД»; в Mini App три пункта —
КПД, задания, чаты; задания — смотреть, статус, комментарии (ставить — на сайте); история КПД — по месяцам, как
«Мой КПД» на сайте.

- **Вход** — `POST /api/miniapp/session` (`auth/miniapp-session.*`, был `chat/chat-app.*`): initData → кука
  scope `miniapp` на 12 ч. Карточка — `AccountsService.findActiveByTelegramChatId` (только живые; две живые на
  один чат — отказ), логин — `loginUsernameOf`. Кабинет для входа НЕ нужен (раньше чат-вход отказывал без него).
- **Scope** `chat` → `miniapp`, `@ChatScope` → `@MiniAppScope`; открыты `/kpd/me/**` (класс целиком), задания:
  список, карточка, PATCH, комментарии (GET/POST/DELETE); `POST /tasks` и `DELETE /tasks/:id` — только сайт.
  `JwtStrategy` отвечает 401 на незнакомый scope: иначе старый `chat`-токен стал бы токеном сайта.
- **Удалено**: `KpdController` (`/api/kpd/{state,report}`), `InitDataGuard`, `KpdConfig`, `pages/kpd`,
  `kpd.html`, `chat-app.html`, `KpdService.resolveAccount`, тексты `NOT_LINKED`/`SIGNATURE_REJECTED`, ключи
  `kpd.*` и `chat.telegram.*` фронта. `init-data.util` переехал в `auth/`.
- **Env**: один `MINIAPP_URL` (`https://<домен>/app`) вместо `KPD_MINIAPP_URL` и `CHAT_MINIAPP_URL`. На проде
  задать до выкатки, иначе кнопки меню не будет (раскатка при старте поставит commands).
- **Ссылки внутрь** — `MiniAppConfig.link(path)` → `?to=<путь сайта>`; пути `/kpd`, `/kpd/today`,
  `/kpd/ГГГГ-ММ-ДД`, `/tasks[/id]`, `/chats[/номер]` (регулярка — зеркало `START_PATH` фронта). Чужой путь — null,
  кнопка ведёт на сайт. Уведомление о задаче теперь открывает саму задачу (было — тред).
- **Бот**: `/day` и `/chat` — inline-кнопки web_app. Кнопка reply-клавиатуры (как было у `/day`) запускает Mini App
  БЕЗ initData — так устроен Telegram (core.telegram.org/bots/webapps); старые такие кнопки остались у людей в
  чатах и ведут на `/kpd`, nginx отдаёт туда `app.html`, приложение просит открыть через «Открыть».
- **Фронт**: `app.html` → `app/miniapp.tsx` (MemoryRouter, `?to=`, тема, язык из сессии); экраны `pages/miniapp`;
  чаты — та же `pages/chats`. «Назад» Telegram считает глубину переходов (`useNavigationType`): MemoryRouter
  позиции в истории не отдаёт, `navigate(-1)` с первого экрана молча ничего не делает — тогда на уровень выше.
- **КПД**: одна форма `features/write-kpd/KpdDayForm` на Главной, в «Моём КПД» и в Mini App (две копии слиты);
  запросы дней/дня — в `entities/kpd` (`pages/activity/api/my-kpd-api.ts` удалён). Mini App теперь с редактором
  (раньше textarea): сегодняшний КПД, написанный на сайте документом, старое поле показывало сырым JSON.
  Сохранение — срок 15 с (`AbortSignal.timeout` в `myKpdApi.save`), обрыв и 5xx — своими словами (ru/ky).
- **Решение от 23.09 сохранено**: после сохранения в Mini App — экран «КПД сохранён» на весь экран; за сегодня
  приложение закрывается само через 1,5 с (клиент не закрыл — «Дополнить КПД» / «На главный экран»); за прошедший
  день — без закрытия, «К списку дней». Расписка в чат — только за сегодня и только из Mini App (`MyKpdController`
  смотрит `user.scope`).
- Пока есть несохранённый текст — `enableClosingConfirmation` (Telegram спросит перед закрытием).

## 2026-09-29 — Передумал отправлять файл: черновик удаляется сразу, а не через сутки

**Вопрос владельца:** «когда мы загружаем медиа, он сразу отправляется на сервер? а если я перехочу?»

- Качать при выборе — осталось (отправка мгновенная; сжатие и перекодирование тоже сразу). Дыры были в
  докачанных: крестик убирал плашку только в браузере, уход из треда — тоже; черновик и сжатая копия жили в
  MinIO до суточной уборки. Видно было в базе: 6 брошенных черновиков директора от проверок за день.
- `entities/chat/lib/use-pending-uploads.ts`: черновики в ref (`ServerDraft`: id, complete, held, controller).
  Крестик по докачанному — `DELETE /chat/uploads/:id`; размонтирование (уход из треда, закрытие диалога
  задачи) — то же для неотправленных; `pagehide` — `apiDeleteOnPageExit` (fetch с `keepalive`, DELETE — beacon
  умеет только POST) для докачанных и качающихся (id берётся из `uploadFile({ onStarted })`).
- Решения: НЕ отключение сокета (рвётся при сворачивании Telegram и смене сети — удалило бы файл, который
  человек сейчас отправит; черновики принадлежат человеку, а не вкладке); НЕ `visibilitychange` (то же).
  Суточная уборка — подстраховка: Mini App на iOS закрывается без `pagehide`.
- Гонки: убрали, пока сервер подтверждал загрузку (`complete` отмену не слушает) — после ответа проверяется
  `signal.aborted` и черновик удаляется; отправка — `hold(keys)` до запроса, `take` при успехе, `release` при
  ошибке: уход из треда посреди отправки не удаляет файлы из-под сообщения. `close()` диалога задачи после
  отправки больше не шлёт DELETE по отправленным (они уже `take`).
- Проверено вживую (сайт, каб. 1 ↔ каб. 3): крестик → DELETE 204, строки нет; уход в «Задания» → строки нет;
  перезагрузка вкладки → строки нет (очистка эффектов при перезагрузке не выполняется — удалил keepalive);
  отправленный файл привязан и после ухода из треда на месте, 409 в логе нет.


## 2026-09-29 — Дев-база: демо-сотрудники заменены реальным штатом из xlsx

По просьбе владельца в локальную базу (`nod-postgres-1`, `control_like`) залит штат из
«0507.2026 база сотрудников.xlsx» (кыргызский) с переводом на русский. Код не менялся — только данные.

- **Демо удалены** как в интерфейсе: 23 карточки `demo.*` удалены, их логины погашены `disabledAt`
  (строки `user` остались — на них ссылаются задачи и чат), все места демо-дерева удалены.
  **Входа под `demo.director` больше нет; админ на деве — `bstalbekov`** (вход по номеру).
  `scripts/dev-seed-cabinets.sql` пересаживает демо-людей — теперь эти `UPDATE` ничего не делают.
- **516 карточек + 27 вакантных мест, 64 подразделения, одно дерево**: под директором только два зама
  (решение владельца 30.09). Кто что курирует, в файле нет — поделено поровну по людям: Аманов —
  исполнение (управление исполнения с отделами контроля, отдел обработки, ПССИ Ошской, Жалал-Абадской,
  Баткенской, Нарынской областей и г. Ош; 259 мест), Токтогонов — обеспечение (кадры, бухгалтерия,
  делопроизводство, международный, пресс-секретарь, завхоз, программист, правовой помощник, ПССИ Бишкека,
  Чуйской, Иссык-Кульской, Таласской; 281 место). Старшие ПССИ — прямо под замом; начальник управления →
  отдел контроля ЦА и областные отделы контроля; внутри подразделения начальник → остальные.
- **Заглушки**: Instagram-логин — транслит «фамилия.имя» (`shopokov.nursultan`, `x.uulu.y`), телефон
  `+996000000000` у всех, ПИНа нет — войти по ПИНу/номеру никто из них не может, пока не проставят.
- Названия: «ПССИ Ленинского района г. Бишкек», «ПССИ Кара-Суйского района Ошской области», ЦА —
  «Центральный аппарат» с отделом в должности («Главный специалист отдела управления персоналом»).
  Справочники `subdivision`/`position` пересобраны под штат (оставлены «Центральный аппарат», «Сотрудник»).
- Решения по спорным строкам файла (уволенные листы пропущены; «вакант»/пустая строка штатки —
  вакантное место; в декрете + и.о. — оба сотрудники; дубли людей — одна карточка) зафиксированы в
  скрипте-разборе. Дамп базы до заливки — в скретчпаде сессии (`control_like_before_import.dump`).
