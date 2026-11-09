# Plan Review — instagram-graph-comments (iter6, контрольная)

**Timestamp:** 2026-11-08 13:00:00
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** HIGH
**Plan source:** .claude/plans/instagram-graph-comments.md
**Files touched (по плану):** ~35
**Probed assumptions:** 14
**Failed assumptions:** 0
**Applied fixes:** 4 (+1 уточнение в Risks)

---

## Original Plan (snapshot)

Снимок до правок: `.claude/reviews/.snapshot-instagram-graph-comments-iter6.md`.

---

## Assumption Register

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | `useInstagramModalStore.setOpen(open)` — единственный экшен стора | `shared/store/instagram-modal-store.ts` | ✅ |
| 2 | Все вызовы `setOpen` совместимы с `(open, tab='auto')` | grep: `account-subscription.tsx:53`, `monitored-posts.tsx:49,57`, `monitoring-post-page.tsx:64`, `instagram-connection-body.tsx:34` — `setOpen(true)`; `instagram-connection-dialog.tsx` — `onOpenChange={setOpen}`, `setOpen(false)` | ✅ совместимо |
| 3 | `Tabs defaultValue="auto"` в диалоге | `instagram-connection-dialog.tsx` | ✅ |
| 4 | `InstagramConnectionBody` рендерится внутри диалога | `monitoring-page.tsx:55` → `DashboardTile` (`shared/ui/dashboard-tile.tsx:72` `<Dialog>`); кнопка cookie в `DialogClose asChild` | ✅ → новая кнопка тоже нужна в `DialogClose` |
| 5 | У `DialogContent` анимация закрытия | `shared/ui/dialog.tsx:56` `duration-150 data-closed:animate-out` | ✅ → закрытие не должно менять вкладку |
| 6 | `useAddMonitoredPost`/`useRefreshMonitoredPost`/`useSyncMonitoredPosts` инвалидируют в `onSuccess` | `entities/monitoring/model/mutations.ts` | ✅ |
| 7 | `refetchOnWindowFocus: false`, `staleTime 30s` | `shared/config/query-client.ts` | ✅ |
| 8 | Литерал итога синхронизации | `monitored-posts.tsx:121` | ✅ |
| 9 | `CredentialCipher` в `providers`, не в `exports` | `instagram.module.ts:15,18` | ✅ |
| 10 | `APP_TIME_ZONE`, `CustomMailingScheduler` | `common/time.constants.ts:8`, `mailings/custom-mailing.scheduler.ts:12` | ✅ |
| 11 | `snapshotEmpty` — потребители | `monitoring.service.ts:163,303,317`, `telegram.formatter.ts:21`, `telegram-commands.service.spec.ts` (4), `monitoring.service.spec.ts:661`; во фронтенде нет | ✅ (спек monitoring покрыт «переписать затронутые кейсы») |
| 12 | `SYNC_MEDIA_LIMIT = 10`, `sync()` через `listRecentMedia` | `monitoring.service.ts:32,189` | ✅ |
| 13 | `locales.test.ts` с `SAME_IN_BOTH_LANGUAGES` | `shared/i18n/locales.test.ts:29,78` | ✅ |
| 14 | Последняя миграция | текущая ветка `1793221000000`, `main` — `1793141000000`; план требует ts > `1793221000000` — безопасно в обоих случаях | ✅ |

---

## Проверка правок iter5 на согласованность

- **C1 (изоляция только в `pollRecent`)** — фаза 2 (`pollRecent`, шедулер), Test strategy, Risks («крон только debug-лог») согласованы. Найдена дыра: ошибка шифра из `requireToken()` не была отнесена ни к «не настроено», ни к записи в `recordSync` → C2 ниже.
- **C2 (`commentsCheckedAt IS NULL` в обходе)** — AC, тесты, Telegram-текст, `CommentsSummary` согласованы. Стоимость: см. D3.
- **C3 (`refreshPost`)** — `refresh`/`create`, AC, тесты согласованы; `create` нового поста вызывает `resolveOwnMedia` до `insert`, затем `refreshPost` с уже заполненным `igMediaId` — двойного поиска нет.
- **C4 (`onSettled`)** — согласовано; та же логика не была распространена на `useSyncMonitoredPosts` → C3 ниже.
- **C5 (`setOpen(open, tab='auto')`)** — сигнатура не ломает ни один вызов (A2). Найдены два пробела реализации → C1 ниже.
- **H1 (i18n)** — согласовано.

---

## Findings by Dimension

