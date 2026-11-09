# Plan Review — remove-likes-check (iter2)

**Timestamp:** 2026-11-08 17:30:00
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** MEDIUM
**Plan source:** .claude/plans/remove-likes-check.md
**Files touched (по плану):** ~60
**Probed assumptions:** 8
**Failed assumptions:** 0
**Applied fixes:** 1

---

## Original Plan (snapshot)

```
# Plan: Убрать проверку лайков

**Goal:** В приложении не остаётся ни одной функции про лайки (сбор лайкнувших, счётчики, история, статусы, напоминания, рассылка `mail.likes`, команды бота `/check` и `/notify`); мониторинг показывает только посты и комментарии, данные о лайках удалены из БД.

**Context:** Посты и комментарии уже переведены на официальный API (незакоммиченная задача `.claude/plans/instagram-graph-comments.md` в этом же рабочем дереве — план строится поверх него). Лайки остались единственной причиной ходить в закрытый `/media/{id}/likers/` по cookie-сессии. Решения пользователя зафиксированы: колонки `likers`, `likersFetched`, `totalLikes` и таблица `monitored_post_snapshot` удаляются миграцией (down восстанавливает схему, не данные); лайки убираются целиком. Cookie-сессия, автовход, подписки (`isFollowerOf`, `subscription.*`), скрапер Reels и всё про комментарии остаются.

**Решения владельца задачи (после review-plan iter1, не пересматривать):**
1. `monitored_post.mediaId` (приватный pk) удаляется вместе с лайками: миграция фазы 1, сущность, вставка в `MonitoringGraphService.upsertMedia`; `shortcodeToMediaId` после удаления `getPostLikers` не используется нигде (проверено grep) — удаляется в фазе 2 вместе с тестами.
2. `lastCheckedAt` удаляется — подтверждено.
3. Модуль `whatsapp/` целиком — вне рамок; удаляется только мёртвый `buildReminderText`.
4. Меню BotFather: `/check` и `/notify` пользователь убирает вручную у обоих ботов (тестового `@notify_test11_bot` и боевого `@ssi_gp_kg_bot`) — см. Risks.

**Research:** skipped (removal).

**Total estimate:** 2.5–3.5 часа (1 сессия Claude Code)

**Branch:** продолжаем `feature/instagram-graph-comments` в `~/Desktop/ССИ/control_like` поверх незакоммиченных изменений (удаление переписывает те же файлы мониторинга). Коммиты — только по команде пользователя, отдельно от коммита Graph-задачи.

---

## Phase 1: Мониторинг без лайков (БД → API → веб)

**Estimate:** 1.5–2 часа

**What changes:**
- `backend/src/migrations/1793500000000-DropMonitoredPostLikes.ts` (метка `1793500000000`, а не `1793400000000`: `1793400000000` и `1793410000000` уже заняты параллельным планом `remove-pin-phone-login.md` — одинаковые метки дают неоднозначный порядок и путаницу при `migration:revert`) — up: `DROP TABLE "monitored_post_snapshot"`; `ALTER TABLE "monitored_post" DROP COLUMN` для `likers`, `likersFetched`, `totalLikes`, `lastCheckedAt`, `mediaId`. down: вернуть колонки ровно как в `1781300000000` (`integer NOT NULL DEFAULT 0` ×2, `jsonb NOT NULL DEFAULT '[]'`, `TIMESTAMP` nullable) и таблицу с `PK_monitored_post_snapshot`, `IDX_monitored_post_snapshot_post`, `FK_monitored_post_snapshot_post … ON DELETE CASCADE` (без seed-вставки). `mediaId` в прежней схеме `character varying NOT NULL` — на непустой таблице `ADD … NOT NULL` без значения упадёт, поэтому down: `ADD "mediaId" character varying` → для каждой строки `SELECT "id", "shortcode"` и `UPDATE` значением, посчитанным копией алгоритма `shortcodeToMediaId` внутри файла миграции (не импортом — функция удаляется в фазе 2) → `ALTER COLUMN "mediaId" SET NOT NULL`. Комментарий в шапке по образцу `1787100000000`: данные лайков необратимо удаляются, down возвращает только структуру (и вычислимый `mediaId`), вернуть лайки можно лишь из дампа.
- `backend/src/monitoring/entities/monitored-post-snapshot.entity.ts` — удалить.
- `backend/src/monitoring/entities/monitored-post.entity.ts` — убрать 5 колонок (`totalLikes`, `likersFetched`, `likers`, `lastCheckedAt`, `mediaId`); поправить комментарии класса, `igMediaId` (про «приватный pk в `mediaId`» и «проверку лайков») и `commentsCheckedAt` («отдельно от лайков»).
- `backend/src/monitoring/monitoring-graph.service.ts` — из `repo.insert` в `upsertMedia` убрать `mediaId: shortcodeToMediaId(media.shortcode)` и импорт `shortcodeToMediaId`.
- `backend/src/monitoring/monitoring.service.ts`:
  - удалить `LikeStatus`, `STATUS_ORDER`, `MonitoredPostResultItem`, `MonitoredPostHistoryItem`, `RemindResult`, `remind`, `history`, `checkLikes`, `recordSnapshot`, `buildResults`, `summarize`; из конструктора — `snapshots` и `InstagramService`;
  - `MonitoredPostSummary` = `{id, shortcode, postUrl, mediaType, caption, hasThumbnail, commentCount, commentsCheckedAt}`; `findAll` больше не читает аккаунты;
  - `MonitoredPostDetail` = summary + `checked` (число активных аккаунтов) + `comments` + `nonCommenters: MonitoredPostAccountItem[]` (`{id, username, fullName}`, по `username`), посчитанные тем же `nonCommenterAccounts` — единственное определение «не прокомментировал» для бота, рассылки и страницы;
  - `create`/`refresh` → приватный `refreshFromGraph(post)`: `graph.refreshPost(post, accounts)` → `toDetail`. Ошибка Graph пробрасывается как есть;
  - комментарии про лайки в `sync`, `remindNonCommenters` убрать.
- `backend/src/monitoring/monitoring.controller.ts` — удалить `GET :id/history`, `POST :id/remind` и их типы.
- `backend/src/monitoring/monitoring.module.ts` — `forFeature([MonitoredPost])`. `InstagramModule` остаётся (превью качает `MonitoringGraphService` через `downloadImage`).
- `backend/src/monitoring/monitoring-graph.service.ts` — комментарий класса: Graph-путь — единственный писатель строки; `update` с явным набором полей остаётся (крон и «Обновить» пишут одну строку одновременно).
- `backend/src/cv-applications/entities/cv-application.entity.ts:116` — комментарий ссылается на `monitored_post.likers` → `monitored_post.comments`.
- `backend/src/auth/permissions.ts` — hint раздела `monitoring` без «проверки лайков».
- `backend/src/auth/permissions.spec.ts` — в `should_keep_every_route_that_was_guarded_before_the_migration` ожидание `'monitoring/monitoring.controller.ts': 6` → `5` с комментарием «Было 6: `POST :id/remind` (напоминание о лайке) удалён вместе с лайками». Без этого тест падает: он считает `@RequirePermission(` в файле, а у `remind` декоратор есть (у `GET :id/history` — нет).
- Тесты backend: `monitoring.service.spec.ts`, `monitoring-graph.service.spec.ts` (см. Test strategy); в фикстурах `row()` обоих спеков убрать `mediaId`, `totalLikes`, `likersFetched`, `likers`, `lastCheckedAt` — `row(): MonitoredPost` с лишними полями не компилируется ts-jest.
- Frontend `entities/monitoring`:
  - `model/types.ts` — типы как на бэкенде; удалить `LikeStatus`, `MonitoredPostResultItem`, `MonitoredPostHistoryItem`, `RemindResult`; добавить `MonitoredPostAccountItem`;
  - `api/monitoring-api.ts` — удалить `history`, `remind`; `model/queries.ts` — `useMonitoredPostHistory` и ключ `history`;
  - `model/mutations.ts` — удалить `useRemindMonitoredPost`; у refresh убрать инвалидацию истории; комментарии «до проверки лайков» → «метаданные записаны до комментариев» (перечитывание при ошибке остаётся: `applyMedia`/вставка случаются до `refreshComments`);
  - `lib/format.ts` — удалить `formatRemindResult`;
  - `ui/monitored-post-timeline.tsx` + `.test.tsx` — удалить;
  - `ui/monitored-post-card.tsx` — убрать счётчик лайков, кнопку «Отправить напоминание» и её результат; остаются комментарии, «Напомнить о комментарии», удаление; подпись «Проверено» → `t('monitoring.commentsCheckedAt', {date})` по `commentsCheckedAt`; `version` превью → `commentsCheckedAt`;
  - `ui/monitored-thumbnail.tsx` — комментарий к `version`; `index.ts` — экспорты.
- `frontend/src/entities/like-check/` — удалить целиком (потребителей нет).
- `frontend/src/pages/monitoring-post/ui/monitoring-post-page.tsx` — удалить `MonitoredPostTimeline`, `ParticipantsSummary`, `ParticipantRow`, `STATUS_META`, `CopyNonLikersButton`, `REMINDER_LIKE_REQUEST_KEY` и лишние импорты. `CommentsSummary` при `checked === 0` показывает `monitoring.netAktivnyhPolzovateleyDlya` (сейчас это делала карточка лайков, без неё страница стала бы пустой). `CopyNonCommentersButton` берёт `post.nonCommenters`. Кнопка «Обновить данные» остаётся: Graph-обновление метаданных и комментариев; ошибка показывается текстом, диалог cookie по ошибке больше не открывается (Graph не отдаёт `INSTAGRAM_SESSION_EXPIRED`).
- `frontend/src/widgets/monitored-posts/ui/monitored-posts.tsx` — убрать `openInstagramModal` из `onAdd`/`onSync` (оба пути только Graph).
- `frontend/src/pages/post-reminder/ui/post-reminder-page.tsx` — остаётся (цель ссылок `/posts/:id` из `mail.comments`); `version` → `commentsCheckedAt`; тест — только сценарий комментария.
- `frontend/src/shared/i18n/locales/{ru,ky}.json` — удалить `monitoring.{remindAllConfirm, sendReminder, istoriyaLaykov, istoriyaPoyavitsyaPoslePervogo, kakMenyalosObscheeChislo, ktoPostavilLayk, layk, likesNotChecked, likesNotCheckedHint, uchastniki}`, `monitoringPost.{liked, notLiked, unknown, reminderLike, copyNonLikers}`; `monitoring.postsHint` — «Посты аккаунта компании и комментарии под ними» (+ky). `monitoring.likes` НЕ трогать (его использует `viral-video-card`). `shared/i18n/locales.test.ts` — убрать `monitoring.layk` из ожидаемого списка.
- Документация: `STRUCTURE.md` (monitoring: entity, snapshot, service, controller; frontend monitoring/like-check/timeline; список миграций), `docs/ARCHITECTURE.md:72` (таблицы и описание `monitoring`), `docs/ROLES.md:71`, `docs/INSTAGRAM_GRAPH.md:16` («Обновить данные» больше не проверяет лайки), `MEMORY.md` — новая запись сверху + пометить устаревшие пункты Graph-записи (строки про путь лайков, `lastCheckedAt`, «лайки по такому посту не обновятся»).

**Acceptance criteria:**
- [ ] `GET /monitoring` и `GET /monitoring/:id` не содержат ни одного поля про лайки; detail отдаёт `checked`, `comments`, `nonCommenters`.
- [ ] В `monitored_post` нет `mediaId`; добавление поста по ссылке и крон вставляют строку без него.
- [ ] `GET /monitoring/:id/history` и `POST /monitoring/:id/remind` → 404.
- [ ] «Обновить данные» и «Добавить» не обращаются к `InstagramService` (в `MonitoringService` его нет).
- [ ] Страница поста: только комментарии; без активных аккаунтов — подсказка; копирование не прокомментировавших работает; таймлайна нет, `/history` не запрашивается.
- [ ] Карточка: число комментариев, время проверки комментариев, одна кнопка напоминания (о комментарии).
- [ ] Миграция: `migration:run` → `migration:revert` → `migration:run` на локальной БД из `backend/.env` (с непустой `monitored_post`) без ошибок; после revert схема `monitored_post`/`monitored_post_snapshot` совпадает с прежней, `mediaId` NOT NULL и заполнен значением из `shortcode`.
- [ ] Тесты написаны и проходят; lint/build зелёные (backend и frontend).

**Implementation outline:**
1. Миграция + entity + удаление snapshot-сущности.
2. `MonitoringService`/контроллер/модуль, комментарии Graph-сервиса и entity.
3. Backend-спеки; гейты в `backend/`: `npm run lint`, `REDIS_URL=redis://localhost:6379 npm run test`, `npm run build`.
4. Frontend: entity monitoring, удаление like-check и таймлайна, страница поста, карточка, виджет, post-reminder, i18n.
5. Frontend-тесты; гейты в `frontend/`: `npm run lint`, `npm run test`, `npm run build`.
6. В `backend/` (БД из `backend/.env`): `npm run migration:run` → `npm run migration:revert` → `npm run migration:run`; ручная проверка.
7. Документация фазы, self-review по `.claude/rules/self-review.md`.

**Test strategy:**
- Unit (Jest, `monitoring.service.spec.ts`): удалить тесты лайков (порядок не лайкнувших, partial/unknown, baseline/snapshot, история и дельты, порядок Graph→лайки, «пишет только колонки лайков», все `remind` по `mail.likes`). Сохранить и адаптировать: чужой пост → 422 без вставки, существующий пост → refresh, гонка вставки, сопоставление комментариев с активными аккаунтами, 404, `sync`, `remove`, `getNonCommenters`, `remindNonCommenters` (тест `…even_if_likes_never_were` переименовать — проверяет гейт `commentsCheckedAt`), `findAll`. Новые: detail содержит `checked` и `nonCommenters` (неактивные исключены, регистр логина комментатора не важен, сортировка по `username`); summary строго равен новой форме (`toEqual`, без полей лайков); refresh при ошибке Graph отклоняется той же ошибкой; `findAll` не вызывает `accounts.findAll`.
- Unit (`monitoring-graph.service.spec.ts`): `LIKE_COLUMNS` → allowlist Graph-колонок; каждый `repo.update` пишет только `igMediaId, caption, takenAt, commentCount, thumbnail, thumbnailMime, comments, commentsCheckedAt`. Тест `should_insert_a_new_reel_with_the_canonical_url_and_private_media_id` → `should_insert_a_new_reel_with_the_canonical_url`: ожидаемый `repo.insert` без `mediaId`, импорт `shortcodeToMediaId` из спека убрать.
- Unit (`permissions.spec.ts`): зелёный с ожиданием `5` для `monitoring.controller.ts`.
- Unit (Vitest + RTL): `monitored-post-card.test.tsx` — нет лайков и кнопки «Отправить напоминание», есть время проверки комментариев, тесты напоминания о комментарии сохранены; `monitoring-post-page.test.tsx` — фикстуры в новой форме, удалить тесты лайков, копирование не прокомментировавших из `nonCommenters`, подсказка при `checked: 0`, нет запроса `/history`, ошибка «Обновить данные» показывается текстом и не открывает диалог Instagram (`useInstagramModalStore.getState().open === false`); `mutations.test.tsx` — refresh/add перечитывают список и пост после ошибки, ключ истории удалён; `post-reminder-page.test.tsx` — один сценарий; `locales.test.ts` — зелёный.
- Manual: локально (backend :3100, frontend dev) открыть мониторинг → пост → «Обновить данные» с вставленным Graph-токеном или без него (503 «не подключён» текстом, без диалога cookie); `curl` на `/history` и `/remind` → 404.

---

## Phase 2: Бот, cookie-путь и рассылка `mail.likes`

**Estimate:** 1–1.5 часа

**What changes:**
- `backend/src/migrations/1793500000100-DropLikesMailing.ts` — up: `DELETE FROM "role_permission" WHERE "permission" = 'mail.likes'`, `DELETE FROM "mailing_template" WHERE "code" = 'mail.likes'` (прецедент — `1787100000000` для `mail.checkin`). `mailing_schedule` не трогается: `mail.likes` никогда не была в `SCHEDULABLE_MAILINGS`, сохранить для неё время сервис не даёт. down: снова выдать `mail.likes` всем ролям (`INSERT … SELECT r."id", 'mail.likes' FROM "role" r ON CONFLICT DO NOTHING`, как в `SeedMailingSubscriptions`), иначе откат кода молча оставил бы напоминание без получателей; свой текст шаблона не восстанавливается — сказать в комментарии.
- `backend/src/likes/` — удалить модуль целиком (controller, service, spec, dto); убрать из `app.module.ts` и `telegram/telegram.module.ts`.
- `backend/src/instagram/instagram.service.ts` — удалить `IgLiker`, `PostLikers`, `LikersResponse`, `getPostLikers`, `fetchLikers`, `requestLikers`, импорты `BadGatewayException`, `extractShortcode`, `shortcodeToMediaId`. `mobileHeaders`, `MOBILE_API_BASE`, `NotFoundException`, `ensureWwwClaim` остаются (хэштеги, подписки).
- `backend/src/instagram/instagram.util.ts` — удалить `shortcodeToMediaId` и `SHORTCODE_ALPHABET` (после фазы 1 и удаления `getPostLikers` потребителей нет — `grep -rnw shortcodeToMediaId backend/src` находит только сам util, его spec и копию в миграции фазы 1); `extractShortcode` остаётся (мониторинг). `instagram.util.spec.ts` — удалить `describe('shortcodeToMediaId')` и импорт.
- `backend/src/telegram/telegram-commands.service.ts` — удалить `handleCheck`, `buildPostNotification`, `NotificationRecipient`, `PostNotification`, зависимости `LikesService`, `MailingTemplatesService`, `NotificationChannelService`, импорт `reminderValues`; `HELP`: первая строка без «проверки лайков», убрать строки `/check` и `/notify`.
- `backend/src/telegram/telegram-bot.service.ts` — удалить `bot.command('check')`, `bot.command('notify')`, `runNotify`, зависимость `channels`.
- `backend/src/telegram/telegram.formatter.ts` — удалить `formatCheckResult` и импорт `LikeCheckResult`.
- `backend/src/telegram/telegram.module.ts` — убрать `LikesModule`, `MailingsModule` (с комментарием про `/notify`) и `NotificationsModule`: проверено grep — `MailingTemplatesService` и `NotificationChannelService` в телеграм-слое внедряют только `TelegramCommandsService` (ради `buildPostNotification`) и `TelegramBotService` (ради `runNotify`), оба внедрения удаляются; `TelegramController` их не использует. Подтвердить запуском backend (шаг 4).
- `backend/src/telegram/telegram-reminder.util.ts` — комментарий: шаблон только `mail.comments`.
- `/notify` удаляется, а не перевязывается: она рассылает шаблон `mail.likes` («поддержите пост 👍») всем активным — это напоминание про лайк; напоминание о комментарии уже есть (кнопка и `/comments`).
- `backend/src/mailings/mailing-templates.catalog.ts` — удалить текст `mail.likes`, поправить счёт в комментарии (станет 6 текстов на 5 рассылок); `backend/src/auth/permissions.ts` — удалить `mail.likes` из `MAILINGS`, hint `mail.comments` без «Отдельно от лайков»; комментарии `mailing-schedules.catalog.ts:15`, `mailing-recipients.service.ts:66`, `frontend/src/pages/mailings/ui/mailing-row.tsx:50`.
- `backend/src/whatsapp/whatsapp.util.ts` + spec — удалить мёртвый `buildReminderText` (текст «поставьте лайк», вызовов нет); `backend/.env.example:100` — WhatsApp без «поставь лайк».
- Спеки: `telegram-commands.service.spec.ts` (убрать `LikesService`, `handleCheck`, оба `buildPostNotification`, провайдеры шаблонов/каналов; добавить проверку, что `HELP` не содержит `/check`, `/notify`, «лайк»), `mailing-templates.service.spec.ts` / `mailings-overview.service.spec.ts` / `mailing-schedules.service.spec.ts` — фикстуры `mail.likes` → `mail.comments` (ожидаемый текст рендера — из шаблона `mail.comments`), в overview добавить, что `mail.likes` нет среди строк; `whatsapp.util.spec.ts`.
- Frontend: `features/instagram-connection/ui/instagram-connection-body.tsx:76` — меняемая ветка `kind === 'ok'` идёт через новые ключи в `ru.json`/`ky.json` (правило CLAUDE.md: новый текст — ключом в оба каталога, не литералом): `instagram.sessionActive` («Сессия активна. Проверка подписок и сбор Reels работают.») и `instagram.sessionActiveAs` («Сессия активна — @{{username}}. Проверка подписок и сбор Reels работают.»), кыргызский — перевод, не копия. Две соседние неизменяемые строки `detail` (`expired`, fallback) остаются литералами — их перевод вне задачи. Тест `/Сессия активна/` в `instagram-connection-body.test.tsx` остаётся зелёным; `instagram.dialogDescription` и `about.ssiInstrumentDlyaProverki` в `ru.json`/`ky.json` — назначение без лайков (кыргызский перевод, не копия русского); `shared/store/instagram-modal-store.ts` — комментарий «like-check flow» → проверка подписки.
- Документация: `CLAUDE.md` — контур 1 («посты компании и комментарии сотрудников под ними: кто прокомментировал, напоминание остальным»), критичный путь 4 → «Проверка подписок — cookie-сессия; протухшие куки открывают диалог обновления», «Внешние API» (бот без «проверки лайков», приватный API — подписки, хэштеги); `docs/ARCHITECTURE.md` (строки 11, 25, 70, 73, 184); `docs/INSTAGRAM_GRAPH.md:5–6`; `docs/ROLES.md:122`; `STRUCTURE.md` (likes/, instagram.service, telegram-*, whatsapp.util, миграции); `MEMORY.md` — дополнить запись фазы 1.

**Acceptance criteria:**
- [ ] `grep -rniE "likers|getPostLikers|LikesService|mail\.likes|formatCheckResult|handleCheck|buildPostNotification|shortcodeToMediaId" backend/src frontend/src` находит только файлы в `backend/src/migrations/` (исторические `1781300000000`, `1786100000000` и обе новые).
- [ ] `POST /likes/check` → 404; бот отвечает на `/check` и `/notify` как на неизвестные команды, `/help` их не показывает; `/comments`, `/add`, `/list`, `/remove`, `/link`, `/newpassword` работают.
- [ ] Каталог рассылок, матрица ролей и «Рассылки» не содержат `mail.likes`; сохранение прав роли после миграции не падает на «Неизвестные права».
- [ ] Подписки (`isFollowerOf`), автовход, скрапер — тесты зелёные, код не тронут.
- [ ] Миграция run/revert/run проходит; после up в `role_permission` и `mailing_template` нет `mail.likes`.
- [ ] Тесты, lint, build зелёные (backend и frontend); backend стартует без ошибок DI.

**Implementation outline:**
1. Миграция `DropLikesMailing`.
2. Удалить `likes/`, likers из `InstagramService`, команды и форматтер бота, `mail.likes` из каталогов, `buildReminderText`.
3. Почистить импорты модулей Telegram; поправить спеки.
4. Backend lint/test/build, затем `npm run start:dev` — убедиться в «Nest application successfully started» (DI-ошибки build не ловит).
5. Frontend-тексты и i18n, lint/test/build.
6. Миграция run/revert/run; ручная проверка бота на тестовом боте `@notify_test11_bot` (не на боевом).
7. Документация фазы, self-review.

**Test strategy:**
- Unit (Jest): `telegram-commands.service.spec.ts` — `/comments` и регистрация зелёные, `HELP` без удалённых команд; `mailings-overview.service.spec.ts` — `mail.comments` ручная, `mail.likes` отсутствует, порядок строк = `MAILINGS`; `mailing-templates.service.spec.ts` — рендер/валидация подстановок на `mail.comments`; `permissions.spec.ts` — проходит без правок; `whatsapp.util.spec.ts` — без `buildReminderText`.
- Unit (Jest): `instagram.util.spec.ts` — только `extractShortcode`.
- Unit (Vitest): `instagram-connection-body.test.tsx` — новый текст статуса (через ключ `instagram.sessionActiveAs`); `locales.test.ts` — паритет ru/ky, новые ключи переведены.
- Manual: локально бот `@notify_test11_bot` — `/help`, `/check <url>`, `/notify <url>`, `/comments <url>`; страница «Роли» — сохранить права роли; страница «Рассылки» — нет «Напоминание поставить лайк».

---

## Assumptions (проверено)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | `likes/` используют только `app.module`, `telegram.module`, `TelegramCommandsService` | `grep LikesModule\|LikesService backend/src` | ✅ |
| 2 | `getPostLikers` вызывают только `LikesService` и `MonitoringService.checkLikes` | `grep getPostLikers` | ✅ |
| 3 | `lastCheckedAt` пишет только `checkLikes`; читают карточка, страница поста, post-reminder (версия превью) | `grep lastCheckedAt backend/src frontend/src` | ✅ |
| 4 | Превью качается один раз (`applyMedia` при пустом `thumbnailMime`), поэтому `commentsCheckedAt` как `version` только обновляет кэш | `Read monitoring-graph.service.ts` | ✅ |
| 5 | Graph-путь не отдаёт `INSTAGRAM_SESSION_EXPIRED` (ошибки — 503/502 с `INSTAGRAM_GRAPH_*`), `downloadImage` глотает ошибки | `Read instagram-graph.errors.ts`, `instagram.service.ts:276` | ✅ |
| 6 | Диалог cookie по ошибке нужен и дальше в `account-subscription.tsx` (подписки) | `grep isInstagramSessionExpired frontend/src` | ✅ |
| 7 | `/notify` рендерит `mail.likes` («поддержите его 👍»), подписку не проверяет | `Read telegram-commands.service.ts:317`, `mailing-templates.catalog.ts:66` | ✅ |
| 8 | Строки `mail.likes` в `role_permission` выдала `SeedMailingSubscriptions1786100000000`; `setPermissions` отклоняет неизвестные коды → без миграции сохранение роли ломается | `Read` миграции, `roles.service.ts:235` | ✅ |
| 9 | `mail.likes` не в `SCHEDULABLE_MAILINGS`, строк в `mailing_schedule` быть не может | `Read mailing-schedules.catalog.ts`, spec `timeOf('mail.likes')` → 404 | ✅ |
| 10 | `/posts/:id` (post-reminder) — цель ссылок напоминания о комментарии | `monitoring.service.ts` `link: /posts/${post.id}` в `remindNonCommenters` | ✅ |
| 11 | `kpd`, `accounts`, плитки мониторинга, расписания и обзор рассылок от лайков не зависят (кроме фикстур в спеках) | `grep` по модулям, `monitoring-page.tsx` | ✅ |
| 12 | `monitoring.likes` нужен скраперу | `viral-video-card.tsx:117` | ✅ |
| 13 | `synchronize: false`, прод накатывает миграции в `deploy.yml` (`npm run migration:run`) | `typeorm.config.ts:24`, `.github/workflows/deploy.yml:81` | ✅ |
| 14 | Последняя миграция — `1793300000000`, новые номера больше; `1793400000000`/`1793410000000` заняты планом `remove-pin-phone-login.md`, поэтому здесь `1793500000000`/`1793500000100` | `ls backend/src/migrations`, `grep 1793 .claude/plans/remove-pin-phone-login.md` | ✅ |
| 15 | `monitored_post.mediaId` никто не читает; пишет только `MonitoringGraphService.upsertMedia`; `shortcodeToMediaId` вызывают только `upsertMedia` и `InstagramService.getPostLikers` | `grep -rnw "mediaId\|shortcodeToMediaId" backend/src` | ✅ |
| 16 | `permissions.spec.ts` считает `@RequirePermission(` в `monitoring.controller.ts` (сейчас 6, у `remind` декоратор есть) | `Read auth/permissions.spec.ts:69-96` | ✅ (ожидание правится на 5) |

---

## Out of scope (явно не делаем)

- Модуль `whatsapp/` целиком (без потребителей, кроме статуса) — удаляется только мёртвый `buildReminderText`.
- Счётчики `likes` у Reels в скрапере (`scraped_video`) — это метрика виральности, не проверка лайков.
- Открытие диалога на вкладке «Официальный API» по ошибкам токена Graph.
- Правка исторических миграций (`1781300000000`, `1781800000000`, `1786100000000`) и исторических записей `MEMORY.md`.
- Перевод на i18n литералов в `instagram-connection-body.tsx`.
- Коммит, пуш, выкатка.

---

## Risks / Unknowns

- **Необратимая потеря данных** (лайкнувшие, история лайков, свои тексты `mail.likes`) — перед выкаткой снять `pg_dump` таблиц `monitored_post`, `monitored_post_snapshot`, `mailing_template`, `role_permission`; в MEMORY и сводке для пользователя написать это явно.
- **Команды `/check`, `/notify` в меню BotFather** — код их не регистрирует (`bot-commands.ts` — только команды сотрудника, `setMyCommands` по языкам), но меню, прописанное в BotFather, останется до ручной правки. Действие пользователя (в итоговой сводке и в `MEMORY.md` — явной инструкцией): в BotFather `/mybots` → бот → Edit Bot → Edit Commands — убрать `/check` и `/notify` у ОБОИХ ботов: тестового `@notify_test11_bot` и боевого `@ssi_gp_kg_bot` (боевой — после выкатки фазы 2). Агент сам в BotFather не ходит.
- **DI после удаления импортов `TelegramModule`** — unit-тесты не поднимают модуль; митигация — запуск backend локально (шаг 4 фазы 2).
- **Красный lint, выглядящий зелёным** — `npm run lint` запускать без пайпа в `tail` (код выхода конвейера — от `tail`).
- **Незакоммиченная Graph-задача в том же дереве** — правки ложатся поверх; перед стартом сверить, что её гейты зелёные, чтобы чужие падения не приписать этой задаче.

---

## Golden Rule compliance

- ✅ Каждая фаза production-ready и выкатываема отдельно (после фазы 1 бот ещё проверяет лайки через `likes/` — согласованное рабочее состояние)
- ✅ Нет stub/MVP/placeholder паттернов
- ✅ Vertical slices: «мониторинг» (БД → API → веб) и «бот + cookie + рассылка» (БД → бот → каталоги → веб-тексты)
- ✅ Миграция в той же фазе, что и код, который её требует; тесты и документация внутри фаз
- ✅ Claude-scale эстимация
```

---

## Assumption Register

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | Потребители `MonitoredThumbnail` — карточка и post-reminder; страница поста превью не рендерит | `grep -rln MonitoredThumbnail frontend/src` → card, post-reminder-page, index, сам компонент | ✅ (поручение называло и страницу поста — её нет среди потребителей, отражено в плане) |
| 2 | Ни один тест не опирается на `version` | `grep version frontend/src`; фикстуры card/page/post-reminder — `hasThumbnail: false`; отдельного теста thumbnail нет | ✅ |
| 3 | Превью качается один раз | `monitoring-graph.service.ts:299` `if (!post.thumbnailMime)` | ✅ |
| 4 | Без `version` переход `hasThumbnail` false→true всё ещё грузит превью | deps эффекта `[id, hasThumbnail, …]` | ✅ |
| 5 | Grep-критерий фазы 2 после плана оставит только миграции | `grep -rliE …` — все текущие совпадения вне миграций покрыты шагами плана (включая `telegram-reminder.util.ts:4`, `types.ts`, `copyNonLikers`) | ✅ |
| 6 | `timeOf('mail.likes')` → `mail.comments` в `mailing-schedules.service.spec.ts:118` остаётся 404 | `mail.comments` не в `SCHEDULABLE_MAILINGS` | ✅ |
| 7 | `checked` уже есть в detail; ключ `monitoring.netAktivnyhPolzovateleyDlya` существует и не в списке удаления | `monitoring.service.ts:46`, `ru.json:465`/`ky.json:457` | ✅ |
| 8 | Ключ `monitoring.commentsCheckedAt` есть в ru/ky для подписи карточки | `ru.json:481` | ✅ |

---

## Findings by Dimension

### A1 (решение владельца по Unresolved A1 iter1)
- **Where:** Phase 1 — карточка, `monitored-thumbnail.tsx`, post-reminder; Assumption #4.
- **Problem:** план передавал `version = commentsCheckedAt` — превью перекачивалось бы после каждого тика крона (15 мин), хотя оно неизменно.
- **Applied:** Yes — проп `version` удаляется из `Props`, деструктуризации и deps эффекта; JSDoc переписывается; у обоих потребителей проп не передаётся; добавлен acceptance-критерий (grep `version=` пуст); Assumption #4 обновлён. Тесты не меняются.

Остальные dimensions — чисто: правки iter1 согласованы с текстом и кодом, шаги исполнимы без додумывания.

---

## Applied Fixes (summary)

- **[A1]** Проп `version` у `MonitoredThumbnail` удалён совсем (компонент + карточка + post-reminder), критерий приёмки и assumption обновлены.

---

## Unresolved

Нет.

---

## Verdict Rationale

Единственная правка — обязательное решение владельца по A1; новых багов, падений тестов/сборки/линта или неисполнимых шагов не найдено.

---

## Next Action

/ship-it по .claude/plans/remove-likes-check.md
