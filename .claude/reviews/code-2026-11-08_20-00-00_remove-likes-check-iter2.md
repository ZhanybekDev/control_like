# Code Review — remove-likes-check (iteration 2)

**Timestamp:** 2026-11-08 20:00:00
**Verdict:** `APPROVE`
**Iteration:** 2 of max 2
**Files reviewed:** ~60 (изменения задачи 2 из общего рабочего дерева; задача 1 `instagram-graph-comments` не пересматривалась)
**Lines changed (затронутые задачей 2 каталоги):** +187 / -1339 в 35 tracked-файлах (backend telegram/mailings/instagram/auth/app.module, frontend monitoring/pages/widgets) + 2 новые миграции + удалённые `likes/`, `like-check/`, `monitored-post-timeline*`, `monitored-post-snapshot.entity.ts`
**Blocking findings:** 0
**Critical findings:** 0
**Minor findings:** 0
**Hard Rules violations:** 0

---

## Scope

План `.claude/plans/remove-likes-check.md`, ветка `feature/instagram-graph-comments`, `~/Desktop/ССИ/control_like`. Итерация 2: (1) проверка исправлений M1–M4 из `code-2026-11-08_19-30-00_remove-likes-check-iter1.md`; (2) контрольный свежий проход по задаче 2.
Принятые решения (не пересматривались): данные лайков удаляются миграцией; лайки целиком; `mediaId`/`lastCheckedAt`/`version` удалены; whatsapp вне рамок; BotFather вручную.

Файлы проекта не изменялись. Мутационная проверка и прогоны frontend — на копии `frontend/` в scratchpad (node_modules — симлинк).

---

## Проверка исправлений iter1

| # | Что | Результат |
|---|---|---|
| M1 | Комментарии `account-submission.entity.ts:20`, `scraper.service.ts:21`, `router-provider.tsx:107` | Исправлены: «employee directory», «subscription checks», «header indicator или expired-session response (subscription checks)». Единственный оставшийся вызов `setOpen` по `isInstagramSessionExpired` — `features/account-subscription` (подписки), комментарий роутера соответствует факту. |
| M2 | `WEB_PUSH.md:47` | «Напоминания о комментариях ведут на `/posts/:id`». Строка 79 — история, не тронута (верно). |
| M3 | Тест «does not open the Instagram dialog even on an expired-session code» | **Дискриминирует.** На копии в `monitoring-post-page.tsx` возвращена удалённая ветка `onError: if (isInstagramSessionExpired(error)) openInstagramModal(true)` → тест падает: `AssertionError: expected true to be false` (8 tests, 1 failed). На неизменённом коде — 8/8 зелёные. 401 с `code` не перехватывается глобальным обработчиком сессии (`shared/api/client.ts:73` — только 401 без `code`), поэтому ошибка доходит до мутации и текст рендерится. |
| M4 | `monitoring.sending` | Есть в `ru.json` («Отправляю…») и `ky.json` («Жөнөтүлүүдө…») внутри `monitoring`; пространства `checkin` нет, ссылок на `checkin.*` в src не осталось; `monitored-post-card.tsx:96` использует `t('monitoring.sending')`. `locales.test.ts` — зелёный. |

---

## Контрольный проход

Проверки, давшие чистый результат:

- **Типы:** `tsc -p tsconfig.app.json --noEmit` (frontend) — 0 ошибок. Backend `tsc --noEmit` — 0 ошибок вне `*.spec.ts`; ошибки типов в spec (≈70 в 30 файлах, вкл. `telegram-commands.service.spec.ts:9,341`) — общий для проекта фон, хелпер `account()` и вызов с `undefined` были в HEAD; jest их не типизирует.
- **Lint:** eslint по затронутым каталогам backend (telegram, monitoring, mailings, auth, instagram, обе миграции, scraper, submissions/entities) и frontend (entities/monitoring, pages/monitoring-post, post-reminder, mailings, widgets/monitored-posts, features/instagram-connection, shared/store, app/providers, entities/instagram) — exit 0.
- **Точечные тесты:** backend jest (monitoring, telegram-commands, mailings, permissions, instagram.util/service) — 14 suites / 214 tests зелёные; frontend vitest (те же каталоги + i18n) — 12 files / 69 tests зелёные.
- **i18n:** скрипт по всем литеральным `t('ns.key')` в не-тестовых `src/**/*.ts(x)` — все ключи есть в ru и ky.
- **DI Telegram:** `TelegramModule` без `NotificationsModule`/`MailingsModule`/`LikesModule`; конструкторы `TelegramBotService` (config, commands, fundReceipts, miniApp, kpdFollowup, users, accounts), `TelegramCommandsService` (accounts, monitoring, submissions), `TelegramController` (config, accounts) закрываются оставшимися импортами. `INSTAGRAM_POST_URL_REGEX` по-прежнему используется (`/comments`).
- **Остатки лайков:** grep `like/liker/лайк/totalLikes/lastCheckedAt/mediaId/snapshot` вне миграций и тестов — только скрапер Reels (`likes` из публичного `like_count`, вне рамок), `igMediaId` Graph-задачи, посторонние `snapshot` (cabinets). `mail.likes` — только миграции и отрицательная проверка в `mailings-overview.service.spec.ts`.
- **Миграции:** `DropLikesMailing` — коды рассылок хранятся только в `role_permission` и `mailing_template` (сущности с `permission`/`code` проверены); `DropMonitoredPostLikes` — сущность `MonitoredPost` не содержит удалённых колонок, down согласован (проверено в iter1, повторно без расхождений).
- **Frontend:** удаление `version` у `MonitoredThumbnail` согласовано с backend — превью пишется только при пустом `thumbnailMime` (`monitoring-graph.service.ts:297`); `monitoringKeys.history` и `/history` удалены везде; `useRemindMonitoredPost`/`formatRemindResult` без потребителей.
- **Документация:** `/check`, `/notify`, «лайк» в документах текущего состояния остались только как история/пометки «Устарело» в MEMORY и строка 79 WEB_PUSH (история).

---

## Critical Findings

Нет.

## Hard Rules Violations

Нет. NO FALLBACKS — без глушения ошибок (ошибка refresh показывается текстом); новые UI-тексты ключами в обоих каталогах; `any`/`@ts-ignore`/TODO/закомментированного кода нет.

## Minor Findings

Нет.

---

## Blast Radius Analysis

Без изменений относительно iter1: мониторинг (API/UI), бот, каталоги рассылок/прав, схема БД. Необратимая часть — данные лайков и свой текст `mail.likes` (решение владельца, `pg_dump` в MEMORY). Меню BotFather — ручной шаг.

## Verdict Rationale

Все четыре minor из iter1 исправлены корректно; M3 подтверждён мутационной проверкой (тест краснеет при возврате удалённой ветки). Свежий проход (типы, lint, точечные тесты, i18n-скрипт, DI, grep остатков, миграции) новых проблем не выявил.

## Next Action

**APPROVE** → flow продолжает (verify-ui / finalize).