### D3. Cost / Resource Profile (вопрос заказчика)
Предел на прогон не нужен. `igMediaId` получают только посты из первой страницы `listMedia(25)` (`syncRecent`) и посты, прошедшие ручные «Добавить»/«Обновить» (у них `refreshPost` сразу ставит `commentsCheckedAt`). Миграция бэкфилит `commentsCheckedAt = lastCheckedAt`, старые строки без `igMediaId` в обход не попадают вовсе. Первый прогон: 1 запрос медиа + ≤ 25 постов с `IS NULL` + посты за 14 дней, по ⌈comments/50⌉ запросов + догрузка replies. Далее «хвост» `IS NULL` — только посты с постоянной ошибкой (по 1 запросу за тик). Порядок — десятки запросов за тик; research фиксирует, что опрос раз в 15 минут для одного аккаунта в пределах лимитов; на лимите `pollRecent` прерывается с записью итога. Рассуждение добавлено в Risks, чтобы исполнитель не добавлял искусственный предел.

### D6. Failure Mode Analysis
- C2: ошибка шифра в кроне невидима в статусе.
- C3: частичный успех ручной синхронизации (прерывание/504) не отражается в списке.

### D2. Cross-Component Pipeline (frontend)
- C1: закрытие диалога сбрасывает вкладку во время анимации; новая кнопка в теле без `DialogClose` оставляет диалог `DashboardTile` открытым под диалогом подключения.

Замечено, не finding: на открытой странице мониторинга посты, созданные кроном, появляются только после перехода/перезагрузки (`refetchOnWindowFocus: false`); AC «появляется в мониторинге без нажатия кнопок» относится к данным на сервере, `refetchInterval` — расширение рамок.

---

## Hard Rules Violations

Нет.

---

## Critical Findings

### C1. Стор вкладки: сброс при закрытии и кнопка без `DialogClose`
- **Dimension:** 2
- **Where:** Phase 1, пункт `instagram-graph-form.tsx` / стор / `instagram-connection-body.tsx`
- **Problem:** `setOpen(open, tab = 'auto')` при `onOpenChange(false)` ставит `tab = 'auto'` во время 150 мс анимации закрытия — содержимое вкладки `graph` подменяется формами автовхода. Новая admin-кнопка в теле: тело живёт в `<Dialog>` `DashboardTile`; соседняя «Обновить cookie» обёрнута в `DialogClose asChild`, план этого не требовал для новой.
- **Recommendation:** `set(open ? { open, tab } : { open })`; кнопка `setOpen(true, 'graph')` в `DialogClose asChild`; тест стора на `setOpen(false)`.
- **Applied:** Yes

### C2. Ошибка шифра в `requireToken()` внутри `pollRecent`
- **Dimension:** 6
- **Where:** Phase 2, `pollRecent`
- **Problem:** план исключал из `recordSync` «отказ `requireToken()` (не настроено)», не различая `NOT_CONFIGURED` и ошибку шифра. `getStatus()` не расшифровывает токен, шедулер пропускает только отсутствие токена — при сменённом `INSTAGRAM_CRED_KEY` каждый тик падал бы с error-логом, а статус показывал бы «токен есть, ошибок нет».
- **Recommendation:** пропускать запись только для `INSTAGRAM_GRAPH_NOT_CONFIGURED`, ошибку шифра писать в `recordSync`; тест.
- **Applied:** Yes

### C3. `useSyncMonitoredPosts` инвалидирует только при успехе
- **Dimension:** 6
- **Where:** Phase 2, `mutations.ts`
- **Problem:** `pollRecent` вставляет посты до цикла комментариев; прерывание на лимите/токене или 504 nginx (Risks) — ошибка при уже вставленных постах, список не обновится (`refetchOnWindowFocus: false`). Тот же довод, что у C4 iter5.
- **Recommendation:** `list()` в `onSettled`, тест.
- **Applied:** Yes

---

## Applied Fixes (summary)

- **[C1]** `setOpen(false)` не меняет вкладку; кнопка «Подключить / обновить токен» — `setOpen(true, 'graph')` в `DialogClose asChild`; перечислены совместимые вызовы; тест стора
- **[C2]** `pollRecent`: в `recordSync` не пишется только `NOT_CONFIGURED`, ошибка шифра пишется; тест
- **[C3]** `useSyncMonitoredPosts` инвалидирует `list()` в `onSettled`; тест
- **[Risks]** оценка стоимости прогона после C2 iter5 и обоснование, почему предела на прогон нет

---

## Unresolved

Нет.

---

## Verdict Rationale

Правки iter5 согласованы с фазами, AC, тестами и Risks; сигнатура `setOpen` совместима со всеми 7 вызовами; стоимость крона ограничена самой конструкцией (≤ 25 + посты за 14 дней). Три небольших пробела в краевых путях (анимация закрытия/вложенный диалог, ошибка шифра в кроне, инвалидация после частичной синхронизации) закрыты патчем. Блокирующих находок нет.

---

## Next Action

План готов к `/ship-it`.
