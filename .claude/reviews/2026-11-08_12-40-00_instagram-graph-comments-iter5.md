# Plan Review — instagram-graph-comments (iter 5, контрольная)

**Timestamp:** 2026-11-08 12:40:00
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** HIGH
**Plan source:** .claude/plans/instagram-graph-comments.md
**Scope:** сквозная согласованность плана после 4 итераций + сверка с реальным кодом. Решения U1, вебхук вне рамок, «лайки ещё не проверялись» — не пересматривались.
**Files touched (по плану):** ~35
**Probed assumptions:** 24
**Failed assumptions:** 0
**Applied fixes:** 6

---

## Original Plan (snapshot)

Снимок до правок — ниже, в конце файла (раздел «Snapshot»).

---

## Assumption Register

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | Ветка-база: файлы monitoring/instagram/telegram/frontend совпадают с `main` | `git diff main --stat` (отличаются только locales) | ✅ |
| 2 | `CredentialCipher` только в `providers` InstagramModule | `instagram.module.ts` | ✅ |
| 3 | `APP_TIME_ZONE` в `common/time.constants`, `CustomMailingScheduler` существует | grep | ✅ |
| 4 | `SettingsService.get` синхронный, `set` async | `settings.service.ts` | ✅ |
| 5 | Маршруты мониторинга под `monitoring.manage`; фронт `isAdmin = useHasPermission('monitoring.manage')` | controller, body/dialog/widget | ✅ |
| 6 | Вкладки диалога admin-only, `Tabs defaultValue="auto"`, стор `setOpen(open)` | dialog, store | ✅ → C5 |
| 7 | `openInstagramModal(true)` вызывается из обработчиков протухших cookie (widget, post page) | grep | ✅ → C5 |
| 8 | Миграции: последняя `1793221000000`, конвенция `UQ_monitored_post_shortcode`, `synchronize: false` | ls/grep | ✅ |
| 9 | Сущность: `totalLikes/likersFetched default 0`, `lastCheckedAt` nullable, `comments.commentedAt: number` | entity | ✅ |
| 10 | `runCheck`, `collectAccountComments`, `recordSnapshot`, `buildComments`, `summarize` — как описано (строки 502–689) | monitoring.service.ts | ✅ |
| 11 | Потребители `listRecentMedia/getMediaMetadata/getPostComments/pickThumbnail/...` — только monitoring (+спеки) | grep backend/src | ✅ |
| 12 | `webXhrHeaders` нужен хэштегам и `isFollowerOf`; `resolveUserId` нужен submissions | grep | ✅ |
| 13 | `NotFoundException`/`shortcodeToMediaId` используются вне удаляемого кода | grep | ✅ |
| 14 | Спека: мок `repo` без `update/insert`; тесты `should_record_baseline_snapshot_on_first_check` (446), `..._on_refresh` (469) | spec | ✅ |
| 15 | Telegram spec: `describe('handleComments')`, `should_report_empty_snapshot`, 4 фикстуры `snapshotEmpty` | spec | ✅ |
| 16 | `formatNonCommenters` ветка `snapshotEmpty` | telegram.formatter.ts:21 | ✅ |
| 17 | `useRefreshMonitoredPost` инвалидирует в `onSuccess`; `monitoringKeys.history` есть | mutations/queries | ✅ |
| 18 | `useAddMonitoredPost` инвалидирует list только в `onSuccess` | mutations.ts | ✅ → C4 |
| 19 | Литерал итога синхронизации в строке 121 `monitored-posts.tsx`; ключ `monitoring.syncHint` есть | widget, ru.json | ✅ |
| 20 | `CommentsSummary` при пустых комментариях рисует «0 из N» + «никто не оставил» без признака «не проверялся» | monitoring-post-page.tsx:214–256 | ✅ → C2 |
| 21 | Фикстуры `MonitoredPostSummary` только в тестах карточки и страницы поста; `tsc -b` включает `src` | grep, tsconfig.app.json | ✅ |
| 22 | `locales.test.ts`: `SAME_IN_BOTH_LANGUAGES`, `should_leave_no_kyrgyz_value_equal_to_the_russian_one` | grep | ✅ |
| 23 | `client.ts` 401 без `code` → разлогин | client.ts:71–74 | ✅ |
| 24 | `docs/ARCHITECTURE.md`, `STRUCTURE.md`, `MEMORY.md` существуют | ls | ✅ |

---

## Findings by Dimension

### D2. Cross-Component Pipeline
- C3: `repo.update` не меняет объект в памяти → `refresh/create` отдали бы в `toDetail` старые данные; Graph-шаг одного поста не был назван методом, хотя `MonitoringGraphService` объявлен «единственным местом работы с Graph».
- C4: `create` теперь вставляет строку до лайков; при протухших cookie фронт не инвалидирует список.

### D6. Failure Mode Analysis
- C2: первый прогон крона вставляет до 25 постов, часть старше 14 дней — без второго условия они никогда не получили бы снимок комментариев; страница рисовала бы «никто не прокомментировал», Telegram обещал бы «до 15 минут» бесконечно.
- C5: после открытия вкладки `graph` обработчик протухших cookie открыл бы диалог на ней же.

