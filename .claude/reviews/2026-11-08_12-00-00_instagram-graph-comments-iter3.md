# Plan Review — instagram-graph-comments (iter 3)

**Timestamp:** 2026-11-08 12:00:00
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** HIGH
**Plan source:** .claude/plans/instagram-graph-comments.md
**Files touched (по плану):** ~35
**Probed assumptions:** 30
**Failed assumptions:** 2 (fixed)
**Applied fixes:** 12

---

## Original Plan (snapshot)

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
- `backend/src/instagram-graph/instagram-graph-token.service.ts` — хранение в `app_setting`: `instagram.graph.token` (шифр `CredentialCipher`), `instagram.graph.user_id`, `instagram.graph.username`, `instagram.graph.token_refreshed_at`, `instagram.graph.token_expires_at`, `instagram.graph.last_sync_at`, `instagram.graph.last_error`. Методы: `getStatus()`, `requireToken()` (бросает `ServiceUnavailableException` с `code: 'INSTAGRAM_GRAPH_NOT_CONFIGURED'`), `save(token)` (валидирует через `getMe()`; `InstagramGraphTokenInvalidException` здесь перехватывается и превращается в 400 с текстом Graph — это ошибка ввода администратора, а не недоступность сервиса; если задан `subscription.target_username` и он не совпадает с `username` токена (сравнение без `@`, в нижнем регистре) — 400; пишет `token_refreshed_at = now` и `token_expires_at = ''` — срок неизвестен, пока не пройдёт первое продление, статус так и показывает «срок станет известен после первого продления»; refresh при сохранении не вызывается — Meta отказывает токенам моложе 24 ч), `refreshIfDue()` (если `token_refreshed_at` старше 7 дней → `refreshToken`, пишет новый токен, `token_refreshed_at`, `token_expires_at = now + expires_in`), `recordSync(ok | error)`.
- `backend/src/instagram-graph/instagram-graph-token.scheduler.ts` — `@Cron('0 4 * * *', { timeZone: APP_TIME_ZONE })` → `refreshIfDue()`, всё в try/catch, ошибка пишется в `last_error` и лог.
- `backend/src/instagram-graph/instagram-graph.controller.ts` — `GET /instagram/graph/status` (`@RequirePermission('monitoring.manage')`), `PUT /instagram/graph/token` (то же право; `UpdateGraphTokenDto`: строка, trim, 20–1000 символов).
- `backend/src/instagram/instagram.module.ts` — добавить `CredentialCipher` в `exports` (сейчас он только в `providers`).
- `backend/src/instagram-graph/instagram-graph.module.ts` — импорт `SettingsModule` и `InstagramModule` (ради `CredentialCipher`), провайдеры клиента, token-сервиса, шедулера; экспорт клиента и token-сервиса. Подключение в `app.module.ts`.
- Маппинг HTTP: недействительный токен → 503 с `code: 'INSTAGRAM_GRAPH_TOKEN_INVALID'` (не 401 — фронтенд трактует 401 без `code` как истёкшую сессию приложения), лимит → 503 `INSTAGRAM_GRAPH_RATE_LIMIT`, прочее → 502.
- `frontend/src/entities/instagram/{api,model}` — `graphStatus()`, `updateGraphToken()`, типы `InstagramGraphStatus`, query/mutation хуки.
- `frontend/src/features/instagram-connection/ui/instagram-graph-form.tsx` — статус (@username, «токен действует до», последняя синхронизация, последняя ошибка) + поле вставки токена + кнопка «Сохранить». Новая вкладка «Официальный API» в `instagram-connection-dialog.tsx`; строка статуса официального API в `instagram-connection-body.tsx` — только при `isAdmin` (тело видят все авторизованные, а `GET /instagram/graph/status` — admin-only; без гейта не-админ получит 403).
- `docs/INSTAGRAM_GRAPH.md` — инструкция администратору: перевод аккаунта в профессиональный, создание приложения в Meta for Developers (Instagram API with Instagram Login), добавление аккаунта в роли, права `instagram_business_basic` + `instagram_business_manage_comments`, генерация токена в App Dashboard, куда вставить в приложении, что продление автоматическое.
- `frontend/src/shared/i18n/locales/{ru,ky}.json` — новые ключи.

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
- Unit (jest): клиент — 1 и 3 страницы комментариев, ответы-replies (включая догрузку `/{comment-id}/replies`), предохранитель 200 страниц, `code 190/4/100`, таймаут, отсутствие токена в тексте ошибок; token-сервис — save ok / чужой аккаунт / неверный токен / шифрование; refreshIfDue — свежий / старый / ошибка.
- Frontend (vitest + testing-library): форма показывает статус, отправляет токен, показывает ошибку.
- Manual: в dev вставить реальный токен из App Dashboard и увидеть статус.

