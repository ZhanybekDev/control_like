# Plan Review — remove-likes-check (iter4, контрольная)

**Timestamp:** 2026-11-08 18:05:00
**Verdict:** `APPROVE`
**Complexity:** MEDIUM
**Plan source:** .claude/plans/remove-likes-check.md
**Files touched (по плану):** ~60
**Probed assumptions:** 24
**Failed assumptions:** 0
**Applied fixes:** 0

Фокус итерации (по заданию): захардкоженные размеры/счётчики/снапшоты в тестах всего репозитория, справка бота и её тесты, e2e (playwright), locales.test.ts; затем прогон плана как исполнитель. Исправленное в iter1–3 не пересматривалось.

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
  - `ui/monitored-post-card.tsx` — убрать счётчик лайков, кнопку «Отправить напоминание» и её результат; остаются комментарии, «Напомнить о комментарии», удаление; подпись «Проверено» → `t('monitoring.commentsCheckedAt', {date})` по `commentsCheckedAt`; у `<MonitoredThumbnail>` убрать `version={post.lastCheckedAt}` (ничем не заменять);
  - `ui/monitored-thumbnail.tsx` — **проп `version` удалить совсем** (решение владельца по A1 iter1): из `Props` вместе с комментарием над ним, из деструктуризации, из зависимостей эффекта (`[id, hasThumbnail]`); JSDoc — без «re-fetches when `version` changes … stale-cache after a refresh», объяснить, что превью скачивается один раз (`applyMedia` пишет его только при пустом `thumbnailMime`) и не меняется, а `version = commentsCheckedAt` перекачивало бы blob после каждого тика крона (15 мин). Переход `hasThumbnail` false→true (превью докачалось позже) по-прежнему перезапускает загрузку. Потребители (`grep -rn "MonitoredThumbnail" frontend/src`) — только карточка и `post-reminder-page.tsx`; страница поста `monitoring-post-page.tsx` превью не рендерит. Тесты на `version` не опираются (во всех фикстурах `hasThumbnail: false`), правки тестов не нужны; `index.ts` — экспорты.
- `frontend/src/entities/like-check/` — удалить целиком (потребителей нет).
- `frontend/src/pages/monitoring-post/ui/monitoring-post-page.tsx` — удалить `MonitoredPostTimeline`, `ParticipantsSummary`, `ParticipantRow`, `STATUS_META`, `CopyNonLikersButton`, `REMINDER_LIKE_REQUEST_KEY` и лишние импорты. `CommentsSummary` при `checked === 0` показывает `monitoring.netAktivnyhPolzovateleyDlya` (сейчас это делала карточка лайков, без неё страница стала бы пустой). `CopyNonCommentersButton` берёт `post.nonCommenters`. Кнопка «Обновить данные» остаётся: Graph-обновление метаданных и комментариев; ошибка показывается текстом, диалог cookie по ошибке больше не открывается (Graph не отдаёт `INSTAGRAM_SESSION_EXPIRED`).
- `frontend/src/widgets/monitored-posts/ui/monitored-posts.tsx` — убрать `openInstagramModal` из `onAdd`/`onSync` (оба пути только Graph).
- `frontend/src/pages/post-reminder/ui/post-reminder-page.tsx` — остаётся (цель ссылок `/posts/:id` из `mail.comments`); у `<MonitoredThumbnail>` убрать `version={post.data.lastCheckedAt}` (проп удалён); тест — только сценарий комментария.
- `frontend/src/shared/i18n/locales/{ru,ky}.json` — удалить `monitoring.{remindAllConfirm, sendReminder, istoriyaLaykov, istoriyaPoyavitsyaPoslePervogo, kakMenyalosObscheeChislo, ktoPostavilLayk, layk, likesNotChecked, likesNotCheckedHint, uchastniki}`, `monitoringPost.{liked, notLiked, unknown, reminderLike, copyNonLikers}`; `monitoring.postsHint` — «Посты аккаунта компании и комментарии под ними» (+ky). `monitoring.likes` НЕ трогать (его использует `viral-video-card`). `shared/i18n/locales.test.ts` — убрать `monitoring.layk` из ожидаемого списка.
- Документация: `STRUCTURE.md` (monitoring: entity, snapshot, service, controller; frontend monitoring/like-check/timeline; список миграций), `docs/ARCHITECTURE.md:72` (таблицы и описание `monitoring`), `docs/ROLES.md:71`, `docs/INSTAGRAM_GRAPH.md:16` («Обновить данные» больше не проверяет лайки), `MEMORY.md` — новая запись сверху + пометить устаревшие пункты Graph-записи (строки про путь лайков, `lastCheckedAt`, «лайки по такому посту не обновятся»).