### D7 / внутренняя согласованность
- C1: пережиток до iter3-C5 — описание шедулера и Test strategy держали изоляцию по посту, прерывание и `recordSync` в шедулере, а пункт `pollRecent` — в сервисе. Исполнитель реализовал бы дважды или протестировал бы не там (мок `pollRecent` в спеке шедулера не может проверить изоляцию постов). Плюс неясно, пишет ли «не настроено» в `last_error` каждые 15 минут.

---

## Critical Findings

### C1. Ответственность шедулера vs `pollRecent`
- **Where:** Phase 2, `monitoring-graph.scheduler.ts`, `pollRecent`, Test strategy
- **Applied:** Yes — изоляция/прерывание/`recordSync` (включая текст прерывания до проброса) только в `pollRecent`; шедулер — проверка `getStatus()`, вызов, `ConflictException` → debug, прочее → error-лог; «не настроено» в `recordSync` не пишется; тесты разнесены.

### C2. Посты старше 14 дней из крона без снимка комментариев
- **Where:** `pollRecent`, `telegram.formatter.ts`, `monitoring-post-page.tsx`
- **Applied:** Yes — набор: `igMediaId IS NOT NULL AND (takenAt >= now-14d OR commentsCheckedAt IS NULL)`; текст Telegram дополнен «или после «Обновить» в мониторинге»; `CommentsSummary` при `commentsCheckedAt === null` — «Комментарии ещё не проверялись» (i18n); AC и тесты.

### C3. `refreshPost` и устаревший объект в `toDetail`
- **Applied:** Yes — метод `refreshPost(post)` в `MonitoringGraphService`, записанные поля переносятся в объект; путь лайков так же; `refresh`/`create` ссылаются на него.

### C4. `useAddMonitoredPost` без инвалидации при ошибке
- **Applied:** Yes — `list()` в `onSettled`, тест.

### C5. Вкладка по умолчанию в сторе диалога
- **Applied:** Yes — `setOpen(open, tab = 'auto')`, `setTab`, управляемые `Tabs`, тест.

---

## Hard Rules Violations

### H1. Новый текст «Комментарии обновлены: …» без указания на i18n
- **Rule:** CLAUDE.md — новый текст добавляется ключом в оба файла `ru`/`ky`
- **Fix applied:** в пункте страницы поста — «Тексты — ключами i18n в `ru`/`ky`» (вместе с C2).

---

## Applied Fixes (summary)

- **[C1]** шедулер — тонкая обёртка; изоляция/прерывание/recordSync только в `pollRecent`; тесты разнесены
- **[C2]** обход комментариев включает `commentsCheckedAt IS NULL`; Telegram-текст; `CommentsSummary` «не проверялись»; AC
- **[C3]** `refreshPost(post)` + перенос записанных полей в объект перед `toDetail`
- **[C4]** `useAddMonitoredPost` инвалидирует список в `onSettled`
- **[C5]** `setOpen(open, tab = 'auto')`, `setTab`, управляемые `Tabs`
- **[H1]** i18n для строки «Комментарии обновлены»

---

## Unresolved

Нет.

---

## Verdict Rationale

Сущности, файлы, тесты и i18n-ключи плана совпадают с кодом (0 failed assumptions). Остались один пережиток iter3 (дублирование цикла опроса в описании шедулера) и четыре пробела исполнимости/поведения, каждый с однозначным патчем — применены. Архитектурных развилок и решений пользователя не требуется.

---

## Next Action

/ship-it по обновлённому плану.

---

## Snapshot (план до правок iter5)

````
# Plan: Посты и комментарии через официальный Instagram API

**Goal:** Список постов аккаунта компании и комментарии сотрудников под ними обновляются автоматически через официальный Instagram API with Instagram Login (без cookie-скрапинга), а «кто прокомментировал / кто нет» считается по этим данным.

**Context:** Сейчас `MonitoringService.sync/refresh` берёт посты, метаданные и комментарии через закрытое API по cookie-сессии — это риск бана. Официальный API отдаёт свои посты (`/{ig-user-id}/media`) и комментарии с авторами (`/{media-id}/comments`). Лайкнувших он не отдаёт, поэтому логика лайков (`getPostLikers`, `likes/`, `remind`) не меняется. Вебхук `comments` требует Live + Advanced Access + App Review — вместо него опрос по расписанию. Research: `.claude/research/instagram-graph-comments.md`.

**Total estimate:** 3–4 часа (1 сессия Claude Code)

**Branch:** `feature/instagram-graph-comments` от свежего `main` в `~/Desktop/ССИ/control_like`.

---

## Phase 1: Подключение официального API (токен + статус + продление)

**Estimate:** 1–1.5 часа