---

## Phase 2: Посты и комментарии из официального API + опрос по расписанию

**Estimate:** 2–2.5 часа

**What changes:**
- `backend/src/migrations/<ts>-AddMonitoredPostGraphFields.ts` — `monitored_post.igMediaId varchar NULL UNIQUE`, `monitored_post.commentsCheckedAt timestamp NULL`; backfill `commentsCheckedAt = lastCheckedAt`.
- `backend/src/monitoring/entities/monitored-post.entity.ts` — две новые колонки.
- `backend/src/monitoring/monitoring-graph.service.ts` (новый) — единственное место работы с Graph для мониторинга:
  - `syncRecent()` — первая страница `listMedia(25)`; по каждому элементу upsert по `shortcode` (из `shortcode`, сверка с `permalink`): новые создаются (`mediaId = shortcodeToMediaId(shortcode)`, `postUrl = buildPostUrl(shortcode, mediaType)` — тот же канон, что сейчас, `mediaType` = `reel`, если в `permalink` есть `/reel/`, иначе `post`), у существующих заполняется `igMediaId`/`takenAt`; обновляет `caption`, `commentCount = comments_count`, `totalLikes = like_count` (если поле есть; если Graph его опустил — totalLikes не трогаем, пишем warn один раз за прогон), превью качается только если `thumbnailMime` пуст (`media_url` для IMAGE/CAROUSEL, `thumbnail_url` для VIDEO, для карусели без `media_url` — первый `children`). Возвращает `SyncResult` + список затронутых постов.
  - `refreshComments(post)` — `listComments(igMediaId)`, все страницы + ответы; фильтр по активным аккаунтам (username в нижнем регистре); пишет `comments` (`{username, text, commentedAt}` — формат jsonb не меняется), `commentsCheckedAt = now`. Ошибка Graph пробрасывается — снимок при ошибке не перезаписывается.
  - **Запись — только `repo.update(id, {…})` с явным набором колонок**, не `repo.save(post)` целиком: крон и ручное «Обновить» работают с одной строкой одновременно, и `save` устаревшей копии перетёр бы чужие поля (лайки ↔ комментарии). Graph-путь пишет только `igMediaId, caption, takenAt, commentCount, totalLikes, comments, commentsCheckedAt, thumbnail*`; путь лайков — только `likers, likersFetched, totalLikes, lastCheckedAt`. Создание нового поста — `insert` с обработкой unique violation.
  - При изменении `totalLikes` из Graph пишется точка истории (`monitored_post_snapshot`) — тем же правилом «только если значение сдвинулось», что и сейчас; логика `recordSnapshot` выносится так, чтобы её вызывали оба пути.
  - In-process флаг `running` живёт здесь (единственный экземпляр сервиса): его берут и шедулер, и ручной `sync()`.
  - `resolveOwnMedia(shortcode)` — для ручного добавления/обновления поста без `igMediaId`: листает `listMedia(50)` до 10 страниц; не нашёл → `UnprocessableEntityException('Пост не найден среди публикаций аккаунта компании…')`.
