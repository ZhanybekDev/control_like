# Plan Review — remove-likes-check (iter1)

**Timestamp:** 2026-11-08 17:00:00
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** MEDIUM
**Plan source:** .claude/plans/remove-likes-check.md
**Files touched (по плану):** ~60
**Probed assumptions:** 34
**Failed assumptions:** 2 (permissions.spec «без правок»; instagram.util «shortcodeToMediaId нужен Graph-вставке» — снят решением владельца)
**Applied fixes:** 10

---

## Original Plan (snapshot)

```
# Plan: Убрать проверку лайков

**Goal:** В приложении не остаётся ни одной функции про лайки (сбор лайкнувших, счётчики, история, статусы, напоминания, рассылка `mail.likes`, команды бота `/check` и `/notify`); мониторинг показывает только посты и комментарии, данные о лайках удалены из БД.

**Context:** Посты и комментарии уже переведены на официальный API (незакоммиченная задача `.claude/plans/instagram-graph-comments.md` в этом же рабочем дереве — план строится поверх него). Лайки остались единственной причиной ходить в закрытый `/media/{id}/likers/` по cookie-сессии. Решения пользователя зафиксированы: колонки `likers`, `likersFetched`, `totalLikes` и таблица `monitored_post_snapshot` удаляются миграцией (down восстанавливает схему, не данные); лайки убираются целиком. Cookie-сессия, автовход, подписки (`isFollowerOf`, `subscription.*`), скрапер Reels и всё про комментарии остаются.

**Research:** skipped (removal).

**Total estimate:** 2.5–3.5 часа (1 сессия Claude Code)

**Branch:** продолжаем `feature/instagram-graph-comments` в `~/Desktop/ССИ/control_like` поверх незакоммиченных изменений (удаление переписывает те же файлы мониторинга). Коммиты — только по команде пользователя, отдельно от коммита Graph-задачи.

---

## Phase 1: Мониторинг без лайков (БД → API → веб)

**Estimate:** 1.5–2 часа

**What changes:**
- `backend/src/migrations/1793400000000-DropMonitoredPostLikes.ts` — up: `DROP TABLE "monitored_post_snapshot"`; `ALTER TABLE "monitored_post" DROP COLUMN` для `likers`, `likersFetched`, `totalLikes`, `lastCheckedAt`. down: вернуть колонки ровно как в `1781300000000` (`integer NOT NULL DEFAULT 0` ×2, `jsonb NOT NULL DEFAULT '[]'`, `TIMESTAMP` nullable) и таблицу с `PK_monitored_post_snapshot`, `IDX_monitored_post_snapshot_post`, `FK_monitored_post_snapshot_post … ON DELETE CASCADE` (без seed-вставки). Комментарий в шапке по образцу `1787100000000`: данные необратимо удаляются, down возвращает только структуру, вернуть данные можно лишь из дампа.
- `backend/src/monitoring/entities/monitored-post-snapshot.entity.ts` — удалить.
- `backend/src/monitoring/entities/monitored-post.entity.ts` — убрать 4 колонки; поправить комментарии класса, `igMediaId` (про «проверку лайков») и `commentsCheckedAt` («отдельно от лайков»).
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
- Тесты backend: `monitoring.service.spec.ts`, `monitoring-graph.service.spec.ts` (см. Test strategy).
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
- [ ] `GET /monitoring/:id/history` и `POST /monitoring/:id/remind` → 404.
- [ ] «Обновить данные» и «Добавить» не обращаются к `InstagramService` (в `MonitoringService` его нет).
- [ ] Страница поста: только комментарии; без активных аккаунтов — подсказка; копирование не прокомментировавших работает; таймлайна нет, `/history` не запрашивается.
- [ ] Карточка: число комментариев, время проверки комментариев, одна кнопка напоминания (о комментарии).
- [ ] Миграция: `migration:run` → `migration:revert` → `migration:run` на локальной БД из `backend/.env` без ошибок; после revert схема `monitored_post`/`monitored_post_snapshot` совпадает с прежней.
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
- Unit (`monitoring-graph.service.spec.ts`): `LIKE_COLUMNS` → allowlist Graph-колонок; каждый `repo.update` пишет только `igMediaId, caption, takenAt, commentCount, thumbnail, thumbnailMime, comments, commentsCheckedAt`.
- Unit (Vitest + RTL): `monitored-post-card.test.tsx` — нет лайков и кнопки «Отправить напоминание», есть время проверки комментариев, тесты напоминания о комментарии сохранены; `monitoring-post-page.test.tsx` — фикстуры в новой форме, удалить тесты лайков, копирование не прокомментировавших из `nonCommenters`, подсказка при `checked: 0`, нет запроса `/history`, ошибка «Обновить данные» показывается текстом и не открывает диалог Instagram (`useInstagramModalStore.getState().open === false`); `mutations.test.tsx` — refresh/add перечитывают список и пост после ошибки, ключ истории удалён; `post-reminder-page.test.tsx` — один сценарий; `locales.test.ts` — зелёный.
- Manual: локально (backend :3100, frontend dev) открыть мониторинг → пост → «Обновить данные» с вставленным Graph-токеном или без него (503 «не подключён» текстом, без диалога cookie); `curl` на `/history` и `/remind` → 404.

---

## Phase 2: Бот, cookie-путь и рассылка `mail.likes`

**Estimate:** 1–1.5 часа

**What changes:**
- `backend/src/migrations/1793400000100-DropLikesMailing.ts` — up: `DELETE FROM "role_permission" WHERE "permission" = 'mail.likes'`, `DELETE FROM "mailing_template" WHERE "code" = 'mail.likes'` (прецедент — `1787100000000` для `mail.checkin`). `mailing_schedule` не трогается: `mail.likes` никогда не была в `SCHEDULABLE_MAILINGS`, сохранить для неё время сервис не даёт. down: снова выдать `mail.likes` всем ролям (`INSERT … SELECT r."id", 'mail.likes' FROM "role" r ON CONFLICT DO NOTHING`, как в `SeedMailingSubscriptions`), иначе откат кода молча оставил бы напоминание без получателей; свой текст шаблона не восстанавливается — сказать в комментарии.
- `backend/src/likes/` — удалить модуль целиком (controller, service, spec, dto); убрать из `app.module.ts` и `telegram/telegram.module.ts`.
- `backend/src/instagram/instagram.service.ts` — удалить `IgLiker`, `PostLikers`, `LikersResponse`, `getPostLikers`, `fetchLikers`, `requestLikers`, импорты `BadGatewayException`, `extractShortcode`, `shortcodeToMediaId`. `mobileHeaders`, `MOBILE_API_BASE`, `NotFoundException`, `ensureWwwClaim` остаются (хэштеги, подписки). `instagram.util.ts` остаётся (`extractShortcode` — мониторинг, `shortcodeToMediaId` — Graph-вставка `mediaId`).
- `backend/src/telegram/telegram-commands.service.ts` — удалить `handleCheck`, `buildPostNotification`, `NotificationRecipient`, `PostNotification`, зависимости `LikesService`, `MailingTemplatesService`, `NotificationChannelService`, импорт `reminderValues`; `HELP`: первая строка без «проверки лайков», убрать строки `/check` и `/notify`.
- `backend/src/telegram/telegram-bot.service.ts` — удалить `bot.command('check')`, `bot.command('notify')`, `runNotify`, зависимость `channels`.
- `backend/src/telegram/telegram.formatter.ts` — удалить `formatCheckResult` и импорт `LikeCheckResult`.
- `backend/src/telegram/telegram.module.ts` — убрать `LikesModule`; `MailingsModule` и `NotificationsModule` убрать, если после удаления ни один провайдер модуля их не внедряет (проверить grep + запуском).
- `backend/src/telegram/telegram-reminder.util.ts` — комментарий: шаблон только `mail.comments`.
- `/notify` удаляется, а не перевязывается: она рассылает шаблон `mail.likes` («поддержите пост 👍») всем активным — это напоминание про лайк; напоминание о комментарии уже есть (кнопка и `/comments`).
- `backend/src/mailings/mailing-templates.catalog.ts` — удалить текст `mail.likes`, поправить счёт в комментарии (станет 6 текстов на 5 рассылок); `backend/src/auth/permissions.ts` — удалить `mail.likes` из `MAILINGS`, hint `mail.comments` без «Отдельно от лайков»; комментарии `mailing-schedules.catalog.ts:15`, `mailing-recipients.service.ts:66`, `frontend/src/pages/mailings/ui/mailing-row.tsx:50`.
- `backend/src/whatsapp/whatsapp.util.ts` + spec — удалить мёртвый `buildReminderText` (текст «поставьте лайк», вызовов нет); `backend/.env.example:100` — WhatsApp без «поставь лайк».
- Спеки: `telegram-commands.service.spec.ts` (убрать `LikesService`, `handleCheck`, оба `buildPostNotification`, провайдеры шаблонов/каналов; добавить проверку, что `HELP` не содержит `/check`, `/notify`, «лайк»), `mailing-templates.service.spec.ts` / `mailings-overview.service.spec.ts` / `mailing-schedules.service.spec.ts` — фикстуры `mail.likes` → `mail.comments` (ожидаемый текст рендера — из шаблона `mail.comments`), в overview добавить, что `mail.likes` нет среди строк; `whatsapp.util.spec.ts`.
- Frontend: `features/instagram-connection/ui/instagram-connection-body.tsx:76` — «Проверка подписок и сбор Reels работают.» (соседние строки `detail` тоже литералы — перевод блока на i18n вне задачи); `instagram.dialogDescription` и `about.ssiInstrumentDlyaProverki` в `ru.json`/`ky.json` — назначение без лайков (кыргызский перевод, не копия русского); `shared/store/instagram-modal-store.ts` — комментарий «like-check flow» → проверка подписки.
- Документация: `CLAUDE.md` — контур 1 («посты компании и комментарии сотрудников под ними: кто прокомментировал, напоминание остальным»), критичный путь 4 → «Проверка подписок — cookie-сессия; протухшие куки открывают диалог обновления», «Внешние API» (бот без «проверки лайков», приватный API — подписки, хэштеги); `docs/ARCHITECTURE.md` (строки 11, 25, 70, 73, 184); `docs/INSTAGRAM_GRAPH.md:5–6`; `docs/ROLES.md:122`; `STRUCTURE.md` (likes/, instagram.service, telegram-*, whatsapp.util, миграции); `MEMORY.md` — дополнить запись фазы 1.

**Acceptance criteria:**
- [ ] `grep -rniE "likers|getPostLikers|LikesService|mail\.likes|formatCheckResult|handleCheck|buildPostNotification" backend/src frontend/src` находит только исторические миграции (`1786100000000`, новые миграции).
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
- Unit (Vitest): `instagram-connection-body.test.tsx` — новый текст статуса; `locales.test.ts` — паритет ru/ky.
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
| 14 | Последняя миграция — `1793300000000`, новые номера больше | `ls backend/src/migrations` | ✅ |

---

## Out of scope (явно не делаем)

- Колонка `monitored_post.mediaId` (приватный pk, NOT NULL) — остаётся, хотя после удаления лайков не читается; только комментарий в entity.
- Модуль `whatsapp/` целиком (без потребителей, кроме статуса) — удаляется только мёртвый `buildReminderText`.
- Счётчики `likes` у Reels в скрапере (`scraped_video`) — это метрика виральности, не проверка лайков.
- Открытие диалога на вкладке «Официальный API» по ошибкам токена Graph.
- Правка исторических миграций (`1781300000000`, `1781800000000`, `1786100000000`) и исторических записей `MEMORY.md`.
- Перевод на i18n литералов в `instagram-connection-body.tsx`.
- Коммит, пуш, выкатка.

---

## Risks / Unknowns

- **Необратимая потеря данных** (лайкнувшие, история лайков, свои тексты `mail.likes`) — перед выкаткой снять `pg_dump` таблиц `monitored_post`, `monitored_post_snapshot`, `mailing_template`, `role_permission`; в MEMORY и сводке для пользователя написать это явно.
- **Команды `/check`, `/notify` могли быть вручную прописаны в BotFather** — код их не регистрирует (`bot-commands.ts` — только команды сотрудника), но меню в Telegram останется до ручной правки; сказать пользователю.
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
| 1 | LikesModule/LikesService используют только app.module, telegram.module, TelegramCommandsService (+spec, formatter type) | grep | ✅ |
| 2 | getPostLikers — только LikesService и MonitoringService.checkLikes | grep | ✅ |
| 3 | lastCheckedAt читают карточка, страница поста, post-reminder; пишет checkLikes | grep frontend/backend | ✅ |
| 4 | MonitoredPostSnapshot — только monitoring.module/service/spec | grep | ✅ |
| 5 | monitored_post_snapshot DDL (PK/IDX/FK CASCADE) в 1781800000000 | Read | ✅ |
| 6 | Колонки likers/likersFetched/totalLikes/lastCheckedAt/mediaId в 1781300000000 | Read | ✅ |
| 7 | mediaId: читателей нет; пишет только MonitoringGraphService.upsertMedia | grep -w mediaId | ✅ |
| 8 | shortcodeToMediaId: только upsertMedia + InstagramService.getPostLikers (+util.spec, graph spec) | grep | ✅ |
| 9 | mail.likes в БД: role_permission (1786100000000), mailing_template (код из каталога); mailing_schedule невозможен (не в SCHEDULABLE); custom_mailing/notification кодов рассылок не хранят | Read миграций | ✅ |
| 10 | Прецедент 1787100000000 (DELETE role_permission/mailing_template, честный down) | Read | ✅ |
| 11 | setPermissions отклоняет неизвестные коды | roles.service.ts:238 | ✅ |
| 12 | permissions.spec.ts «проходит без правок» | Read permissions.spec.ts:69-96: monitoring.controller.ts ожидается 6 @RequirePermission, remind имеет декоратор | ❌ → fix C1 |
| 13 | TelegramBotService.channels используется только в runNotify | grep | ✅ |
| 14 | MailingsModule/NotificationsModule в TelegramModule нужны только для /notify | grep imports telegram/*.ts | ✅ |
| 15 | bot-commands.ts не регистрирует /check, /notify | Read | ✅ |
| 16 | HELP содержит /check и /notify | Read | ✅ |
| 17 | formatCheckResult — единственный потребитель LikeCheckResult в форматтере | grep | ✅ |
| 18 | INSTAGRAM_POST_URL_REGEX остаётся используемым (handleComments, add-post.dto) | grep | ✅ |
| 19 | reminderValues остаётся используемым (monitoring.service) | grep | ✅ |
| 20 | entities/like-check без потребителей | grep | ✅ |
| 21 | i18n ключи удаления существуют в ru/ky; monitoring.likes нужен viral-video-card | python json + grep | ✅ |
| 22 | monitoring.commentsCheckedAt существует (ru/ky) | json | ✅ |
| 23 | locales.test.ts ожидает 'monitoring.layk' в untranslated | Read :91 | ✅ |
| 24 | monitoring-post-page: MonitoredPostTimeline, ParticipantsSummary, STATUS_META, CopyNonLikersButton, REMINDER_LIKE_REQUEST_KEY существуют | Read | ✅ |
| 25 | CommentsSummary возвращает null при checked===0 (подсказку показывал ParticipantsSummary) | Read | ✅ |
| 26 | monitored-posts widget открывает модалку по isInstagramSessionExpired в onAdd/onSync | grep | ✅ |
| 27 | isInstagramSessionExpired нужен account-subscription | grep | ✅ |
| 28 | formatRemindResult используется только карточкой; format.test.ts его не тестирует | grep | ✅ |
| 29 | Frontend summary-поля лайков вне monitoring не читаются (monitoring-page, тесты) | grep | ✅ |
| 30 | GraphPostPatch пишет igMediaId, caption, takenAt, commentCount, thumbnail*, + comments/commentsCheckedAt | Read | ✅ |
| 31 | whatsapp buildReminderText без вызовов; .env.example:99 «поставь лайк» | grep | ✅ |
| 32 | instagram-connection-body.tsx:76 литерал про лайки; тест проверяет /Сессия активна/ | Read | ✅ |
| 33 | Последняя миграция 1793300000000 | ls | ✅, но 1793400000000/1793410000000 заняты планом remove-pin-phone-login → C4 |
| 34 | instagram.util.ts остаётся целиком (shortcodeToMediaId — Graph-вставка) | решение владельца #1 + grep | ❌ (снято) → C2 |

---

## Findings by Dimension

### D1. Domain Model Audit
- C2: mediaId (решение владельца) не был в миграции/entity/insert/фикстурах.
- C3: down для `mediaId character varying NOT NULL` на непустой таблице падает без бэкфилла.

### D6. Failure Mode Analysis
- C3 (см. выше): `migration:revert` на любой реальной БД (есть строки monitored_post) упал бы.
- C4: коллизия меток миграций с параллельным планом remove-pin-phone-login (1793400000000).

### D11. Output Verification
- C1: permissions.spec.ts упадёт (ожидание 6 для monitoring.controller.ts), план утверждал «проходит без правок».
- C5: acceptance-grep фазы 2 не учитывал 1781300000000 (содержит likers) → ложный красный критерий.

### D5. Input/Output Waste (advisory, не применено)
- A1: `version` превью → `commentsCheckedAt` меняется каждым кроном (15 мин) для постов моложе 14 дней → при каждом перечитывании списка после тика превью этих постов скачиваются заново. Превью пишется один раз (applyMedia только при пустом thumbnailMime), перезагрузку при появлении превью уже даёт зависимость `hasThumbnail`. Технически работает; можно убрать проп `version` целиком. Оставлено на решение исполнителя/владельца.

---

## Hard Rules Violations

### H1. Новый текст литералом в компоненте
- **Rule:** CLAUDE.md, Tech Stack: «новый текст добавляется ключом в оба файла, а не литералом в компоненте».
- **Where in plan:** Фаза 2, Frontend, instagram-connection-body.tsx:76 («перевод блока на i18n вне задачи»).
- **Fix applied:** меняемая ветка `ok` — через ключи `instagram.sessionActive` / `instagram.sessionActiveAs` в ru/ky; неизменяемые соседние литералы остаются.

---

## Critical Findings

### C1. permissions.spec.ts упадёт
- **Dimension:** 11
- **Where:** Фаза 1/2 Test strategy («permissions.spec.ts — проходит без правок»)
- **Problem:** тест `should_keep_every_route_that_was_guarded_before_the_migration` считает `@RequirePermission(` в monitoring.controller.ts = 6; удаление `POST :id/remind` даёт 5.
- **Recommendation:** ожидание 6 → 5 с комментарием в фазе 1.
- **Applied:** Yes

### C2. mediaId — решение владельца
- **Where:** Фаза 1 миграция/entity/graph-insert/спеки; Фаза 2 instagram.util; Out of scope
- **Applied:** Yes — колонка в up, entity, insert, фикстуры row() обоих спеков, переименование теста вставки; в фазе 2 удаление shortcodeToMediaId + SHORTCODE_ALPHABET + describe в util.spec; пункт снят из Out of scope; acceptance-grep дополнен.

### C3. down миграции фазы 1 не исполним для mediaId NOT NULL
- **Applied:** Yes — ADD nullable → бэкфилл копией алгоритма в файле миграции → SET NOT NULL; acceptance: revert на непустой таблице.

### C4. Коллизия меток миграций
- **Problem:** remove-pin-phone-login.md занимает 1793400000000 (RemoveEmployeePin) и 1793410000000; этот план брал 1793400000000/1793400000100.
- **Applied:** Yes — 1793500000000 / 1793500000100.

### C5. Acceptance-grep фазы 2
- **Applied:** Yes — «только файлы в backend/src/migrations/», добавлен shortcodeToMediaId.

### C6. TelegramModule — условное удаление импортов
- **Problem:** формулировка «убрать, если…» при уже проверяемом факте.
- **Applied:** Yes — grep подтверждает: MailingsModule и NotificationsModule убираются безусловно (подтверждение запуском остаётся).

---

## Missing Steps (applied)

- M1. Решения владельца 1–4 записаны в Context.
- M2. BotFather: ручное удаление /check и /notify у @notify_test11_bot и @ssi_gp_kg_bot — инструкция в Risks (+ в MEMORY и итоговую сводку).
- M3. Тест-стратегия: instagram.util.spec.ts, permissions.spec.ts.

---

## Applied Fixes (summary)

- [C1] permissions.spec: monitoring.controller.ts 6 → 5
- [C2] mediaId удаляется: миграция, entity, upsertMedia, фикстуры, тест; shortcodeToMediaId/SHORTCODE_ALPHABET + тесты удаляются в фазе 2; снято из Out of scope
- [C3] down: бэкфилл mediaId копией алгоритма перед SET NOT NULL
- [C4] метки миграций 1793500000000 / 1793500000100
- [C5] acceptance-grep по migrations/
- [C6] TelegramModule: убрать MailingsModule и NotificationsModule безусловно
- [H1] статус cookie-сессии через i18n-ключи ru/ky
- [M1] решения владельца в Context
- [M2] BotFather-инструкция для обоих ботов
- [M3] тесты util/permissions в стратегии

---

## Unresolved (требует решения пользователя)

- [A1] `version` превью = `commentsCheckedAt` → лишние перезагрузки превью после каждого тика крона; проп `version` можно удалить (превью неизменно после первой загрузки). Не баг, не применено.

---

## Verdict Rationale

Галлюцинаций нет: все файлы, методы, колонки, ключи i18n и эндпойнты существуют. Найдены падение permissions.spec, неисполнимый down для mediaId (после решения владельца), коллизия меток миграций с параллельным планом и нарушение правила i18n — всё исправимо патчем, применено.

---

## Next Action

/ship-it по обновлённому плану.
