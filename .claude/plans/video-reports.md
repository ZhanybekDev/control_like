# Plan: Видеоотчёты судисполнителей о выездах (пилот, локально)

**Goal:** судисполнитель сдаёт КПД видеоотчётами о выездах: на сайте записывает живое видео до 30 с с камеры, сервер сжимает его и впечатывает адрес, дело и время; руководство по правам ролей смотрит видео, закрывает дело и удаляет видео закрытых дел.

**Context:** решение владельца 2026-11-18: для судисполнителей видео заменяет текстовый КПД, цель 5 выездов → 5 видео в день; права смотреть/закрывать/удалять — настраиваемые через «Роли». Research — `.claude/research/video-reports.md`: запись сырого потока камеры + перекодирование и `drawtext` на сервере ffmpeg (уже в образе), без canvas-оверлея в браузере.

**Total estimate:** 5-7 часов, одна-две сессии Claude Code (выросло после ревью: вынос Range-отдачи и плеера, Mini App, CI-шаг).

**Решения, общие для фаз:**
- Судисполнитель — сотрудник, у которого `account.position` из списка `BAILIFF_POSITIONS = ['Сот аткаруучу', 'Улук сот аткаруучу', 'Сот аткаруучунун м.а.', 'Улук сот аткаруучу (м.а.)']` (сейчас 375 действующих). Функция `isBailiff(account)` в `backend/src/video-reports/bailiff.ts` — единственное место, где этот список живёт.
- Время записи фиксирует сервер: перед записью клиент получает **сессию записи** — `{ sessionId, accountId, caseNumber, startedAt, expiresAt }` (токен — `base64url(JSON).base64url(подпись)`: кириллица номера дела безопасна в сегменте пути), подписанные HMAC-SHA256 ключом, выведенным из `JWT_SECRET` с отдельной меткой назначения (`HMAC(JWT_SECRET, 'video-recording-session')`): формат токена не совпадает с JWT входа, и подписанное для одного назначения не принимается другим. Загрузка принимается только с действующей подписью, не позже `startedAt + 10 мин`, один раз (`sessionId` — уникальный индекс). Длительность ≤ 31 с, иначе 422 (меряется на перекодированном файле — см. `video-transcode.ts`). Это защищает от загрузки старого файла в интерфейсе и фиксирует серверное время старта; загрузку чужого файла вручную (curl в окне 10 минут) сессия не исключает — для пилота это принято, в интерфейсе выбора файла нет.
- Видео хранится в MinIO (`StorageService`), отдаётся бэкендом потоком с Range, без presigned-ссылок, `Cache-Control: private, no-store`. Отдача с Range сейчас — приватные методы `ChatUploadController` (`RANGE_FORMAT`, `FILE_CSP`, `stream` с обработкой `ERR_STREAM_PREMATURE_CLOSE`): выносятся в общий `backend/src/storage/send-object.ts`: `sendStoredObject(storage, key, contentType, request, response, cacheControl)` (Range, `Content-Type/Length/Range`, `ETag`, `Accept-Ranges`, `nosniff`, `FILE_CSP`, поток) и `pipeStoredBody(body, response, logger, label, { decompress? })` (тот же `stream`, им пользуется и `sendEncoded` чата). `Content-Disposition` с именем файла и Brotli-ветка остаются в чате — выносится только общее. Чат переводится на него без изменения поведения, оба новых контроллера видео пользуются им же — не копируем третий раз.
- Дневная цель — константа `DAILY_VIDEO_TARGET = 5` в `video-reports.constants.ts`, не литерал.
- **КПД сдан с первого видео дня** (ruling по ревью C10): текстовый КПД заменён видеоотчётом, а «сдан/не сдан» во всей механике КПД — бинарный признак дня; неполный день виден числом — сводка «Видеоотчёт о выездах: N из 5» в ленте КПД и прогресс в карточке. Считать день несданным до пятого видео значило бы показывать несданным реально отработанный день с 3–4 выездами.
- **Области — справочник `subdivision_region` как есть** (ruling C11): на стенде (копия прода) «Бишкек» в нём есть; миграцию справочника не делаем — справочник общий, а пилот локальный.
- **Удалять можно только видео закрытого дела** (ruling C12): так описал владелец — «когда дело полностью закрывается, видео мы потом вручную удаляем»; ограничение защищает от удаления видео по ещё идущему делу. Ошибочно закрытое дело открывается правом `manage`.
- **Дело проверяется до записи** (ruling C23, вариант «в»): номер дела передаётся в `startSession` (`POST /video-reports/me/sessions`, тело `{ caseNumber }`), нормализуется и проверяется на шаге 1 формы; закрытое дело → 409 `{ statusCode, code: 'CASE_CLOSED', message }` (по образцу `conflict()` в `submissions/submissions.service.ts`; коды `CASE_CLOSED` и `SESSION_USED` — экспортируемые константы `video-reports.constants.ts`, фронт сверяет с ними же строкой), интерфейс показывает «Дело закрыто — по нему видео не принимаются» (текст — ключом i18n по `hasConflictCode` из `shared/api/conflict-code.ts`, а не серверной строкой), камера не открывается. Нормализованный номер входит в подписанную сессию; на загрузке дело берётся **только из сессии** — поля `caseNumber` в multipart нет (лишнее поле → 400 по `forbidNonWhitelisted`), подменить дело после старта нельзя. Если дело закрыли между стартом и загрузкой (≤ 10 мин) — видео принимается, дело остаётся закрытым: гонка редкая, а терять снятый в поле ролик хуже.
- Работа в ветке `feature/video-reports` от свежего `main` (`.claude/rules/git-branch.md`); **в `main` не вливается** — push в `main` выкатывает прод, а это пилот только на локальном стенде.

