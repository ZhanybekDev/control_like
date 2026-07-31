# Plan Review — birthday-calendar

**Timestamp:** 2026-07-31 15:18:44
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** MEDIUM
**Plan source:** inline (saved to `.claude/plans/current-plan.md`)
**Files touched (по плану):** 24
**Probed assumptions:** 16
**Failed assumptions:** 0 hard / 4 неполных (закрыты правками)
**Applied fixes:** 6

---

## Original Plan (snapshot)

План выдан inline в предыдущем сообщении: 2 фазы (Phase 1 — месяц + панель «Ближайшие»,
Phase 2 — обзор года), 11 assumptions, out of scope, risks, Golden Rule compliance.
Полный текст сохранён в `.claude/plans/current-plan.md` уже в исправленном виде;
изменения относительно оригинала перечислены в Applied Fixes.

---

## Assumption Register

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | `Account.birthDate` есть, `YYYY-MM-DD`, nullable | `Read backend/src/accounts/entities/account.entity.ts` | ✅ |
| 2 | **`GET /api/accounts` реально доступен не-админу** | `Read backend/src/auth/guards/roles.guard.ts` | ✅ **критично**: «Routes without @Roles() stay open»; `findAll` без `@Roles` |
| 3 | Frontend-тип `Account` содержит `birthDate`, `fullName`, `hasAvatar`, `updatedAt` | `Read frontend/src/entities/account/model/types.ts` | ✅ |
| 4 | `useAccounts()` / `useMyAccount()` существуют | `Read frontend/src/entities/account/model/queries.ts` | ✅ |
| 5 | `useIsAdmin()` существует | `Grep '@/entities/session'` в `sidebar-content.tsx` | ✅ |
| 6 | `AccountDetailsDialog` переиспользуем | `Read frontend/src/features/account-details/` | ✅ props `{account, open, onOpenChange}` |
| 7 | `Tabs` есть в `shared/ui` | `Read frontend/src/shared/ui/tabs.tsx` | ✅ Radix-based (`TabsPrimitive.Root`) |
| 8 | `APP_TIME_ZONE = 'Asia/Bishkek'` | `Read frontend/src/shared/lib/datetime.ts` | ✅ |
| 9 | Безопасный разбор date-only принят в проекте | `Read frontend/src/shared/lib/birth-date.ts` | ✅ `formatBirthDate` через `split('-')` |
| 10 | Календарного компонента в `shared/ui` нет | `ls frontend/src/shared/ui/` | ✅ не найден |
| 11 | `entities/account/lib/` ещё не существует | `ls -R frontend/src/entities/account/` | ✅ (api, model, ui, index.ts) |
| 12 | Vitest сконфигурирован | `Read frontend/vitest.config.ts` | ✅ jsdom, globals, `setupFiles: ./vitest.setup.ts`, include `src/**/*.{test,spec}.{ts,tsx}` |
| 13 | **Существует общий хелпер рендера тестов** | `Read frontend/src/shared/lib/test-utils.tsx` | ⚠️ `renderWithProviders` (QueryClient + MemoryRouter + TooltipProvider) — **в плане не упомянут** |
| 14 | Тест сайдбара перечисляет пункты меню списком | `Read frontend/src/widgets/app-sidebar/ui/sidebar-content.test.tsx` | ✅ `NAV_LABELS` / `ADMIN_LABELS` |
| 15 | `AccountAvatar` принимает полный `Account` | `Read frontend/src/entities/account/ui/account-avatar.tsx:49` | ⚠️ принимает `account: Account`, **делает отдельный авторизованный `fetch` на каждый инстанс** |
| 16 | **`Account.isActive` существует** | `Read frontend/src/entities/account/model/types.ts` | ⚠️ существует, **план и спека его не учитывают** |

---

## Findings by Dimension

### D1. Domain Model Audit
**C1 (Critical).** Тип `Account` содержит `isActive: boolean`, но ни спека, ни план не
определяют поведение для деактивированных аккаунтов. Сейчас все 40 активны, поэтому
дефект не проявится на текущих данных — и всплывёт ровно тогда, когда кого-то уволят:
у бывшего сотрудника продолжит показываться день рождения, в том числе в панели
«Ближайшие». Классический баг «работает на демо-данных».

