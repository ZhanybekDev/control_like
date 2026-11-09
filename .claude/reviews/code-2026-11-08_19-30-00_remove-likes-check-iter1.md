# Code Review — remove-likes-check (iteration 1)

**Timestamp:** 2026-11-08 19:30:00
**Verdict:** `APPROVE`
**Iteration:** 1 of max 2
**Files reviewed:** ~60 (только изменения задачи 2 из общего рабочего дерева; задача 1 `instagram-graph-comments` не пересматривалась)
**Lines changed (всё дерево, обе задачи):** +1185 / -3191 в 73 tracked-файлах + untracked
**Blocking findings:** 0
**Critical findings:** 0
**Minor findings:** 4
**Hard Rules violations:** 0

---

## Scope

План: `.claude/plans/remove-likes-check.md` (фазы 1 и 2). Ветка `feature/instagram-graph-comments`, `~/Desktop/ССИ/control_like`.
Решения владельца (не пересматривались): данные лайков удаляются миграцией (`likers`, `likersFetched`, `totalLikes`, `lastCheckedAt`, `mediaId`, `monitored_post_snapshot`, строки `mail.likes`); лайки целиком; whatsapp вне рамок; BotFather — ручной шаг; проп `version` удалён; `/check` и `/notify` удалены.

## Files Reviewed

| Область | Файлы | Что проверено |
|---|---|---|
| Миграции | `backend/src/migrations/1793500000000-DropMonitoredPostLikes.ts`, `1793500000100-DropLikesMailing.ts` | up/down против `1781300000000`, `1781800000000`, `1786100000000`, прецедента `1787100000000`; копия `shortcodeToMediaId` против `git show HEAD:instagram.util.ts`; порядок относительно `1793300000000`; target ES2023 для `64n`; CI `migration:run` на пустой БД |
| Мониторинг backend | `monitoring.service.ts`, `monitoring.controller.ts`, `monitoring.module.ts`, `entities/monitored-post.entity.ts`, `monitoring-graph.service.ts`, удалённый `monitored-post-snapshot.entity.ts` | `refreshFromGraph` получает данные, записанные `refreshPost` (мутация объекта через `Object.assign`/присваивание), регистр логинов (аккаунты нормализуются DTO, снимок — `normalizeUsername`), `typeorm.config` грузит сущности глобом, `deleteOutDir: true` — устаревший `dist/*.entity.js` не останется; raw SQL по `monitored_post` вне миграций нет |
| Бот | `telegram-commands.service.ts`, `telegram-bot.service.ts`, `telegram.formatter.ts`, `telegram.module.ts`, `telegram-reminder.util.ts` | DI: конструкторы `TelegramCommandsService` (accounts, monitoring, submissions), `TelegramBotService`, `TelegramController` не требуют `Mailings`/`Notifications`/`Likes`; `MonitoringModule` сам импортирует `NotificationsModule`/`MailingsModule`; catch-all `message:text` игнорирует `/…` — `/check`, `/notify` молча не обрабатываются; `HELP` без лайков |
| Instagram / рассылки / права | `instagram.service.ts`, `instagram.util(.spec).ts`, `mailing-templates.catalog.ts`, `permissions.ts`, `permissions.spec.ts`, `mailing*.spec.ts`, `whatsapp.util(.spec).ts`, `.env.example` | оставшиеся хелперы используются; `mail.likes` нигде вне миграций; счётчики каталогов (6 текстов / 5 рассылок) согласованы с тестами; `monitoring.controller.ts` = 5 `@RequirePermission` |
| Frontend | `entities/monitoring/*`, удалённые `entities/like-check/*`, `monitored-post-timeline*`, `pages/monitoring-post/*`, `pages/post-reminder/*`, `widgets/monitored-posts/*`, `features/instagram-connection/*`, `shared/store/*`, `shared/i18n/*` | все `t('…')` ключи изменённых файлов есть в ru и ky (скриптом); удалённые ключи нигде не используются; паритет ru/ky; потребители `useMonitoredPost(s)` (страница поста, post-reminder, плитка, виджет) не читают удалённые поля; кеш React Query не персистится; ключ `history` удалён, `/history` не запрашивается |
| Документация | `CLAUDE.md`, `STRUCTURE.md`, `MEMORY.md`, `docs/ARCHITECTURE.md`, `docs/ROLES.md`, `docs/ONBOARDING.md`, `docs/INSTAGRAM_GRAPH.md` | контур 1, критичный путь 4, «Внешние API», список миграций, BotFather и `pg_dump` в MEMORY |

## Проверки, давшие чистый результат