---

## Phase 1: Запись и отправка видеоотчёта судисполнителем

**Estimate:** 3,5-4,5 часа

**What changes:**
- `backend/src/migrations/1794900000000-VideoReports.ts` — таблицы:
  - `video_case` (`id`, `number varchar(64)` UNIQUE — нормализованный: trim, схлопнутые пробелы, верхний регистр; `closedAt timestamptz null`, `closedBy varchar null`, `createdAt`);
  - `video_report` (`id uuid` — генерируется в коде (`randomUUID()`) до загрузки в MinIO, чтобы ключи объектов были известны до вставки строки; `accountId` → `account` ON DELETE CASCADE, `caseId` → `video_case` ON DELETE RESTRICT, `sessionId uuid` UNIQUE, `workDate date`, `startedAt timestamptz`, `region varchar(100)`, `locality varchar(150)`, `street varchar(200)`, `latitude double null`, `longitude double null`, `accuracyM int null` (с 2026-11-18 — `NOT NULL` отдельной миграцией `1795000000000-VideoReportPositionRequired`, план `video-visits-map.md`), `durationMs int`, `sizeBytes int`, `objectKey varchar null`, `posterKey varchar null`, `mediaDeletedAt timestamptz null`, `mediaDeletedBy varchar null`, `createdAt`), индекс `(accountId, workDate)`, индекс `(caseId)`. `down()` удаляет обе таблицы и индексы в обратном порядке (не пустой). Миграция прогоняется на локальном стенде (копия прода, `nod`, 55432) — см. MEMORY «Схема прода опережает main».