- `backend/src/monitoring/monitoring.service.ts`:
  - `sync()` → `monitoringGraph.syncRecent()` + `refreshComments` для каждого поста из первой страницы; убрана зависимость от `subscription.target_username`-скрапинга.
  - `refresh(id)` → сначала Graph (`resolveOwnMedia` при пустом `igMediaId`, метаданные, комментарии), сохраняет; затем лайки как раньше (`getPostLikers` → `likers`, `likersFetched`, `totalLikes`, `lastCheckedAt`) и снимок истории. Ошибка лайков (протухшие cookie) по-прежнему пробрасывается, но комментарии уже сохранены.
  - `create(postUrl)` → тот же путь, что `refresh`, для нового `shortcode`.
  - `remindNonCommenters` и `getNonCommenters` — признак «не проверялся» теперь `commentsCheckedAt === null` (а не `lastCheckedAt`). В `NonCommentersResult` поле `snapshotEmpty` заменяется на `neverChecked` (пустой снимок у проверенного поста — это «никто не прокомментировал», а не «нет данных»).
- `backend/src/telegram/telegram.formatter.ts` + спек — ветка `neverChecked`: «По этому посту ещё нет данных о комментариях — они появятся после ближайшей синхронизации (до 15 минут)».
  - Удаляются `collectAccountComments`, вызовы `getMediaMetadata`, `listRecentMedia`, `getPostComments`.
  - `MonitoredPostSummary` получает `commentsCheckedAt`.
- `backend/src/monitoring/monitoring-graph.scheduler.ts` — `@Cron('*/15 * * * *', { timeZone: APP_TIME_ZONE })`: если токен не настроен — debug-лог и выход; иначе `syncRecent()` + `refreshComments` для постов с `igMediaId` и `takenAt` за последние 14 дней. Защита от наложения: in-process флаг `running` (общий с ручным `sync()`; повторный ручной вызов во время прогона → 409). Ошибка одного поста (например, пост удалён в Instagram → Graph `code 100`) логируется с id поста и не останавливает остальные; лимит (`InstagramGraphRateLimitException`) или недействительный токен прерывают прогон сразу — дальнейшие запросы бессмысленны. Итог (`ok` или «N постов с ошибкой: …» / текст прерывания) пишется через `recordSync`. Внешний try/catch — как у `CustomMailingScheduler`, тик не может уронить процесс.
- `backend/src/instagram/instagram.service.ts` — удаляются ставшие мёртвыми `listRecentMedia`, `getMediaMetadata`, `getPostComments`, `fetchCommentsPage` и их типы/константы/тесты (проверить grep, что других потребителей нет).
- `backend/src/monitoring/monitoring.module.ts` — импорт `InstagramGraphModule`, провайдеры нового сервиса и шедулера.
- `frontend/src/entities/monitoring/model/types.ts` — `commentsCheckedAt: string | null`.
- `frontend/src/pages/monitoring-post/ui/monitoring-post-page.tsx` — в блоке комментариев строка «Комментарии обновлены: …» по `commentsCheckedAt`.
- `frontend/src/widgets/monitored-posts/ui/monitored-posts.tsx` / i18n — подсказка кнопки синхронизации: «через официальный API, автоматически каждые 15 минут».
- Тесты: `monitoring.service.spec.ts` (переписать затронутые кейсы), `monitoring-graph.service.spec.ts`, `monitoring-graph.scheduler.spec.ts`, фронтенд-тесты страницы поста и карточки (новое поле в фикстурах).