**What changes:**
- `backend/src/instagram-graph/instagram-graph.client.ts` — тонкий клиент на `fetch` к `https://graph.instagram.com/v27.0`: `getMe()`, `listMedia(limit, after?)`, `getMedia(id)`, `listComments(mediaId)` (все страницы по `paging.cursors.after`, пока есть `paging.next`; ответы через `replies{id,text,timestamp,from,username}`, а если у вложенных ответов есть `paging.next` — догрузка через `/{comment-id}/replies`), `refreshToken(token)`. Таймаут 20 с. Предохранитель от зацикливания курсора: больше 200 страниц на один пост → `InstagramGraphRequestError('слишком много страниц комментариев')`, а не тихое обрезание. Ошибки Graph — по существующему паттерну проекта (фильтров исключений нет, сервисы бросают Nest `HttpException` напрямую): `code 190` → `InstagramGraphTokenInvalidException extends ServiceUnavailableException` (тело `{message, code: 'INSTAGRAM_GRAPH_TOKEN_INVALID'}`), `4/17/32/613` → `InstagramGraphRateLimitException extends ServiceUnavailableException` (`code: 'INSTAGRAM_GRAPH_RATE_LIMIT'`), остальное → `InstagramGraphRequestError extends BadGatewayException` (сообщение Graph + code + fbtrace_id). URL с `access_token` (включая `paging.next`) никогда не логируется.
- `backend/src/instagram-graph/instagram-graph.types.ts` — типы ответов Graph и нормализованные `GraphMedia`, `GraphComment`.
- `backend/src/instagram-graph/instagram-graph-token.service.ts` — хранение в `app_setting`: `instagram.graph.token` (шифр `CredentialCipher`), `instagram.graph.user_id`, `instagram.graph.username`, `instagram.graph.token_refreshed_at`, `instagram.graph.token_expires_at`, `instagram.graph.last_sync_at`, `instagram.graph.last_error`. Методы: `getStatus()`, `requireToken()` (бросает `ServiceUnavailableException` с `code: 'INSTAGRAM_GRAPH_NOT_CONFIGURED'`), `save(token)` (валидирует через `getMe()`; `InstagramGraphTokenInvalidException` здесь перехватывается и превращается в 400 с текстом Graph — это ошибка ввода администратора, а не недоступность сервиса; если задан `subscription.target_username` и он не совпадает с `username` токена (сравнение без `@`, в нижнем регистре) — 400; пишет `token_refreshed_at = now` и `token_expires_at = ''` — срок неизвестен, пока не пройдёт первое продление, статус так и показывает «срок станет известен после первого продления»; refresh при сохранении не вызывается — Meta отказывает токенам моложе 24 ч), `refreshIfDue()` (если `token_refreshed_at` старше 7 дней → `refreshToken`, пишет новый токен, `token_refreshed_at`, `token_expires_at = now + expires_in`), `recordSync(ok | error)`. Ошибки шифра (`CredentialsKeyMissingError`, `CredentialsKeyInvalidError`, `CredentialsUnreadableError` из `credential-cipher.ts` — это голые `Error`, без перевода они дают 500) в `save()` и `requireToken()` переводятся в `ServiceUnavailableException` с текстом ошибки — тот же смысл, что у `toHttpError` в `instagram.controller.ts`, плюс `CredentialsUnreadableError` («перевставьте токен»). `getStatus()` токен не расшифровывает (только факт наличия), чтобы статус показывался и при сменённом `INSTAGRAM_CRED_KEY`.
- `backend/src/instagram-graph/instagram-graph-token.scheduler.ts` — `@Cron('0 4 * * *', { timeZone: APP_TIME_ZONE })` → `refreshIfDue()`, всё в try/catch, ошибка пишется в `last_error` и лог.
- `backend/src/instagram-graph/instagram-graph.controller.ts` — `GET /instagram/graph/status` (`@RequirePermission('monitoring.manage')`), `PUT /instagram/graph/token` (то же право; `UpdateGraphTokenDto`: строка, trim, 20–1000 символов).
- `backend/src/instagram/instagram.module.ts` — добавить `CredentialCipher` в `exports` (сейчас он только в `providers`).
- `backend/src/instagram-graph/instagram-graph.module.ts` — импорт `SettingsModule` и `InstagramModule` (ради `CredentialCipher`), провайдеры клиента, token-сервиса, шедулера; экспорт клиента и token-сервиса. Подключение в `app.module.ts`.
- Маппинг HTTP: недействительный токен → 503 с `code: 'INSTAGRAM_GRAPH_TOKEN_INVALID'` (не 401 — фронтенд трактует 401 без `code` как истёкшую сессию приложения), лимит → 503 `INSTAGRAM_GRAPH_RATE_LIMIT`, прочее → 502.
- `frontend/src/entities/instagram/{api,model}` — `graphStatus()`, `updateGraphToken()`, типы `InstagramGraphStatus`, query/mutation хуки.
- `frontend/src/features/instagram-connection/ui/instagram-graph-form.tsx` — статус (@username, «токен действует до», последняя синхронизация, последняя ошибка) + поле вставки токена + кнопка «Сохранить». Новая вкладка «Официальный API» в `instagram-connection-dialog.tsx`; строка статуса официального API в `instagram-connection-body.tsx` — только при `isAdmin` (тело видят все авторизованные, а `GET /instagram/graph/status` — admin-only; без гейта не-админ получит 403). Точка входа: сейчас диалог открывается только кнопкой «Обновить cookie» и с вкладкой `auto` (`Tabs defaultValue="auto"`), админ форму токена не найдёт — поэтому `shared/store/instagram-modal-store.ts` получает `tab: 'auto' | 'manual' | 'graph'` (`setOpen(open, tab?)`), `Tabs` в диалоге становится управляемым по нему, а в строке статуса официального API — admin-кнопка «Подключить / обновить токен», открывающая диалог сразу на вкладке `graph`. Новые тексты диалога и строки — ключами i18n, не литералами.
- `docs/INSTAGRAM_GRAPH.md` — инструкция администратору: перевод аккаунта в профессиональный, создание приложения в Meta for Developers (Instagram API with Instagram Login), добавление аккаунта в роли, права `instagram_business_basic` + `instagram_business_manage_comments`, генерация токена в App Dashboard, куда вставить в приложении, что продление автоматическое.
- `frontend/src/shared/i18n/locales/{ru,ky}.json` — новые ключи. `locales.test.ts` проверяет не только паритет ключей, но и что кыргызское значение не совпадает с русским (`should_leave_no_kyrgyz_value_equal_to_the_russian_one`, ожидаемый список зафиксирован); каждая новая строка с кириллицей переводится на кыргызский, а неизменяемые (например, с одним `@username`/«API») добавляются в `SAME_IN_BOTH_LANGUAGES` осознанно.