- `grep -rniE "likers|getPostLikers|LikesService|LikesModule|mail\.likes|formatCheckResult|handleCheck|buildPostNotification|shortcodeToMediaId|lastCheckedAt|totalLikes|likersFetched|monitored_post_snapshot|MonitoredPostSnapshot|LikeStatus|RemindResult|MonitoredPostHistory|useRemindMonitoredPost|formatRemindResult|like-check|LikeCheck|MonitoredPostTimeline|runNotify|reminderLike|copyNonLikers|…" backend/src frontend/src` вне `migrations/` — только намеренные отрицательные проверки в тестах и `sendReminders` (общий канал), плюс 3 устаревших комментария (M1).
- Миграция `DropMonitoredPostLikes`: down восстанавливает типы/умолчания ровно как `1781300000000`, таблицу/PK/индекс/FK с прежними именами (последующий revert `1781800000000` найдёт их), `mediaId` — nullable → UPDATE по строкам → `SET NOT NULL`; алгоритм идентичен удалённому. Транзакция TypeORM откатит down при недопустимом shortcode.
- Миграция `DropLikesMailing`: up повторяет прецедент `1787100000000`; `mailing_schedule` не нужен (`mail.likes` не в `SCHEDULABLE_MAILINGS`); других таблиц с кодами рассылок нет (`notification` хранит `kind`/`link`, ссылки старых напоминаний `/posts/:id` продолжают работать); down выдаёт подписку всем ролям с `ON CONFLICT DO NOTHING`.
- `permissions.spec.ts` ожидает 5 для `monitoring.controller.ts` — совпадает с фактом (create, sync, refresh, remind-comments, remove).
- Страница поста при `checked === 0` показывает подсказку (раньше это делала удалённая карточка лайков), при `commentsCheckedAt === null` — «ещё не проверялись», копирование берёт серверный `nonCommenters`.

---

## Critical Findings

Нет.

## Hard Rules Violations

Нет. Новый UI-текст идёт ключами в оба каталога (`instagram.sessionActive(As)`, `monitoring.commentsCheckedAt`/`commentsNotChecked`); литералы на странице поста («из», «без ФИО…») перенесены из прежнего кода, не добавлены. `any`/`@ts-ignore`/TODO/закомментированного кода в изменениях нет.

---

## Minor Findings

- **M1** Устаревшие комментарии про проверку лайков (вводят в заблуждение следующего читателя):
  - `backend/src/submissions/entities/account-submission.entity.ts:20` — «the list that drives like-checking»;
  - `backend/src/scraper/scraper.service.ts:21` — «shared Instagram session (also used by like-check/monitoring)» — cookie-сессию теперь не использует ни лайк-проверка, ни мониторинг;
  - `frontend/src/app/providers/router-provider.tsx:107` — «auto-triggered by a failed like check on any page».
  Fix: переписать на «подписки/скрапер Reels».
- **M2** `WEB_PUSH.md:47` (документ текущего состояния) — «Напоминания о лайках и комментариях ведут на `/posts/:id`». Fix: «Напоминания о комментариях…». (`WEB_PUSH.md:79` и `PROGRESS.md:495` — история, не трогать.)
- **M3** `frontend/src/pages/monitoring-post/ui/monitoring-post-page.test.tsx` — тест «shows a refresh error as text and does not open the Instagram dialog» отдаёт `INSTAGRAM_GRAPH_NOT_CONFIGURED`; прежний `onError` открывал диалог только на `INSTAGRAM_SESSION_EXPIRED`, поэтому тест прошёл бы и на старом коде — удаление ветки диалога он не охраняет. Поведенчески верно (Graph такого кода не отдаёт), но для дискриминирующей проверки стоит дополнительно отдать 401 с `code: "INSTAGRAM_SESSION_EXPIRED"` и проверить, что диалог не открывается.
- **M4** (до задачи, не регрессия) `frontend/src/entities/monitoring/ui/monitored-post-card.tsx:96` — `t('checkin.sending')`: пространства имён `checkin` нет ни в HEAD, ни сейчас, кнопка «Напомнить о комментарии» в момент отправки показывает сырой ключ. Было и у удалённой кнопки лайков. Fix: существующий ключ (например, `register.sending` не по смыслу — лучше новый `monitoring.sending` в ru/ky).

---

## Blast Radius Analysis

Удаление затрагивает мониторинг (API/UI), бот, каталоги рассылок/прав и схему БД. Необратимая часть — данные лайков и свой текст `mail.likes`; это решение владельца, `pg_dump` перед выкаткой записан в MEMORY. Между `migration:run` и рестартом в `deploy.yml` старый процесс несколько секунд читает несуществующие колонки — тот же компромисс, что у прежних DROP-миграций проекта. Меню BotFather — ручной шаг, задокументирован.

## Verdict Rationale

Ноль блокирующих и критичных находок, нарушений правил нет. Миграции корректны в обе стороны и согласованы с исходной схемой; DI телеграм-модуля согласован с конструкторами; потребители удалённых типов, эндпойнтов и i18n-ключей отсутствуют; тесты целевые (`toEqual` формы, отсутствие `/history`, справка без `/check`/`/notify`). Остались только устаревшие комментарии/док и один слабый тест.

## Next Action

**APPROVE** → flow продолжает (verify-ui / finalize). Minor M1–M4 — по желанию владельца.