**Acceptance criteria:**
- [ ] Новый пост аккаунта появляется в мониторинге без нажатия кнопок не позже чем через 15 минут.
- [ ] Комментарий сотрудника (в том числе ответ на чужой комментарий) появляется в «кто прокомментировал» после следующего прогона; рассылка «не прокомментировали» его исключает.
- [ ] Ручные «Синхронизировать» и «Обновить» работают через официальный API; при протухших cookie «Обновить» сохраняет комментарии и показывает ошибку только про лайки.
- [ ] Пост, не принадлежащий аккаунту компании, при добавлении/обновлении даёт 422 с понятным текстом.
- [ ] Ошибка Graph не стирает уже сохранённый снимок комментариев.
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
6. Фронтенд: тип, строка «Комментарии обновлены», подсказка, фикстуры тестов.
7. Документация: `STRUCTURE.md` (модуль `instagram-graph`, новые файлы monitoring), `MEMORY.md` (решение: комментарии/посты — официальный API, лайки — cookie), `docs/ARCHITECTURE.md` и `CLAUDE.md` раздел «Внешние API» (добавить Instagram Graph API).
8. Self-review + migration run/revert + lint/test/build.

**Test strategy:**
- Unit (jest): upsert по shortcode (новый / существующий без igMediaId / гонка уникальности), выбор превью по типу, отсутствие `like_count`, фильтр комментариев по активным аккаунтам и регистру, ответы, ошибка Graph не трогает снимок, `commentsCheckedAt` в remind, шедулер (не настроен / ок / ошибка одного поста не останавливает остальные / лимит прерывает прогон / наложение).
- Frontend (vitest): строка «Комментарии обновлены», фикстуры.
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
- `like_count` опускается, если на аккаунте скрыты лайки — тогда счётчик обновляет только «Обновить» по лайкам; явно логируется.
- Токен, сохранённый моложе 24 ч, нельзя продлить сразу — срок ставится по документированным 60 дням от сохранения, первый реальный refresh через 7 дней.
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

---

## Assumption Register

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | `MonitoredPostComment.commentedAt` хранится как ISO/любое | entity: `commentedAt: number` (unix s); `buildComments` `new Date(x*1000).toISOString()` | ❌ план молчал о конверсии → C1 |
| 2 | `recordSnapshot` годится обоим путям как есть | `capturedAt: post.lastCheckedAt ?? new Date()` (monitoring.service.ts:587) | ❌ Graph-путь lastCheckedAt не пишет → C2 |
| 3 | Базовая точка истории у новой строки | `previousLikes = post.totalLikes` = undefined только у несохранённой сущности (runCheck:508) | ⚠️ при insert-first теряется → C2 |
| 4 | create: гонка уникальности только между двумя create | monitoring.service.ts:258-270 | ⚠️ теперь и крон syncRecent → C3 |
| 5 | runCheck пишет shortcode/mediaId/postUrl/mediaType | monitoring.service.ts:512-515 | ✅ → разграничено в плане |
| 6 | `buildPostUrl`, `mediaTypeFromUrl`, `isUniqueViolation` доступны новому сервису | модульные не экспортируемые функции monitoring.service.ts:34-53 | ⚠️ → вынос в util (C9) |
| 7 | Ошибки CredentialCipher → 503 | `CredentialsKey*Error extends Error`; маппинг только в `toHttpError` instagram.controller.ts:144 | ⚠️ → C4 |
| 8 | Спек `telegram.formatter` существует | ls backend/src/telegram — нет; ветки в telegram-commands.service.spec.ts:305-375 | ❌ (план называл «+ спек») → M1 |
| 9 | `snapshotEmpty` потребители | telegram.formatter.ts:21, telegram-commands.service.spec.ts:317,331,345,365, monitoring.service.spec.ts:661 | ✅ → M1 |
| 10 | Удаляемые символы InstagramService без внешних потребителей | grep pickThumbnail/RecentMediaItem/MediaMetadata/IgComment/PostComments/MAX_COMMENT_PAGES | ✅ только monitoring; downloadImage остаётся |
| 11 | NotFoundException / shortcodeToMediaId остаются в употреблении | instagram.service.ts:278,713,902 | ✅ |
| 12 | TypeORM update сериализует jsonb | typeorm 1.0.0 PostgresDriver:552 JSON.stringify | ✅ |
| 13 | synchronize=false, миграции ручные | config/typeorm.config.ts:24 | ✅ |
| 14 | Конвенция имени unique-constraint | `UQ_monitored_post_shortcode` (1781300000000) | ✅ → M2 |
| 15 | Последняя миграция | 1793221000000-SyncSubdivisionNames.ts | ✅ |
| 16 | APP_TIME_ZONE | common/time.constants.ts:8 | ✅ |
| 17 | Паттерн крона CustomMailingScheduler | mailings/custom-mailing.scheduler.ts | ✅ |
| 18 | SettingsService без delete, кэш, setMany | settings.service.ts | ✅ |
| 19 | CredentialCipher не экспортирован | instagram.module.ts exports | ✅ (уже в плане) |
| 20 | Диалог подключения: Tabs uncontrolled `defaultValue="auto"`, открывается «Обновить cookie» | instagram-connection-dialog.tsx, -body.tsx, instagram-modal-store.ts | ⚠️ → C7 |
| 21 | Фронт типы MonitoredPostSummary/SyncResult | entities/monitoring/model/types.ts | ✅ → поля добавлены |
| 22 | useRefreshMonitoredPost инвалидирует только в onSuccess | model/mutations.ts | ⚠️ → C6 |
| 23 | Итог синхронизации — литерал | monitored-posts.tsx:121 | ⚠️ → C5 |
| 24 | i18n-тест запрещает ky == ru | locales.test.ts `should_leave_no_kyrgyz_value_equal_to_the_russian_one` | ✅ → M3 |
| 25 | env-example spec | src/config/env-example.spec.ts: шаблоны ловят `get('UPPER')`, `*Env(`, `const *ENV* =` | ✅ план env не вводит |
| 26 | Фикстуры фронта с MonitoredPostSummary | monitored-post-card.test.tsx, monitoring-post-page.test.tsx | ✅ (в плане) |
| 27 | nginx /api/ таймаут | frontend/nginx.conf: `location /api/` без proxy_read_timeout (60 с) | ⚠️ → Risk |
| 28 | `partial = likersFetched < totalLikes` | monitoring.service.ts:602,642 | ⚠️ → Unresolved U1 |
| 29 | frontend 'never-checked' текст | entities/monitoring/lib/format.ts:45 «нажмите Обновить» | ✅ остаётся верным |
| 30 | Миниатюра по version=lastCheckedAt | monitored-post-card.tsx:61 | ✅ превью качается один раз — не мешает |