**Acceptance criteria:**
- [ ] Администратор вставляет токен → статус показывает `@username` аккаунта и «срок станет известен после первого продления» (после продления — дату окончания); токен лежит в БД только в зашифрованном виде.
- [ ] Токен от другого аккаунта, чем `subscription.target_username`, отклоняется с понятным текстом.
- [ ] Недействительный токен при сохранении → 400 с текстом ошибки Graph, ничего не записывается.
- [ ] Ежедневный крон продлевает токен старше 7 дней; ошибка видна в статусе, процесс не падает.
- [ ] Ни один лог не содержит `access_token`.
- [ ] Unit-тесты клиента (мок `fetch`: пагинация, ответы, коды ошибок), token-сервиса, шедулера, контроллера; фронтенд-тест формы.
- [ ] `npm run lint`, `npm run test`, `npm run build` зелёные в backend и frontend (код выхода линтера проверяется без `| tail`).

**Implementation outline:**
1. Клиент + типы + разбор ошибок, тесты на мок `fetch`.
2. Token-сервис + шедулер + контроллер + DTO, тесты.
3. Фронтенд: api/types/hooks, форма, вкладка, строка статуса, i18n, тест.
4. Self-review + lint/test/build.

**Test strategy:**
- Unit (jest): клиент — 1 и 3 страницы комментариев, ответы-replies (включая догрузку `/{comment-id}/replies`), предохранитель 200 страниц, `code 190/4/100`, таймаут, отсутствие токена в тексте ошибок; token-сервис — save ok / чужой аккаунт / неверный токен / шифрование / ошибка ключа шифра → 503 (не 500); refreshIfDue — свежий / старый / ошибка.
- Frontend (vitest + testing-library): форма показывает статус, отправляет токен, показывает ошибку; кнопка в строке статуса открывает диалог на вкладке «Официальный API».
- Manual: в dev вставить реальный токен из App Dashboard и увидеть статус.

---

## Phase 2: Посты и комментарии из официального API + опрос по расписанию

**Estimate:** 2–2.5 часа