**Acceptance criteria:**
- [ ] `GET /monitoring` и `GET /monitoring/:id` не содержат ни одного поля про лайки; detail отдаёт `checked`, `comments`, `nonCommenters`.
- [ ] В `monitored_post` нет `mediaId`; добавление поста по ссылке и крон вставляют строку без него.
- [ ] `GET /monitoring/:id/history` и `POST /monitoring/:id/remind` → 404.
- [ ] «Обновить данные» и «Добавить» не обращаются к `InstagramService` (в `MonitoringService` его нет).
- [ ] Страница поста: только комментарии; без активных аккаунтов — подсказка; копирование не прокомментировавших работает; таймлайна нет, `/history` не запрашивается.
- [ ] Карточка: число комментариев, время проверки комментариев, одна кнопка напоминания (о комментарии).
- [ ] У `MonitoredThumbnail` нет пропа `version` (`grep -rn "version=" frontend/src/entities/monitoring frontend/src/pages/post-reminder` пусто); превью не перезапрашивается при обновлении комментариев.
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
- Спеки: `telegram-commands.service.spec.ts` (убрать `LikesService`, `handleCheck`, оба `buildPostNotification`, провайдеры шаблонов/каналов; добавить проверку, что `HELP` не содержит `/check`, `/notify`, «лайк»), `mailing-templates.service.spec.ts` / `mailings-overview.service.spec.ts` / `mailing-schedules.service.spec.ts` — фикстуры `mail.likes` → `mail.comments` (ожидаемый текст рендера — из шаблона `mail.comments`), в overview добавить, что `mail.likes` нет среди строк; `whatsapp.util.spec.ts`. Захардкоженные счётчики каталога (иначе спеки падают): `mailing-templates.service.spec.ts:134` `toHaveLength(7)` → `6`, имя теста «все семь текстов» → «все шесть», в комментарии добавить «и напоминание о лайке»; `mailings-overview.service.spec.ts:73` `toHaveLength(6)` → `5` (имя «шесть встроенных» → «пять», комментарий), `:85` `toHaveLength(7)` → `6` и `rows[6]` → `rows[5]` (строки 86, 91); тест «лайки и комментарии — отправка кнопкой» (`:109`) — только `mail.comments`.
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
- Unit (Jest): `telegram-commands.service.spec.ts` — `/comments` и регистрация зелёные, `HELP` без удалённых команд; `mailings-overview.service.spec.ts` — `mail.comments` ручная, `mail.likes` отсутствует, порядок строк = `MAILINGS`, встроенных строк 5, со своей рассылкой 6; `mailing-templates.service.spec.ts` — рендер/валидация подстановок на `mail.comments`, каталог из 6 текстов; `permissions.spec.ts` — проходит без правок; `whatsapp.util.spec.ts` — без `buildReminderText`.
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
| 4 | Превью качается один раз (`applyMedia` при пустом `thumbnailMime`) и не меняется, поэтому проп `version` у `MonitoredThumbnail` удаляется; его потребители — только карточка и post-reminder, тесты на него не опираются | `Read monitoring-graph.service.ts:299`, `grep -rn "MonitoredThumbnail\|version" frontend/src` | ✅ |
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
| 1 | Снапшот-тестов (`toMatchSnapshot`/`toMatchInlineSnapshot`) в репо нет | grep по backend/src, frontend/src | ✅ нет ни одного |
| 2 | Из `toHaveLength`/`length).toBe` удаление лайков задевает только `mailing-templates.service.spec.ts:134` (7→6) и `mailings-overview.service.spec.ts:73,85,86,91` (6→5, 7→6, rows[6]→rows[5]) | grep по всем spec/test; каталоги: `MAILINGS` 6 кодов (без checkin), `EDITABLE_TEXTS` 7 | ✅ уже в плане (iter3) |
| 3 | `permissions.spec.ts` — единственный счётчик маршрутов; `monitoring.controller.ts` сейчас 6 `@RequirePermission(`, у `:id/remind` есть, у `:id/history` нет; `likes.controller` в ожиданиях отсутствует | grep декораторов, Read spec:63-95 | ✅ (6→5 в плане) |
| 4 | Счётчик прав/рассылок в permissions.spec не захардкожен (только непустые name/hint, уникальность, `mail.` префикс) | Read spec:115-160 | ✅ |
| 5 | `mailing-schedules.service.spec.ts:118` `timeOf('mail.likes')` → `mail.comments` остаётся зелёным: `mail.comments` не в `TIMES` | Read `mailing-schedules.catalog.ts` | ✅ |
| 6 | Подстановки `mail.comments` = `mail.likes` ([GREETING, NAME, POST_LINK], `ссылка` обязательна) — тесты валидации переносятся 1:1 | Read catalog:66-80 | ✅ |
| 7 | Справка бота: `HELP` в `telegram-commands.service.ts`; тест `should_advertise_link_in_the_help_text` не зависит от удаляемых строк | Read service:25-37, spec:396-402 | ✅ |
| 8 | Меню команд `EMPLOYEE_COMMANDS` (chat/day/newpassword/link) и его тест `telegram-bot.commands.spec.ts` от `/check`/`/notify` не зависят | Read bot-commands.ts, spec | ✅ |
| 9 | 5 спеков `telegram-bot.*.spec.ts` создают `TelegramBotService` позиционно и уже передают меньше 8 аргументов — удаление последнего параметра `channels` их не ломает (ts-jest транспилирует без type-check: `isolatedModules: true`; `tsconfig.build.json` исключает spec) | Read спеки, backend/tsconfig*.json | ✅ |
| 10 | Frontend `tsc -b` проверяет тесты (`include: ["src"]`) — фикстуры с полями лайков есть только в `monitored-post-card.test.tsx`, `monitoring-post-page.test.tsx`, `monitored-post-timeline.test.tsx` (удаляется), `mutations.test.tsx` (`monitoringKeys.history`) — все в плане | grep по fixtures | ✅ |
| 11 | `monitored-posts.test.tsx`, `monitoring-page.test.tsx`, `sidebar-content.test.tsx`, `post-reminder-page.test.tsx` — без полей лайков/`version` | Read/grep | ✅ |
| 12 | e2e `frontend/e2e/*.spec.ts` (8 файлов) не ссылаются на лайки, history/remind, таймлайн, «Сессия активна», postsHint; `fund.spec.ts` на `/monitoring` отвечает `[]` на всё прочее | grep, Read fund.spec | ✅ |
| 13 | `backend/test/app.e2e-spec.ts` не затронут | grep | ✅ |
| 14 | `locales.test.ts` ждёт `['monitoring.layk','misc.heshteg']` → после удаления `['misc.heshteg']`; ключ-сканирующих тестов (неиспользуемые/отсутствующие ключи) нет | Read test, grep `import.meta.glob/readdirSync` | ✅ (в плане) |
| 15 | Удаляемые i18n-ключи используются только в удаляемом коде; `monitoring.likes` нужен `viral-video-card`; `commentsCheckedAt`, `netAktivnyhPolzovateleyDlya` существуют | grep -w по .ts/.tsx | ✅ |
| 16 | `env-example.spec.ts` — удаляемый код новых env не читает; обратной проверки (шаблон ⊆ код) нет | Read spec | ✅ |
| 17 | SQL-спеки (`runMigrations`) не трогают `monitored_post`/`mailing_template`; новые up-миграции на пустой тестовой БД валидны | grep | ✅ |
| 18 | Миграции грузятся глобом `migrations/*.{ts,js}`, сущности — `**/*.entity.{ts,js}`; у `MonitoredPost` нет обратной связи на snapshot | Read typeorm.config.ts, entity | ✅ |
| 19 | Схема для down: `1781300000000` (mediaId varchar NOT NULL, likes-колонки), `1781800000000` (PK/IDX/FK имена) | Read миграций | ✅ |
| 20 | `BadGatewayException`, `extractShortcode`, `shortcodeToMediaId` в `instagram.service.ts` используются только likers-кодом | grep | ✅ |
| 21 | `TelegramModule`: `NotificationChannelService`/`MailingTemplatesService` внедряют только два удаляемых пути | grep | ✅ |
| 22 | `buildReminderText` вызывается только в своём spec | grep | ✅ |
| 23 | Фронтенд-потребителей `entities/like-check`, `/likes/check`, `/history`, `/remind` вне плана нет | grep | ✅ |
| 24 | Acceptance-grep фазы 2 после правок плана находит только `1781300000000`, `1786100000000` и новые миграции | grep по migrations | ✅ |

---

## Findings by Dimension

Все 12 dimensions — Clean для заданного фокуса. Замечание без последствий (в план не вносится): фраза «`row(): MonitoredPost` с лишними полями не компилируется ts-jest» неточна — backend ts-jest работает без type-check (`isolatedModules: true`), но шаг (убрать поля из фикстур) всё равно верен и нужен для lint/актуальности, к падению не ведёт.

---

## Hard Rules Violations

Нет.

---

## Applied Fixes (summary)

Нет.

---

## Unresolved

Нет.

---

## Verdict Rationale

Все тесты с захардкоженными счётчиками, затронутые удалением (каталог текстов рассылок, строки обзора рассылок, маршруты с правами, ожидаемый список непереведённых i18n-ключей), уже учтены в плане с верными числами. Снапшотов нет, e2e и меню команд бота не затронуты, справка бота и её тест покрыты. Прогон как исполнитель — неисполнимых шагов и источников падения сборки/тестов не найдено.

---

## Next Action

Запускать /ship-it по `.claude/plans/remove-likes-check.md`.