---

## Findings by Dimension

### D1. Domain Model Audit
- C1: `commentedAt` — unix-секунды; ISO из Graph без конверсии → `RangeError` в `buildComments` → 500 на GET поста.
- M1: несуществующий спек форматтера; реальные фикстуры `snapshotEmpty` в telegram-commands.service.spec.ts.

### D2. Cross-Component Pipeline
- C2: `capturedAt` Graph-точек брался бы из устаревшего `lastCheckedAt`; базовая точка у вставленных строк терялась.
- C6: ошибка лайков после записи комментариев — фронт не перечитывает detail.

### D4/D8/D9. Self-Critique / Abstraction / Existing
- C5: два цикла опроса (scheduler и sync) с разным набором постов и изоляцией только в одном → единый `pollRecent`.
- C9: переизобретение проверки `/reel/` при наличии `mediaTypeFromUrl`; приватные хелперы нужны двум сервисам → `monitored-post.util.ts`.

### D6. Failure Mode Analysis
- C3: create чужого поста оставлял бы строку до 422; гонка insert с кроном.
- C4: ошибки ключа шифра → 500 (и в кроне, и в refresh/sync).
- Risk: 60 с nginx на ручной синхронизации.

### D11. Output Verification
- Добавлены тесты: базовая точка, capturedAt, конверсия времени, 422 без insert, 409, SyncResult.failed, инвалидация при ошибке, ключ шифра → 503, вкладка graph.

---

## Critical Findings

### C1. commentedAt ISO vs unix-секунды (D1)
- **Applied:** Yes — `Math.floor(Date.parse(ts)/1000)`, невалидное → InstagramGraphRequestError.