**What changes:**
- `backend/src/migrations/<ts>-AddMonitoredPostGraphFields.ts` (`<ts>` больше последнего `1793221000000`, стиль как у `1783700000000-AddMonitoredPostTakenAt.ts`) — up: `ALTER TABLE "monitored_post" ADD "igMediaId" character varying`, `ADD "commentsCheckedAt" TIMESTAMP`, `ADD CONSTRAINT "UQ_monitored_post_igMediaId" UNIQUE ("igMediaId")` (имя по конвенции `UQ_monitored_post_shortcode`), backfill `UPDATE "monitored_post" SET "commentsCheckedAt" = "lastCheckedAt"`; down: `DROP CONSTRAINT "UQ_monitored_post_igMediaId"`, затем `DROP COLUMN` обеих колонок.
- `backend/src/monitoring/entities/monitored-post.entity.ts` — две новые колонки (`igMediaId: string | null` с `unique: true`, `commentsCheckedAt: Date | null`).
- `backend/src/monitoring/monitored-post.util.ts` (новый) — переносятся из `monitoring.service.ts` модульные `buildPostUrl`, `mediaTypeFromUrl`, `isUniqueViolation`/`PG_UNIQUE_VIOLATION`: они нужны обоим сервисам, а импорт из `monitoring.service.ts` в `monitoring-graph.service.ts` дал бы цикл (`MonitoringService` сам зависит от `MonitoringGraphService`). Тип публикации из Graph — `mediaTypeFromUrl(permalink)`, а не новая проверка строки.
- `backend/src/monitoring/monitoring-graph.service.ts` (новый) — единственное место работы с Graph для мониторинга:
  - `syncRecent()` — первая страница `listMedia(25)`; по каждому элементу upsert по `shortcode` (из `shortcode`, сверка с `permalink`): новые создаются (`mediaId = shortcodeToMediaId(shortcode)`, `postUrl = buildPostUrl(shortcode, mediaType)` — тот же канон, что сейчас, `mediaType = mediaTypeFromUrl(permalink)`, `igMediaId`, `takenAt`, `caption`, `commentCount` сразу в `insert`), у существующих заполняется `igMediaId`/`takenAt`; обновляет `caption`, `commentCount = comments_count`. **`like_count` из Graph не запрашивается и `totalLikes` не пишется** — счётчик лайков, признак `partial` и история лайков остаются целиком за путём лайков (решение по U1 итерации 3: логику лайков задача не меняет, а два источника одного счётчика ломали бы `partial` и историю). Превью качается только если `thumbnailMime` пуст (`media_url` для IMAGE/CAROUSEL, `thumbnail_url` для VIDEO, для карусели без `media_url` — первый `children`). Возвращает `SyncResult` + список затронутых постов.
  - `refreshComments(post)` — `listComments(igMediaId)`, все страницы + ответы; фильтр по активным аккаунтам (username в нижнем регистре); пишет `comments` (`{username, text, commentedAt}` — формат jsonb не меняется: `commentedAt` там — **unix-секунды числом** (`MonitoredPostComment.commentedAt: number`, `buildComments` делает `new Date(commentedAt * 1000).toISOString()`), поэтому ISO-`timestamp` Graph переводится `Math.floor(Date.parse(ts) / 1000)`; нечисловой результат → `InstagramGraphRequestError`, а не запись — строка ISO в jsonb дала бы `RangeError: Invalid time value` в `toISOString` и 500 на чтении поста), `commentsCheckedAt = now`. Ошибка Graph пробрасывается — снимок при ошибке не перезаписывается.
  - **Запись — только `repo.update(id, {…})` с явным набором колонок**, не `repo.save(post)` целиком: крон и ручное «Обновить» работают с одной строкой одновременно, и `save` устаревшей копии перетёр бы чужие поля (лайки ↔ комментарии). Graph-путь пишет только `igMediaId, caption, takenAt, commentCount, comments, commentsCheckedAt, thumbnail*`; путь лайков — только `likers, likersFetched, totalLikes, lastCheckedAt` (поля `shortcode/mediaId/postUrl/mediaType`, которые сейчас перезаписывает `runCheck`, путь лайков больше не пишет — они задаются при `insert`). Создание нового поста — `insert` с обработкой unique violation: проигравший гонку (крон `syncRecent` и ручное «Добавить» теперь могут вставлять один `shortcode` одновременно) перечитывает строку-победителя по `shortcode` и продолжает обычным `update`-путём, а не возвращает её как есть.
  - История лайков (`monitored_post_snapshot`) пишется **только путём лайков**, как сейчас: `recordSnapshot` остаётся в `MonitoringService`, принимает явные `(postId, { totalLikes, commentCount }, previousLikes: number | undefined, capturedAt: Date)` и вызывается после записи лайков с `capturedAt = lastCheckedAt` этой проверки. Для поста, вставленного в этом же запросе (`create`), или ни разу не проверенного по лайкам (`lastCheckedAt === null` — строки, созданные кроном), передаётся `previousLikes = undefined` — базовая точка, как сейчас делает `runCheck` для новой строки (тест `should_record_baseline_snapshot_on_first_check` это ловит). Graph-путь историю не пишет.
  - In-process флаг `running` и **единственный цикл опроса** живут здесь: `pollRecent(): Promise<SyncResult>` — берёт флаг (занят → `ConflictException('Синхронизация уже идёт')`), `requireToken()`, `syncRecent()`, затем `refreshComments` для постов с `igMediaId` и `takenAt` за последние 14 дней (включая только что вставленные) с изоляцией ошибок по посту и прерыванием на лимите/недействительном токене, итог в `recordSync`. И шедулер, и ручной `sync()` вызывают именно его — два разных цикла (разный набор постов, изоляция только в одном) разошлись бы. `SyncResult` получает `failed: number` (посты, у которых комментарии не обновились) — без него частичный успех ручного «Синхронизировать» выглядел бы полным (тот же довод, что у `RemindResult.failed`).
  - `resolveOwnMedia(shortcode)` — для ручного добавления/обновления поста без `igMediaId`: листает `listMedia(50)` до 10 страниц; не нашёл → `UnprocessableEntityException('Пост не найден среди публикаций аккаунта компании…')`.
- `backend/src/monitoring/monitoring.service.ts`:
  - `sync()` → `monitoringGraph.pollRecent()`; убрана зависимость от `subscription.target_username`-скрапинга и константа `SYNC_MEDIA_LIMIT`.
  - Удаляются `collectAccountComments`, `runCheck` в нынешнем виде, вызовы `getMediaMetadata`, `listRecentMedia`, `getPostComments`; `MonitoredPostSummary` (и `summarize`) получает `commentsCheckedAt: Date | null`.
  - `refresh(id)` → сначала Graph (`resolveOwnMedia` при пустом `igMediaId`, метаданные, комментарии), сохраняет; затем лайки как раньше (`getPostLikers` → `likers`, `likersFetched`, `totalLikes`, `lastCheckedAt`) и снимок истории. Ошибка лайков (протухшие cookie) по-прежнему пробрасывается, но комментарии уже сохранены.
  - `create(postUrl)` → существующий `shortcode` — путь `refresh`; новый — сначала `resolveOwnMedia(shortcode)` (422 до любой записи, чтобы чужой пост не оставил строку-заготовку), затем `insert` (`shortcode`, `mediaId = shortcodeToMediaId`, `postUrl = buildPostUrl`, `mediaType = mediaTypeFromUrl(permalink)`, `igMediaId`), затем Graph-`update` и путь лайков как в `refresh` — базовую точку истории пишет именно путь лайков после записи лайков (у только что вставленной строки `lastCheckedAt === null` → `previousLikes = undefined`), а не `insert`: точка при вставке легла бы с `totalLikes = 0` (default колонки) до того, как лайки известны, дала бы вторую точку с фиктивной дельтой, а при ошибке лайков (протухшие cookie) — осиротевший ноль в истории. Unique violation на `insert` → перечитать победителя и продолжить с ним (см. выше).
  - `remindNonCommenters` и `getNonCommenters` — признак «не проверялся» теперь `commentsCheckedAt === null` (а не `lastCheckedAt`). В `NonCommentersResult` поле `snapshotEmpty` заменяется на `neverChecked` (пустой снимок у проверенного поста — это «никто не прокомментировал», а не «нет данных»).