### D2. Cross-Component Pipeline
**C2 (Critical).** План описывает компонентные тесты, но не упоминает
`renderWithProviders` из `@/shared/lib/test-utils`. Компоненты страницы используют
TanStack Query (`useAccounts`), `react-router` (ссылки nudge на `/` и `/accounts`) и
`TooltipProvider`. Голый `render()` из RTL упадёт на отсутствии провайдеров — ship-it
потратит итерацию на выяснение, хотя готовый хелпер лежит в кодбазе.

### D3. Cost / Resource Profile
**Не применено (severity: low).** `AccountAvatar` грузит фото отдельным авторизованным
`fetch` на каждый смонтированный инстанс, без общего кэша. Человек, попавший
одновременно в сетку месяца и в панель «Ближайшие», будет загружен дважды. При текущем
масштабе (≤ ~13 аватаров на экран) это приемлемо и не оправдывает вводить слой
кэширования. Зафиксировано как известное ограничение, а не как правка.

### D6. Failure Mode Analysis
**C3 (Critical).** Спека предписывает молча отбрасывать `birthDate`, не проходящий
`BIRTH_DATE_REGEX`. Отбрасывать из событий — правильно (одна битая строка не должна
ронять страницу), но **молча** — это ровно то, что запрещает
`.claude/rules/no-fallbacks.md` («Фолбэки прячут проблемы»): администратор никогда не
узнает, что в БД лежит мусор. При этом `console.warn` запрещён `code-quality.md`
(«Нет `console.log`»). Разрешение: битые значения учитываются в админском счётчике
незаполненных дат — проблема становится видимой в UI, без глушения и без логов.

### D8. Abstraction Level
**C4 (Critical).** План предлагает `view-switch.tsx` на `Tabs`, но не говорит, что
рендерить внутри. Radix `Tabs.Root` без `Tabs.Content` даёт `role="tablist"` с
триггерами, у которых `aria-controls` указывает в никуда — сломанная a11y-семантика.
Правка: сетки месяца и года рендерятся внутри `TabsContent`, тогда переключатель —
настоящие вкладки.

### D11. Output Verification
**M-findings.** Acceptance criteria Phase 1 не содержали проверки, что деактивированные
аккаунты исключены, и что тесты идут через общий хелпер. Добавлено.

### D12. Prior Art / Build vs Adopt
Clean. Research (`.claude/research/birthday-calendar.md`) рассмотрел `react-day-picker`
(основа shadcn Calendar), `FullCalendar`, `react-big-calendar` и обосновал отказ:
первый — date-picker с семантикой выбора, два других — планировщики со временем суток
и собственным CSS. Решение «нативный `Date`» подтверждено.

---

## Hard Rules Violations

### H1. Молчаливое проглатывание битых данных
- **Rule:** `.claude/rules/no-fallbacks.md` — «Фолбэки прячут проблемы»,
  «Не глуши ошибки»; `.claude/rules/code-quality.md` — «Нет `console.log`».
- **Where in plan:** Phase 1, Implementation outline п.1 («строки, не проходящие
  `BIRTH_DATE_REGEX`, отбрасываются как `null`»).
- **Fix applied:** битые значения по-прежнему не попадают в события, но включаются в
  админский счётчик как «нет корректной даты рождения» — проблема видна в UI.

### H2. Research requirement
- **Rule:** `CLAUDE.md` — «Приоритет: Exa MCP → Context7 → WebSearch».
- **Status:** нарушения нет. Exa и Context7 MCP в сессии не подключены; использован
  документированный fallback `WebSearch`, факт явно зафиксирован в шапке
  `.claude/research/birthday-calendar.md`. Ограничение отмечено: версии библиотек не
  подтверждены через Context7 — но поскольку итоговое решение «не добавлять
  зависимости», на план это не влияет.

---

## BLOCKING Findings

Нет.

---

## Critical Findings

### C1. Деактивированные аккаунты не исключены
- **Dimension:** D1
- **Where:** Phase 1 — `birthdays.ts`, acceptance criteria
- **Problem:** день рождения уволенного сотрудника продолжит показываться.
- **Recommendation:** фильтровать `isActive === true` в `birthdaysByDay` /
  `upcomingBirthdays`; покрыть тестом.
- **Applied:** Yes