- `backend/src/video-reports/` — новый модуль:
  - `entities/video-case.entity.ts`, `entities/video-report.entity.ts`;
  - `bailiff.ts` — `BAILIFF_POSITIONS`, `isBailiff(account)`;
  - `recording-session.ts` — `issueSession(accountId, caseNumber, now)` → `{ token, startedAt, expiresInMs }`, `verifySession(token, accountId, now)` → `{ sessionId, caseNumber, startedAt }` (HMAC по всем полям, включая `caseNumber`, сравнение `timingSafeEqual`; срок; формат), чистые функции;
  - `case-number.ts` — `normalizeCaseNumber(raw)` (trim, схлопнутые пробелы, `toLocaleUpperCase('ru')`), чистая функция — одна для `startSession`, `submit` и фильтра `case=` админского списка;
  - `video-transcode.ts` — `makeReportVideo(inputPath, overlay: { lines: string[] }, outDir)`: `probe` входа → 422, если нет видеодорожки или если длительность известна и > 31 с (ранний отказ до перекодирования); ffmpeg с ограничением выхода `-t 32` (константа `MAX_ENCODE_SECONDS`) — WebM без длительности на 40 МБ при низком битрейте может идти минуты, и без `-t` процессор жёг бы перекодирование заведомо отвергаемого файла; ffmpeg: H.264 `-preset veryfast -crf 28 -maxrate 1200k -bufsize 2400k`, масштаб до 720 по длинной стороне, `-fpsmax 30`, AAC 64k моно, `+faststart`, `drawtext` (DejaVu Sans `/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf`, белый текст на полупрозрачной плашке внизу: адрес, «Дело №…», дата-время старта в `APP_TIME_ZONE`), постер JPEG на 0,5 с. **Текст оверлея — только через `textfile=<tmp>/overlay.txt:expansion=none`**, а не `text=…` в строке фильтра: адрес и номер дела — пользовательский ввод, и `:` `'` `\` `,` `;` `%{…}` в нём ломали бы или расширяли фильтрграф (вплоть до `movie=` с чтением файлов сервера). Строка фильтра собирается только из констант и серверных путей. Строки переносятся на сервере по `OVERLAY_MAX_CHARS` (под ширину портретного 405×720), размер шрифта — от высоты кадра (`fontsize=h/30`). **Окончательная проверка длительности** — на перекодированном MP4 (`probe(out)`): WebM из Chrome MediaRecorder пишется без длительности в заголовке, и `probe(input).durationMs` там `null`; выход > 31 с (то есть упёрся в `-t 32`) или `null` — явный 422, не пропуск. Переиспользует `run`, `probe`, `UNTRUSTED_INPUT_OPTIONS` из `chat/media/ffmpeg.ts` и `WorkQueue(2)`; `WorkQueue.push` результата не возвращает, поэтому вызов оборачивается в `Promise`, который задача сама `resolve`/`reject` — ошибка ffmpeg доходит до запроса, а не теряется в очереди;
  - `video-reports.service.ts` — `startSession(account, caseNumber)`: не судисполнитель → 403; `normalizeCaseNumber`, пустой после нормализации → 422; `video_case` с этим номером закрыт (`closedAt IS NOT NULL`) → `ConflictException({ code: 'CASE_CLOSED', message })`; несуществующее дело — не ошибка (строка создаётся при загрузке, `startSession` в БД ничего не пишет). `submit(account, sessionToken, dto, file)`. Порядок: (1) проверка судисполнителя, подписи и срока сессии; номер дела — из сессии; закрытость дела на загрузке **не** проверяется (ruling C23); (2) быстрый 409 `{ code: 'SESSION_USED' }`, если `sessionId` уже есть в `video_report` (до тяжёлой работы; код отличает его от `CASE_CLOSED` в интерфейсе); (2а) с 2026-11-18 — нет координат → 422 `{ code: 'POSITION_REQUIRED' }` (план `video-visits-map.md`); (3) проверка `region` по `subdivision_region.name` (иначе 422); (4) буфер multer → временная папка (`mkdtemp`), перекодирование; (5) загрузка в MinIO `video-reports/{id}.mp4` и `.jpg`; (6) **одна транзакция**: блокировка строки сотрудника (`SELECT … FROM account WHERE id = $1 FOR UPDATE` — два параллельных видео не теряют друг друга в сводке), find-or-create `video_case` (`INSERT … ON CONFLICT (number) DO NOTHING` + select), вставка `video_report` (`workDate = workDateOf(startedAt)` из `kpd/work-date.ts` — день старта записи в `APP_TIME_ZONE`, а не день загрузки), пересчёт сводки из всех видео этого дня и `kpd.upsertVideoSummary(manager, …)`; (7) если транзакция упала (в т.ч. гонка по уникальному `sessionId` → 409) — `storage.deleteMany` обоих ключей и проброс исходной ошибки; временная папка удаляется в `finally`. `ownDay(accountId, day)` → `{ target: DAILY_VIDEO_TARGET, reports: [...] }`, `openOwnMedia(accountId, id, variant)`. Аккаунт в контроллере — через `KpdService.resolveAccountByLogin(user.username)`, как в `MyKpdController`;
  - `my-video-reports.controller.ts` — `POST /video-reports/me/sessions` (тело `StartSessionDto { caseNumber }`), `POST /video-reports/me/sessions/:token/video` (multipart: `file` + поля `region`, `locality`, `street`, `latitude`, `longitude`, `accuracyM` (по формату DTO необязательны, но с 2026-11-18 без них сервис отвечает 422 `POSITION_REQUIRED`) — **без `caseNumber`**, дело из сессии; `FileInterceptor('file', { limits: { fileSize: 40 МБ, files: 1 } })` — лимит в multer, чтобы большой поток обрывался при приёме, а не после буферизации; mime `video/*` — только первичный фильтр, решает проба ffmpeg), `GET /video-reports/me?day=`, `GET /video-reports/me/:id/:variant(video|poster)` (`ParseUUIDPipe`) — только свои, Range через `sendStoredObject`;
  - `dto/start-session.dto.ts` — `caseNumber`: строка, обязательна, `@MaxLength(64)` (длина колонки `video_case.number`);
  - `dto/submit-video-report.dto.ts` — `region`, `locality`, `street`, координаты (номера дела нет); class-validator: строки обязательны, длины по колонкам, координаты в диапазонах; `latitude/longitude/accuracyM` с `@Type(() => Number)` — поля multipart приходят строками, а глобальный `ValidationPipe` (`transform: true`) неявного приведения не делает;
  - `video-reports.module.ts` + регистрация в `app.module.ts`.
- `backend/src/kpd/kpd.service.ts`:
  - `upsertVideoSummary(manager: EntityManager, accountId, day, text)` — через переданный `manager` (в транзакции `submit`), `INSERT … ON CONFLICT (accountId, workDate) DO UPDATE` в `daily_report` (`reportFormat 'text'`, `editedByAdmin false`): день судисполнителя становится «КПД сдан», и вся существующая механика (лента, «не сдали», сводка, напоминания) работает без правок. **Переходный день:** если на момент первого видео дня строка `daily_report` уже есть (текстовый КПД, написанный до включения видео), её текст не затирается — `plainReport(report, reportFormat)` дописывается под сводкой блоком «Ранее написанный КПД:» и сохраняется при пересчётах (признак — первая вставка видео за день при существующей строке; текст блока — в `video-summary.texts.ts`, см. «Текст проекции»);
  - `saveReport` для судисполнителя → `UnprocessableEntityException(texts.VIDEO_ONLY)`: текстовый КПД ему закрыт на сайте, в Mini App и в боте;
  - `updateReport` / `deleteReport` (правка и удаление из `KpdAdminController`) → тот же 422, **только если за этот день у сотрудника есть видео** (`EXISTS (SELECT 1 FROM video_report WHERE "accountId" = … AND "workDate" = …)` — сырым запросом, без импорта сущности в `KpdModule`): сводка — производная от видео, правку затёр бы следующий ролик, а удаление показало бы день «не сдан» при снятых видео. Старые текстовые КПД судисполнителей (дни без видео) администратор правит и удаляет как раньше.
- `backend/src/kpd/kpd-followup.service.ts` — `handleText` судисполнителю (проверка **до** `findReport`/`BOT_ALREADY_REPORTED`) отвечает локализованным `BOT_VIDEO_ONLY` и не пишет КПД. Новые строки: `VIDEO_ONLY` и `BOT_VIDEO_ONLY` — в `backend/src/kpd/kpd.texts.ts` (ru), `backend/src/common/i18n/kpd.ky.ts` (ky) и в интерфейс `KpdTexts` в `backend/src/common/i18n/kpd-texts.ts`; `kpd-texts.spec.ts` проверяет полноту набора.
- `backend/src/kpd/kpd-activity.service.ts` — `MyDay.mode: 'text' | 'video'` (по `isBailiff`; `ownDay` для этого читает `account.position`).
- Текст проекции: `Видеоотчёт о выездах: N из 5` и по строке на видео `ЧЧ:ММ — дело №…, область, район/город, улица` (время в `APP_TIME_ZONE`). Он и заголовок «Ранее написанный КПД:» живут в `backend/src/video-reports/video-summary.texts.ts`, **не** в `kpd.texts.ts`: это содержимое записи `daily_report` (данные на одном языке, как текст КПД, который пишет сам человек), а `kpd.texts.ts` — каталог по языку читателя, и `kpd-texts.spec.ts` требует для каждого его ключа отличающийся кыргызский перевод в `kpd.ky.ts`. В `kpd.texts.ts`/`kpd.ky.ts`/`KpdTexts` идут только сообщения пользователю — `VIDEO_ONLY`, `BOT_VIDEO_ONLY`.
- `backend/Dockerfile`, `backend/Dockerfile.dev` — явный `fonts-dejavu-core` рядом с ffmpeg (шрифт для `drawtext`, сейчас приходит транзитивно).
- `.github/workflows/deploy.yml`, job `backend` — шаг `sudo apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core` до `npm run test`: интеграционный тест перекодирования — первый спек, который реально запускает ffmpeg, и без шага он красный в CI (пропускать его по отсутствию ffmpeg нельзя — NO FALLBACKS).
- `backend/src/chat/chat-upload.controller.ts` — переход на общий `storage/send-object.ts` (см. «Решения, общие для фаз»), существующие спеки чата зелёные без правок ожиданий.
- Frontend:
  - `entities/video-report/` — типы, `api`, `useMyVideoDay`, `useStartRecording`, `useSubmitVideoReport` (инвалидация `video-reports/me` и КПД);
  - `features/record-video-report/` — `RecordVideoReportDialog`: шаг 1 — форма; кнопка «К записи» вызывает `useStartRecording({ caseNumber })` и только при успехе открывает камеру; 409 `CASE_CLOSED` — текст «Дело закрыто — по нему видео не принимаются» под полем номера дела, камера не открывается, форма остаётся для другого номера. Если к нажатию «Начать запись» от окна сессии осталось меньше `SESSION_RECORD_MARGIN_MS` (30 с записи + запас на загрузку; остаток считается по `expiresInMs` от момента ответа через `performance.now()`, без сравнения часов клиента и сервера), диалог берёт новую сессию с тем же номером до старта записи — иначе снятый ролик упал бы в 410; закрытое к этому моменту дело → тот же текст `CASE_CLOSED`. «Переснять» на шаге 3 — тоже новая сессия с проверкой дела. Поля формы (область — выбор из `GET /subdivision-regions` через существующий `useSubdivisionRegions`/`configOptionKeys.regions` из `entities/config-option`, предзаполнение по `regionId` своего подразделения (`pssiName` → `config_option`), если он задан; район/город, улица, номер дела), запрос геопозиции (`navigator.geolocation.getCurrentPosition` с `timeout: GEO_TIMEOUT_MS`, `enableHighAccuracy: true`; **с 2026-11-18 обязательна** — без координат камера не открывается, сервер без них отвечает 422 `POSITION_REQUIRED`, см. `.claude/plans/video-visits-map.md`, фаза 1); шаг 2 — живой предпросмотр камеры (`getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: true })` — без `ideal` браузер отдаёт 640×480), камера отпускается (`track.stop()`) при закрытии диалога, переснятии и размонтировании, поверх превью HTML-подпись адреса и дела, таймер 30 с с автостопом, mime через `isTypeSupported` (`video/mp4;codecs=avc1,mp4a.40.2` → `video/webm;codecs=vp9,opus` → `video/webm`), `videoBitsPerSecond: 1_000_000`; шаг 3 — просмотр снятого, «Переснять» / «Отправить» (переснять = новая сессия). Время на кадре — `startedAt` сессии, то есть момент перехода к камере (или перевыпуска сессии перед записью): от реального начала записи его отделяет только предпросмотр. **Никакого `<input type="file">`**. Ошибки камеры (нет устройства, запрет) — понятным текстом;
  - `shared/ui/video-player/` — общий плеер `{ src, poster, active?, className, style }` (Media Chrome + `@player.style/minimal`, подписи `player-i18n` переезжают в `shared/lib`): нынешний `entities/chat/ui/video-player.tsx` завязан на `AttachmentView` и контекст `useAttachmentUrl()` и не экспортирован из `entities/chat`, поэтому вне чата его не взять. Чатовый `VideoPlayer` становится тонкой обёрткой над общим (поведение и тесты чата без изменений);
  - `widgets/video-report-card/` — карточка «Выезды сегодня: N из `target`»: прогресс, список сегодняшних видео (время, дело, адрес, постер → `shared/ui/video-player`), кнопка «Записать выезд»;
  - `pages/home/ui/home-page.tsx` — ветка по `useMyKpdToday().data.mode`: `'video'` → `VideoReportCard`, `'text'` → `KpdCard` (виджеты собирает страница, а не один виджет другой); пока `data` нет — `KpdCard` (он сам рисует загрузку и ошибку запроса, тот же ключ запроса TanStack — без второго запроса), чтобы у судисполнителя не мелькала форма текста, `KpdCard` в состоянии загрузки формы не показывает; `KpdCard` не меняется;
  - `pages/activity/ui/my-kpd-tab.tsx` — при `mode === 'video'` форма текста (`KpdDayForm`) не показывается, вместо неё пояснение «КПД сдаётся видеоотчётом на Главной»; уже записанный текст дня (сводка видео или старый текстовый КПД) показывается только для чтения через `ReportBody`;
  - `pages/miniapp/ui/home.tsx`, `kpd-day.tsx` — при `mode === 'video'` вместо формы/кнопки «Написать КПД» пояснение «КПД сдаётся видеоотчётом на сайте», записанный текст дня — только для чтения (иначе судисполнитель в Mini App пишет текст и получает 422). `pages/miniapp/ui/kpd.tsx` (список дней по `MyDaySlot`, формы нет, `mode` в слоте нет) не меняется;
  - `entities/kpd/model/types.ts` — `MyDay.mode`;
  - `shared/i18n/locales/ru.json`, `ky.json` — все тексты ключами (тест `no-hardcoded-text` это проверяет).

**Acceptance criteria:**
- [ ] Судисполнитель на Главной видит «Выезды сегодня: 0 из 5» вместо текстового КПД; остальные сотрудники — прежнюю карточку.
- [ ] Запись только с камеры, автостоп на 30 с; в интерфейсе нет выбора файла.
- [ ] После отправки видео играет в карточке (Chrome и Safari), на кадре впечатаны адрес, номер дела и серверное время; файл ≤ ~5 МБ на 30 с.
- [ ] Загрузка с чужой/просроченной/повторной сессией → 403/410/409; длительность > 31 с → 422 (в том числе для WebM без длительности в заголовке); не судисполнитель → 403; область не из справочника → 422.
- [ ] Номер закрытого дела на шаге 1 → «Дело закрыто — по нему видео не принимаются», камера не открывается; новое или открытое дело → переход к камере.
- [ ] Дело берётся из сессии: поле `caseNumber` в multipart → 400; подмена `caseNumber` в токене → 403; дело, закрытое после старта, не мешает загрузке (видео принято, дело осталось закрытым).
- [ ] Адрес с `:`, `'`, `\`, `%{localtime}` впечатывается буквально, фильтрграф не ломается.
- [ ] После сбоя записи в БД объекты из MinIO удалены (нет сирот).
- [ ] После первого видео день судисполнителя в «КПД → День» значится сданным с текстом-сводкой; текстовый КПД судисполнителю (сайт, Mini App, бот) — отказ с понятным текстом; правка/удаление администратором КПД дня с видео — 422, дня без видео — как раньше.
- [ ] Текстовый КПД, написанный в тот же день до первого видео, сохраняется под сводкой.
- [ ] Видео длиннее 31 с отвергается, а перекодирование не идёт дольше `MAX_ENCODE_SECONDS` выхода.
- [ ] Чат после выноса Range-отдачи и плеера работает как раньше (его спеки зелёные).
- [ ] GPS обязателен (изменено 2026-11-18, `.claude/plans/video-visits-map.md`): без геопозиции камера не открывается, загрузка без координат — 422.
- [ ] Тесты написаны и проходят; lint, tsc, build зелёные.

**Implementation outline:**
0. Ветка `feature/video-reports` от свежего `main`.
1. Миграция (up + down), сущности, `bailiff.ts`, `case-number.ts`, `recording-session.ts` (с unit-тестами).
2. `storage/send-object.ts` + перевод `ChatUploadController` на него; `shared/ui/video-player` + перевод чатового плеера; спеки чата зелёные.
3. `video-transcode.ts` + интеграционный тест на настоящем ffmpeg (сгенерированный `testsrc` 3 с → mp4 h264/aac, постер, отказ на 40-секундном, WebM без длительности, оверлей со спецсимволами); шаг ffmpeg в CI.
4. Сервис + контроллер + проекция в КПД + запрет текстового КПД и админской правки сводки; spec на сервис (моки storage/ffmpeg) и SQL-тест `video-reports.sql.spec.ts` по образцу `org/org-units.sql.spec.ts` (база `control_like_test`).
5. Frontend: entity, диалог записи (MediaRecorder в отдельном хуке `useCameraRecorder`), карточка, ветка в `HomePage`, `MyKpdTab` и экранах Mini App; тесты на `stubCamera()` из `shared/lib/test-utils.tsx` (уже подменяет `getUserMedia` и считает отпущенные треки), дополненном заглушкой `MediaRecorder`.
6. Self-review, полный прогон тестов, проверка на стенде; обновить `STRUCTURE.md` (модуль `video-reports`, `shared/ui/video-player`, `storage/send-object.ts`) и `MEMORY.md` (список `BAILIFF_POSITIONS`, проекция видео в КПД).

**Test strategy:**
- Unit (Jest): `isBailiff`, `issueSession/verifySession` (подпись, срок, чужой аккаунт, подменённый `caseNumber` → отказ, кириллица в номере переживает кодирование), `normalizeCaseNumber`, текст сводки; `startSession` — закрытое дело → 409 `CASE_CLOSED`, новое и открытое → токен (в БД ничего не создано), пустой номер → 422, не судисполнитель → 403.
- Integration (Postgres): дело закрыто между `startSession` и `submit` → видео принято, `closedAt` не изменился; повтор сессии → 409 `SESSION_USED`.
- Unit (Jest, DTO): `SubmitVideoReportDto` через `ValidationPipe(VALIDATION_PIPE_OPTIONS)` — лишнее поле `caseNumber` → 400, строковые координаты приводятся к числам (`@Type`).
- Integration (Jest + ffmpeg/Postgres): перекодирование, отказ по длительности, WebM без длительности (сгенерировать `-f webm` в `pipe:1` → файл: на несикабельный выход муксер Duration не дописывает; тест сначала утверждает предусловие `probe(input).durationMs === null`), 40-секундный WebM без длительности → 422 и выход обрезан `-t`, оверлей со спецсимволами в `textfile`; `upsertVideoSummary` (включая переходный день с ранее написанным текстом) + `saveReport` отказ судисполнителю, `updateReport`/`deleteReport` — 422 для дня с видео и успех для дня без видео; уникальность `sessionId`; два параллельных `submit` одного сотрудника → в сводке оба видео. В SQL-тесте область — «Чуйская область» (есть в миграциях `main`; «Бишкек» есть только в копии прода). Ffmpeg-спек гоняется в контейнере бэкенда и в CI (шаг установки ffmpeg).
- Unit (Jest): `submit` при падении транзакции вызывает `storage.deleteMany` с обоими ключами и пробрасывает ошибку; повторный `sessionId` → 409 до перекодирования.
- Unit (Vitest + RTL): `RecordVideoReportDialog` — 409 `CASE_CLOSED` на шаге 1 показывает текст и **не** вызывает `getUserMedia`; при малом остатке окна сессии перед «Начать запись» берётся новая сессия (фейковые таймеры); нет `input[type=file]`, автостоп по таймеру, отправка формы с полями и blob, камера отпущена после закрытия; `HomePage` ветвится по `mode`; экраны Mini App при `mode: 'video'` не показывают форму; `useCameraRecorder` выбирает mime по `isTypeSupported`.
- Manual: запись на стенде в Chrome (вебкамера), просмотр видео с оверлеем.

---

## Phase 2: Просмотр видео, закрытие дела и удаление по правам ролей

**Estimate:** 1,5-2 часа

**What changes:**
- `backend/src/auth/permissions.ts` — раздел `videoReports` «Видеоотчёты»: `view` — смотреть видео всех; `manage` — отмечать дело закрытым и открывать снова; extra `delete` «Удаление видео» — удалять видео закрытых дел. Матрица «Роли» подхватывает раздел с сервера.
- `backend/src/video-reports/video-reports-admin.controller.ts`:
  - `GET /video-reports?day=&accountId=&case=&pssi=&limit=&offset=` (`videoReports.view`) — список с сотрудником, ПССИ, делом и флагом закрытия, **постранично** (`limit` ≤ 50, ответ `{ items, total }`): 375 судисполнителей × 5 — до ~1 900 видео за день, всё одним ответом и с постерами страница не потянет; постеры с `loading="lazy"`;
  - `GET /video-reports/:id/:variant` (`videoReports.view`, `ParseUUIDPipe`) — поток с Range через `sendStoredObject`;
  - `PATCH /video-cases/:id` `{ closed: boolean }` (`videoReports.manage`) — `closedAt/closedBy`;
  - `DELETE /video-reports/:id/media` (`videoReports.delete`) — только если дело закрыто (иначе 409): удаляет объекты из MinIO, затем ставит `mediaDeletedAt/mediaDeletedBy`, обнуляет ключи; при сбое записи в БД ошибка уходит пользователю, а повтор безопасен (`DeleteObjects` по отсутствующему ключу не падает); строка (время, адрес, дело, GPS) остаётся — история выездов и сводка КПД не теряются.
- `docs/ROLES.md` — раздел «Видеоотчёты».
- Frontend:
  - `pages/video-reports/` — страница «Видеоотчёты»: фильтры (день, ПССИ, номер дела), карточки видео (постер → плеер, сотрудник, время, адрес, ссылка на карту по координатам `https://www.openstreetmap.org/?mlat=…&mlon=…`), бейдж «Дело закрыто», кнопки «Закрыть дело» / «Открыть дело» (`manage`), «Удалить видео» с подтверждением (`delete`, активна только у закрытого дела); удалённое видео — плашка «Видео удалено {дата}»;
  - `widgets/app-sidebar` — пункт «Видеоотчёты» с `permission: 'videoReports.view'`; маршрут `/video-reports` в `router-provider.tsx`;
  - переводы ru/ky.

**Acceptance criteria:**
- [ ] Роль без `videoReports.view` не видит пункт меню и получает 403 на API.
- [ ] С `manage` дело закрывается и открывается; без него кнопок нет и API 403.
- [ ] Удаление доступно только с `videoReports.delete` и только у закрытого дела; объект исчезает из MinIO, запись выезда остаётся с пометкой.
- [ ] Тесты написаны и проходят; lint, tsc, build зелёные.

**Implementation outline:**
1. Права + admin-контроллер + методы сервиса (`list`, `openMedia`, `setCaseClosed`, `deleteMedia`).
2. Тесты guard'ов (403), правило «удалять только закрытое» (409), удаление объектов.
3. Страница, пункт меню, маршрут, переводы.
4. Self-review, прогон (в т.ч. `permissions.spec.ts`: каждое из `videoReports.view/manage/delete` стоит на маршруте), проверка на стенде под администратором; `docs/ROLES.md`, `STRUCTURE.md` (страница `pages/video-reports`).

**Test strategy:**
- Unit (Jest): права на маршрутах (метаданные `@RequirePermission`), `deleteMedia` на открытом деле → 409, на закрытом → `storage.deleteMany` с обоими ключами.
- Unit (Vitest + RTL): страница — кнопки по правам, удаление только у закрытого, подтверждение.
- Manual: закрыть дело и удалить видео на стенде.

---

## Assumptions (проверено)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | ffmpeg с `drawtext`, libx264, aac и шрифт DejaVu есть в контейнере бэкенда | `docker compose exec backend ffmpeg -filters / fc-list` | ✅ |
| 2 | `run`, `probe`, `UNTRUSTED_INPUT_OPTIONS`, `WorkQueue` экспортируются из `chat/media` | `grep ^export chat/media/ffmpeg.ts work-queue.ts` | ✅ (`WorkQueue.push` возвращает `void` — нужен Promise-обёртка) |
| 3 | `StorageService` умеет `putFile`, `get(key, range)`, `deleteMany` | `storage.service.ts` | ✅ |
| 4 | «КПД сдан» во всех местах = наличие строки `daily_report` (лента, «не сдали», напоминания) | `kpd.service.accountsWithoutReportToday`, `kpd-activity.service` | ✅ |
| 5 | Уникальный индекс `one_report_per_day (accountId, workDate)` есть | `daily-report.entity.ts` | ✅ |
| 6 | Права = `раздел.view/manage/extra`, матрица рисуется из `PERMISSION_SECTIONS` с сервера | `permissions.ts`, `roles.controller.ts` | ✅ |
| 7 | Multer (`FileInterceptor`) уже используется в проекте | `accounts.controller.ts` | ✅ |
| 8 | Должности судисполнителей и их число: 310+53+10+2 | SQL по `account.position` | ✅ |
| 9 | `JWT_SECRET` доступен через `ConfigService` | `auth.module.ts` | ✅ |
| 10 | Пункты меню гейтятся `permission` | `sidebar-content.tsx` | ✅ |
| 11 | `VideoPlayer` чата переиспользуется как есть | `entities/chat/ui/video-player.tsx`, `entities/chat/index.ts` | ❌ завязан на `AttachmentView` + `useAttachmentUrl`, не экспортирован → вынос в `shared/ui/video-player` |
| 12 | Range-отдача — готовая функция | `chat/chat-upload.controller.ts` | ❌ приватные методы контроллера → вынос в `storage/send-object.ts` |
| 13 | Области — справочник `GET /subdivision-regions` без прав | `subdivision-regions.controller.ts`, `useSubdivisionRegions` | ✅ (на стенде 8 строк с «Бишкек»; миграцию справочника не делаем — ruling C11 в «Решениях») |
| 14 | Тексты бота на ky | `common/i18n/kpd-texts.ts`, `kpd.ky.ts` | ✅ (новые ключи — в интерфейс `KpdTexts`) |
| 15 | Камера в тестах | `shared/lib/test-utils.tsx` `stubCamera` | ✅ (нужна ещё заглушка `MediaRecorder`) |

---

## Out of scope (явно не делаем)

- Mini App в Telegram (запись в WebView) — пилот на сайте.
- Текст вечернего напоминания: он редактируется в «Рассылках» (`mail.kpd`) — администратор может переформулировать его сам.
- Справочник дел и привязка к реальной системе исполнительных производств — дело пока номер в поле ввода.
- Автоудаление видео по сроку — удаляют вручную.
- Выкатка на прод.

---

## Risks / Unknowns

- Камера в браузере работает только на `https` или `localhost` — на стенде `localhost:5175` подходит; с телефона по LAN-адресу не заработает (это ограничение браузеров, проверка — на компьютере с вебкамерой).
- iOS Safari пишет MP4 с поворотом метаданными — ffmpeg при перекодировании применяет поворот (autorotate включён по умолчанию, не отключаем).
- Перекодирование 30 с на `veryfast` — секунды; запрос держится до конца перекодирования, очередь ограничивает нагрузку двумя одновременными.
- Список должностей судисполнителей зашит в коде — новая должность потребует правки `BAILIFF_POSITIONS`; для пилота приемлемо, решение записать в MEMORY.md.
- Вечернее напоминание `BOT_REMINDER_KPD` («можно ответить прямо на это сообщение») уходит и судисполнителям, пока у них нет ни одного видео; ответ текстом получит `BOT_VIDEO_ONLY`. Формулировку администратор правит в «Рассылках».
- Перекодирование идёт в запросе: при очереди из 2 и ~5–10 с на ролик третий одновременный запрос ждёт; у `shared/api/client.ts` таймаута нет, поэтому диалог держит состояние «Отправляю…» до ответа, а таймаут ffmpeg в `video-transcode.ts` — своя константа (минуты, не 30 мин как в чате: вход ≤ 40 МБ).

---

## Golden Rule compliance

- ✅ Каждая фаза production-ready
- ✅ Нет stub/MVP/placeholder паттернов
- ✅ Vertical slices, не горизонтальные слои
- ✅ Тесты внутри каждой фазы, не отдельной фазой
- ✅ Claude-scale эстимация