- `backend/src/telegram/telegram.formatter.ts` — ветка `neverChecked`: «По этому посту ещё нет данных о комментариях — они появятся после ближайшей синхронизации (до 15 минут)». Отдельного спека у форматтера нет: его ветки покрывает `backend/src/telegram/telegram-commands.service.spec.ts` (`describe('handleComments')`, фикстуры с `snapshotEmpty` в 4 кейсах) — там `snapshotEmpty` → `neverChecked`, кейс `should_report_empty_snapshot` переименовывается и проверяет новый текст.
- `backend/src/monitoring/monitoring-graph.scheduler.ts` — `@Cron('*/15 * * * *', { timeZone: APP_TIME_ZONE })`: если токен не настроен — debug-лог и выход; иначе `monitoringGraph.pollRecent()`; занятый флаг (`ConflictException` — идёт ручная синхронизация) — debug-лог и выход, не ошибка. Защита от наложения: in-process флаг `running` внутри `pollRecent` (общий с ручным `sync()`; повторный ручной вызов во время прогона → 409). Ошибка одного поста (например, пост удалён в Instagram → Graph `code 100`) логируется с id поста и не останавливает остальные; лимит (`InstagramGraphRateLimitException`) или недействительный токен прерывают прогон сразу — дальнейшие запросы бессмысленны. Итог (`ok` или «N постов с ошибкой: …» / текст прерывания) пишется через `recordSync`. Внешний try/catch — как у `CustomMailingScheduler`, тик не может уронить процесс.
- `backend/src/instagram/instagram.service.ts` — удаляются ставшие мёртвыми `listRecentMedia`, `getMediaMetadata`, `getPostComments`, `fetchCommentsPage`, а с ними (проверено grep: других потребителей нет) `pickThumbnail`, `MAX_COMMENT_PAGES`, типы `MediaMetadata`, `ImageCandidate`, `MediaInfoItem`, `FeedItem`, `RecentMediaItem`, `InstagramMediaType`, `IgComment`, `PostComments`, `CommentUser`, `CommentsResponse` и их тесты в `instagram.service.spec.ts`. Остаются: `downloadImage` (им же качает превью `MonitoringGraphService` — `MonitoringModule` уже импортирует `InstagramModule`), `getPostLikers`, `webXhrHeaders` (нужен хэштегам и подпискам), импорты `NotFoundException`/`shortcodeToMediaId` (используются в `resolveTargetId`/`getPostLikers`) — линтер подтвердит.
- `backend/src/monitoring/monitoring.module.ts` — импорт `InstagramGraphModule`, провайдеры нового сервиса и шедулера.
- `frontend/src/entities/monitoring/model/types.ts` — `commentsCheckedAt: string | null` в `MonitoredPostSummary`, `failed: number` в `SyncResult`.
- `frontend/src/entities/monitoring/model/mutations.ts` — `useRefreshMonitoredPost` инвалидирует `detail(id)`, `list()` и `history(id)` и при ошибке (`onSettled` вместо `onSuccess` для инвалидации; `setQueryData` остаётся в `onSuccess`): при протухших cookie ответ — ошибка, но комментарии уже записаны, и без этого страница показывала бы старый снимок до перезагрузки — критерий «Обновить сохраняет комментарии» был бы невидим пользователю.
- `frontend/src/widgets/monitored-posts/ui/monitored-posts.tsx` — сообщение об итоге синхронизации (сейчас литерал `Импортировано: … уже было: …` в строке 121) переводится на ключ i18n с плюрализацией и показывает `failed` (> 0 — предупреждающим цветом).
- `frontend/src/pages/monitoring-post/ui/monitoring-post-page.tsx` — в блоке комментариев строка «Комментарии обновлены: …» по `commentsCheckedAt`.
- Посты, созданные кроном, до первого «Обновить» имеют `totalLikes = 0` (default колонки), `likersFetched = 0`, `lastCheckedAt = null` → `buildResults` даёт `partial = 0 < 0 = false` и всем активным `not_liked`. Бэкенд это не меняет (логика лайков вне задачи), но раньше такие строки появлялись только по кнопке «Синхронизировать», а теперь крон создаёт их сам каждые 15 минут, рядом с настоящим `commentCount` из Graph — «♥ 0» и «0 из N, все не лайкнули» читались бы как факт. Поэтому отображение по признаку `lastCheckedAt === null`: `entities/monitoring/ui/monitored-post-card.tsx` вместо `formatCount(totalLikes)` показывает «—» с `aria-label`/`title` «Лайки ещё не проверялись»; `ParticipantsSummary` в `monitoring-post-page.tsx` — ранний возврат карточкой «Лайки ещё не проверялись — нажмите «Обновить»» (тот же паттерн, что ветка `checked === 0`), без таблицы и `CopyNonLikersButton`. Тексты — ключами i18n в `ru`/`ky`.
- `frontend/src/widgets/monitored-posts/ui/monitored-posts.tsx` / i18n — подсказка кнопки синхронизации: «через официальный API, автоматически каждые 15 минут».
- Тесты: `monitoring.service.spec.ts` (переписать затронутые кейсы — мок `repo` получает `update`/`insert`, кейсы create/refresh/sync сейчас проверяют `repo.save.mock.calls` и мок `getMediaMetadata/getPostComments/listRecentMedia`; добавить провайдер `MonitoringGraphService`; фикстуры `refresh` в `should_record_snapshot_only_when_likes_change_on_refresh` сейчас без `lastCheckedAt` — получают ненулевой `lastCheckedAt`, иначе кейс зависит от того, написано ли условие как `=== null` или `== null`/`!lastCheckedAt`; `commentCount` в ожидании `should_record_baseline_snapshot_on_first_check` берётся из мока Graph, а не `getMediaMetadata`), `monitoring-graph.service.spec.ts`, `monitoring-graph.scheduler.spec.ts`, `telegram-commands.service.spec.ts` (фикстуры `neverChecked`), фронтенд-тесты страницы поста и карточки (новое поле в фикстурах), тест `useRefreshMonitoredPost` на инвалидацию при ошибке.