### C2. Тесты без `renderWithProviders`
- **Dimension:** D2
- **Where:** Phase 1 и Phase 2 — Test strategy
- **Problem:** компонентные тесты упадут без QueryClient / Router / Tooltip провайдеров.
- **Recommendation:** явно указать `renderWithProviders` из `@/shared/lib/test-utils`.
- **Applied:** Yes

### C3. Битые даты глушатся молча
- **Dimension:** D6 / H1
- **Applied:** Yes (учитываются в админском счётчике)

### C4. `Tabs` без `TabsContent`
- **Dimension:** D8
- **Applied:** Yes

### C5. Данные `pin` и `phone` уезжают в браузер обычного пользователя
- **Dimension:** D5 (Input/Output Waste) + приватность
- **Where:** Phase 1 — использование `useAccounts()` на странице для всех ролей
- **Problem:** `GET /api/accounts` отдаёт **полные** сущности, включая `pin`
  (14-значный ПИН, национальный идентификатор) и `phone` всех 40 человек. Эндпоинт
  открыт не-админам и сейчас (`RolesGuard` подтверждает), но до сих пор ни одна
  страница для обычного пользователя его не дёргала — «Пользователи» админ-only.
  Календарь станет **первым** местом, где браузер рядового сотрудника выкачивает ПИНы
  всех коллег. Сам календарь их не отображает — но payload лежит в памяти вкладки и
  в devtools.
- **Recommendation:** отдельный публичный срез (`GET /api/accounts/birthdays`,
  возвращающий только `id`, `fullName`, `birthDate`, `hasAvatar`) либо сужение
  `findAll` для не-админов.
- **Applied:** **No** — требует изменения backend, что план явно вынес в Out of scope.
  Решение за пользователем, см. Unresolved.

---

## Missing Steps (applied)

- M1. Фильтр `isActive` — добавлен в Phase 1 (outline п.1, acceptance criteria, тесты).
- M2. `renderWithProviders` — добавлен в Test strategy обеих фаз.
- M3. Битые даты в админском счётчике — добавлено в Phase 1 (outline, acceptance).
- M4. `TabsContent` — добавлено в Phase 2 (outline, acceptance).
- M5. Явное указание расширений тестов (`.test.ts` для логики, `.test.tsx` для
  компонентов) — соответствует `include` в `vitest.config.ts`.

---

## Applied Fixes (summary)

- **[C1/M1]** Phase 1: исключение аккаунтов с `isActive === false` из всех расчётов + тест.
- **[C2/M2]** Обе фазы: компонентные тесты через `renderWithProviders`.
- **[H1/C3/M3]** Phase 1: битые `birthDate` учитываются в админском счётчике, а не пропадают бесследно.
- **[C4/M4]** Phase 2: сетки рендерятся внутри `TabsContent` — корректная a11y-семантика вкладок.
- **[D3]** Phase 2: зафиксировано известное ограничение — повторная загрузка аватара при двойном рендере одного человека.
- **[M5]** Уточнены расширения тестовых файлов под `vitest.config.ts`.

---

## Unresolved (требует решения пользователя)

- **[C5]** `GET /api/accounts` отдаёт `pin` и `phone` всех сотрудников любому
  авторизованному пользователю. Календарь — первая страница, которая делает этот запрос
  от имени не-админа. Варианты: (а) оставить как есть — эндпоинт и так открыт, календарь
  ничего не меняет на сервере; (б) добавить узкий `GET /api/accounts/birthdays` и
  ходить в него — это выводит задачу за рамки «только frontend» и добавляет фазу.
  Правка не применена: выбор меняет объём работ и явно противоречит Out of scope.

---

## Verdict Rationale

Фактическая основа плана подтверждена чтением кода: ключевая предпосылка «страницу видят
все» доказана реализацией `RolesGuard`, все упомянутые хелперы, хуки и компоненты
существуют с заявленными сигнатурами. Галлюцинаций сущностей нет — оснований для BLOCK
нет. Найдены четыре исправимых дефекта (деактивированные аккаунты, отсутствие общего
тест-хелпера, молчаливое проглатывание битых дат, неполная семантика вкладок) — все
пропатчены в план. Один вопрос приватности вынесен пользователю, поскольку его решение
меняет границы задачи.

---

## Next Action

План обновлён и лежит в `.claude/plans/current-plan.md`. Пользователю принять решение по
[C5], затем запускать `/ship-it`.
