# Plan Review — instagram-graph-comments (iter7, контрольная)

**Timestamp:** 2026-11-08 13:20:00
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** HIGH
**Plan source:** .claude/plans/instagram-graph-comments.md
**Files touched (по плану):** ~35
**Probed assumptions:** 9
**Failed assumptions:** 0
**Applied fixes:** 1

---

## Original Plan (snapshot)

Снимок до правок: `.claude/reviews/.snapshot-instagram-graph-comments-iter7.md`.

---

## Assumption Register

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | Стор — только `open`/`setOpen(open)`, тип `(open: boolean) => void` | `shared/store/instagram-modal-store.ts` | ✅ |
| 2 | Вызовы `setOpen` совместимы с `(open, tab = 'auto')` | grep: `account-subscription.tsx:53`, `monitored-posts.tsx:49,57`, `monitoring-post-page.tsx:64`, `instagram-connection-body.tsx:34`, диалог `onOpenChange={setOpen}` / `setOpen(false)` | ✅ |
| 3 | `shared/store/index.ts` реэкспортирует только хук | `export { useInstagramModalStore }` | ✅ → нужен реэкспорт типа вкладки |
| 4 | Кнопка «Обновить cookie» в `DialogClose asChild`, тело внутри диалога `DashboardTile` | `instagram-connection-body.tsx`, `monitoring-page.tsx:55` | ✅ |
| 5 | Диалог монтируется app-wide | `app/providers/router-provider.tsx:108` | ✅ |
| 6 | Radix `Tabs.onValueChange?: (value: string) => void` | `node_modules/@radix-ui/react-tabs/dist/index.d.ts:15` | ✅ → прямой `setTab` не типизируется |
| 7 | Фронтенд собирается `tsc -b` со `strict: true` | `package.json` `build`, `tsconfig.app.json:16` | ✅ |
| 8 | Принятый в проекте приём для управляемых `Tabs` | `pages/calendar/ui/calendar-page.tsx:79` `onValueChange={(value) => setView(value as CalendarView)}` | ✅ |
| 9 | `useSyncMonitoredPosts` инвалидирует `list()` в `onSuccess` | `entities/monitoring/model/mutations.ts` | ✅ (правка C3 iter6 исполнима) |

---

## Проверка правок iter6 на согласованность

- **C1 (стор + `DialogClose`)** — `set(open ? { open, tab } : { open })` совместим со всеми вызовами и с `onOpenChange` Radix Dialog; тест стора есть в Test strategy. Найден пробел типизации управляемых `Tabs` → C1 ниже.
- **C2 (ошибка шифра в `recordSync`)** — согласовано: шедулер пропускает только отсутствие токена (`getStatus()`), `pollRecent` отличает `INSTAGRAM_GRAPH_NOT_CONFIGURED` по `code` тела `ServiceUnavailableException`; кейс в Test strategy есть.
- **C3 (`useSyncMonitoredPosts` → `onSettled`)** — согласовано с Phase 2 и тестом `mutations.test.tsx`.
- **Risks (стоимость крона)** — согласовано с условием обхода `igMediaId IS NOT NULL AND (takenAt >= now−14d OR commentsCheckedAt IS NULL)`.

---

## Critical Findings

### C1. `onValueChange={setTab}` не проходит `tsc -b`
- **Dimension:** 1 (Domain Model / типы)
- **Where:** Phase 1, пункт про диалог и стор
- **Problem:** Radix объявляет `onValueChange?: (value: string) => void` (свойство, не метод → `strictFunctionTypes`). `setTab: (tab: 'auto' | 'manual' | 'graph') => void` туда не присваивается — TS2322, `npm run build` падает. Тип вкладки к тому же не экспортирован из `shared/store`, а диалог импортирует только из `@/shared/store`.
- **Recommendation:** экспортируемый тип `InstagramModalTab` с реэкспортом из `shared/store/index.ts`; `onValueChange={(value) => setTab(value as InstagramModalTab)}` — приём из `calendar-page.tsx:79`.
- **Applied:** Yes

---

## Hard Rules Violations

Нет.

---

## Applied Fixes (summary)

- **[C1]** тип `InstagramModalTab` (экспорт + реэкспорт из `shared/store/index.ts`) и `onValueChange={(value) => setTab(value as InstagramModalTab)}` вместо `onValueChange={setTab}`

---

## Unresolved

Нет.

---

## Verdict Rationale

Правки iter6 согласованы с фазами, AC, тестами и Risks и опираются на реальный код. Единственная находка — буквально предписанная привязка `onValueChange={setTab}`, которая ломает сборку фронтенда под `strict`; исправлена патчем по существующему в проекте приёму. Блокирующих находок нет.

---

## Next Action

План готов к `/ship-it`.