**Acceptance criteria:**
- [ ] Новый пост аккаунта появляется в мониторинге без нажатия кнопок не позже чем через 15 минут.
- [ ] Комментарий сотрудника (в том числе ответ на чужой комментарий) появляется в «кто прокомментировал» после следующего прогона; рассылка «не прокомментировали» его исключает.
- [ ] Ручные «Синхронизировать» и «Обновить» работают через официальный API; при протухших cookie «Обновить» сохраняет комментарии и показывает ошибку только про лайки.
- [ ] Пост, не принадлежащий аккаунту компании, при добавлении/обновлении даёт 422 с понятным текстом.
- [ ] Ошибка Graph не стирает уже сохранённый снимок комментариев.
- [ ] Пост, созданный кроном, до первого «Обновить» показывает «лайки ещё не проверялись» (не «♥ 0» и не «все не лайкнули»); первое «Обновить» пишет базовую точку истории, в том числе при 0 лайков.
- [ ] Одновременные крон и ручное «Обновить» не перетирают поля друг друга (тест: Graph-запись не трогает `likers`, запись лайков не трогает `comments`).
- [ ] Telegram `/comments` по проверенному посту без комментариев сотрудников отвечает списком не прокомментировавших, а не «нет данных».
- [ ] В `InstagramService` не осталось кода получения постов/метаданных/комментариев через закрытое API; лайки и подписки не тронуты.
- [ ] Миграция проходит `migration:run` и `migration:revert` на локальной БД.
- [ ] lint/test/build зелёные в backend и frontend.

**Implementation outline:**
1. Миграция + сущность.
2. `MonitoringGraphService` + тесты.
3. Перевод `MonitoringService` (sync/refresh/create/remind) + правка спеков.
4. Шедулер + тест.
5. Удаление мёртвого кода в `InstagramService` + его спеков.
6. Фронтенд: типы (`commentsCheckedAt`, `SyncResult.failed`), строка «Комментарии обновлены», инвалидация после ошибки «Обновить», итог синхронизации ключом i18n, подсказка, фикстуры тестов.
7. Документация: `STRUCTURE.md` (модуль `instagram-graph`, новые файлы monitoring), `MEMORY.md` (решение: комментарии/посты — официальный API, лайки — cookie), `docs/ARCHITECTURE.md` и `CLAUDE.md` раздел «Внешние API» (добавить Instagram Graph API).
8. Self-review + migration run/revert + lint/test/build.

**Test strategy:**
- Unit (jest): upsert по shortcode (новый / существующий без igMediaId / гонка уникальности с продолжением на победителе), базовая точка истории при первой проверке лайков поста, созданного кроном (`totalLikes = 0`, `lastCheckedAt = null`), в том числе когда лайков 0 — старое `previousLikes = post.totalLikes` здесь точку бы не записало, `create` пишет ровно одну точку и только после лайков (при ошибке лайков — ни одной), Graph-путь не пишет `totalLikes` и историю, `commentedAt` из ISO в unix-секунды (и невалидный timestamp → ошибка), `create` чужого поста → 422 без `insert`, ручной `sync()` во время прогона крона → 409, `SyncResult.failed`, выбор превью по типу, фильтр комментариев по активным аккаунтам и регистру, ответы, ошибка Graph не трогает снимок, `commentsCheckedAt` в remind, шедулер (не настроен / ок / ошибка одного поста не останавливает остальные / лимит прерывает прогон / наложение).
- Frontend (vitest): строка «Комментарии обновлены», фикстуры; карточка и `ParticipantsSummary` при `lastCheckedAt = null` показывают «лайки ещё не проверялись», а не «0» / «0 из N».
- Manual: локально с реальным токеном — синхронизация, комментарий с тестового аккаунта появляется после ручного «Обновить».

---