### C2. recordSnapshot: capturedAt и базовая точка (D2)
- **Applied:** Yes — публичный метод с явными `previousLikes` и `capturedAt`; `undefined` для вставленных строк.

### C3. create: порядок resolve → insert и гонка с кроном (D6)
- **Applied:** Yes.

### C4. Ошибки CredentialCipher → 500 (D6)
- **Applied:** Yes — перевод в 503 в token-сервисе; getStatus без decrypt.

### C5. Два цикла опроса; частичный успех ручной синхронизации невиден (D4, D8)
- **Applied:** Yes — `pollRecent()`, `SyncResult.failed`, итог ключом i18n.

### C6. «Обновить» с ошибкой лайков не показывает сохранённые комментарии (D2)
- **Applied:** Yes — инвалидация в onSettled.

### C7. Форма токена недостижима из UI (D2)
- **Applied:** Yes — `tab` в instagram-modal-store, управляемые Tabs, кнопка в строке статуса.

### C8. Противоречие в Risks (60 дней vs `token_expires_at=''`)
- **Applied:** Yes — Risks приведены к решению iter1 C3.

### C9. Хелперы monitoring.service и mediaTypeFromUrl (D9)
- **Applied:** Yes — `monitoring/monitored-post.util.ts`.

## Missing Steps (applied)

- M1. telegram-commands.service.spec.ts фикстуры `neverChecked`; исправлена ошибочная вложенность пунктов про monitoring.service под telegram.formatter.
- M2. Миграция: имя `UQ_monitored_post_igMediaId`, ts > 1793221000000, порядок down.
- M3. i18n: ky ≠ ru (или осознанный SAME_IN_BOTH_LANGUAGES).
- M4. Явный список мёртвого кода InstagramService и что остаётся (downloadImage).

---

## Applied Fixes (summary)

- **[C1]** commentedAt ISO→unix-секунды
- **[C2]** recordSnapshot с явным capturedAt + базовая точка для новых строк
- **[C3]** create: resolveOwnMedia до insert; гонка с кроном → продолжить на победителе
- **[C4]** ошибки шифра → 503, getStatus без расшифровки
- **[C5]** единый pollRecent для крона и ручного sync, SyncResult.failed
- **[C6]** инвалидация detail/list/history при ошибке «Обновить»
- **[C7]** точка входа во вкладку «Официальный API»
- **[C8]** Risks: убран «60 дней от сохранения»
- **[C9]** monitored-post.util.ts, mediaTypeFromUrl(permalink)
- **[M1–M4]** telegram spec, миграция, i18n-тест, список мёртвого кода

---

## Unresolved (требует решения пользователя)

- **[U1]** Два писателя `totalLikes` (Graph `like_count` каждые 15 мин и private `user_count` при «Обновить»). `partial = likersFetched < totalLikes` → между проверками лайков все не отмеченные сотрудники становятся «неизвестно», а систематическое расхождение счётчиков (не проверено research) дало бы постоянное `partial` и «пилу» в истории. Варианты: (а) принять (честно — список лайкнувших устарел), задокументировано в Risks; (б) отдельная колонка счётчика на момент проверки лайков (`likersTotal`) для `partial`, `totalLikes` — от Graph; (в) Graph не пишет `totalLikes` (откат iter1 C2). Выбор меняет семантику лайков, которые по задаче не трогаем, — решение за пользователем.

---

## Verdict Rationale

Галлюцинаций сущностей нет, фундамент верный. Найдены дефекты, которые уронили бы прод (ISO в jsonb → 500 на чтении поста; ключ шифра → 500), портили историю (capturedAt, потеря базовой точки), оставляли мусорные строки (create чужого поста) и делали фичу невидимой (форма токена недостижима, комментарии не видны после ошибки лайков). Все исправимы патчем.

---

## Next Action

Решить U1, затем /ship-it.