## Assumptions (проверено)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | Посты/метаданные/комментарии берутся только в `MonitoringService` | `grep listRecentMedia\|getMediaMetadata\|getPostComments backend/src` | ✅ только monitoring |
| 2 | Private mediaId вычисляется из shortcode | `instagram.util.ts: shortcodeToMediaId` | ✅ |
| 3 | `@nestjs/schedule` подключён глобально | `app.module.ts: ScheduleModule.forRoot()` | ✅ |
| 4 | Секреты шифруются `CredentialCipher` (`INSTAGRAM_CRED_KEY`) | `instagram-credentials.service.ts` | ✅ |
| 5 | Фронтенд разлогинивает на 401 без `code` | `frontend/src/shared/api/client.ts:71-73` | ✅ → Graph-ошибки не 401 |
| 6 | Формат `comments` jsonb `{username,text,commentedAt}` используется фронтом через `buildComments` | `monitoring.service.ts:656` | ✅ не меняем |
| 7 | `/comments` отдаёт 50 на страницу, только верхний уровень; `from{id,username}` | Meta docs (research) | ✅ |
| 8 | `media_product_type` недоступен в Instagram Login → reel по `permalink` | Meta IG Media reference | ✅ |
| 9 | Бэкенд — один инстанс (in-process флаг защиты от наложения достаточен) | `docker-compose.yml` один сервис `backend` без replicas | ✅ |
| 10 | `commentedAt` в jsonb — unix-секунды числом | `monitored-post.entity.ts: MonitoredPostComment.commentedAt: number`, `buildComments` `* 1000` | ✅ → конверсия ISO |
| 11 | `recordSnapshot` берёт `capturedAt` из `lastCheckedAt` | `monitoring.service.ts:587` | ✅ → явный `capturedAt` |
| 12 | Ошибки шифра — голые `Error`, в 503 их переводит только `toHttpError` контроллера Instagram | `credential-cipher.ts`, `instagram.controller.ts:144` | ✅ → перевод в token-сервисе |
| 13 | TypeORM `update` сериализует jsonb через `JSON.stringify` | `typeorm@1.0.0 PostgresDriver.preparePersistentValue` | ✅ |
| 14 | Спека у `telegram.formatter.ts` нет, ветки покрыты `telegram-commands.service.spec.ts` | `ls backend/src/telegram` | ✅ |
| 15 | Строка, созданная без проверки лайков, имеет `totalLikes = 0`, `likersFetched = 0` → `partial = false`, все активные `not_liked` | `monitored-post.entity.ts` (`default: 0`), `monitoring.service.ts:602,642` | ✅ → отображение по `lastCheckedAt === null` |
| 16 | Сейчас `previousLikes = post.totalLikes` (у строки из `sync()` это 0, а не `undefined`) | `monitoring.service.ts:508` | ✅ → явное правило `lastCheckedAt === null` |
| 17 | `totalLikes`/`likersFetched` из Telegram-форматтера — ответ `LikesService` (живой запрос), не `monitored_post` | `telegram.formatter.ts:56`, `likes.service.ts:53` | ✅ не затронуто |

---

## Out of scope (явно не делаем)

- Вебхук `comments` — требует Live-режима, Advanced Access, App Review и Business verification.
- Проверка подписки (`is_user_follow_business`) и всё про директ.
- Логика лайков: `getPostLikers`, `likes/`, `remind` (по лайкам), cookie-сессия и автовход.
- Скрапер reels по хэштегам (`scraper/`).
- OAuth-редирект Business Login — токен для своего аккаунта генерируется в App Dashboard.

---

## Risks / Unknowns

- `caption` может не отдаваться для Instagram Login (в доке помечен как Facebook Login only) — поле nullable, отсутствие = `null`, UI это уже умеет.
- Токен, сохранённый моложе 24 ч, нельзя продлить сразу — до первого продления (через 7 дней) срок в статусе показан как неизвестный (`token_expires_at = ''`), никаких вычисленных «60 дней от сохранения».
- Счётчик лайков (`totalLikes`) и история лайков между ручными «Обновить» не двигаются — крон обновляет только посты и комментарии. Это осознанно (U1 итерации 3): логику лайков задача не меняет. Посты, созданные кроном, до первого «Обновить» не имеют данных о лайках — UI говорит это явно, история у них начинается с первого «Обновить».
- Ручное «Синхронизировать» синхронно делает `pollRecent` (1 запрос медиа + комментарии всех постов за 14 дней, по 20 с таймаута на запрос), а `location /api/` в `frontend/nginx.conf` держит дефолтные 60 с `proxy_read_timeout`. На десятках постов это секунды, но при медленном Graph браузер получит 504, хотя прогон завершится на сервере; итог тогда виден в статусе (`last_sync_at`/`last_error`).
- Посты, ранее добавленные вручную с чужих аккаунтов, после перехода дадут 422 на «Обновить» — это ожидаемо, текст ошибки объясняет причину.
- Пока администратор не вставил токен, «Обновить» и «Синхронизировать» отвечают 503 «Официальный API Instagram не подключён» — лайки по такому посту тоже не обновятся (Graph-шаг идёт первым и ошибка не глушится). Это осознанно: молча обновлять половину данных хуже явной ошибки. Крон в этом состоянии только пишет debug-лог.

---

## Golden Rule compliance

- ✅ Каждая фаза production-ready
- ✅ Нет stub/MVP/placeholder паттернов
- ✅ Vertical slices, не горизонтальные слои
- ✅ Тесты внутри каждой фазы, не отдельной фазой
- ✅ Claude-scale эстимация
````
