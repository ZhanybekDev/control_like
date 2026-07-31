# Plan Review — birthday-calendar (pass 2)

**Timestamp:** 2026-07-31 15:23:57
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** MEDIUM
**Plan source:** `.claude/plans/current-plan.md`
**Files touched (по плану):** 24
**Probed assumptions:** 23 всего (16 в pass 1 + 7 новых)
**Failed assumptions:** 0 hard / 3 новых расхождения с конвенциями проекта
**Applied fixes:** 4
**Предыдущий отчёт:** `.claude/reviews/2026-07-31_15-18-44_birthday-calendar.md`

---

## Original Plan (snapshot)

版 после pass 1 (6 правок применено), лежит в `.claude/plans/current-plan.md`.
Изменения pass 2 перечислены в Applied Fixes ниже.

---

## Assumption Register (новые проверки pass 2)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 17 | `vitest.setup.ts` существует | `Read frontend/vitest.setup.ts` | ✅ `@testing-library/jest-dom/vitest` + полифилл `matchMedia` |
| 18 | `useIsAdmin()` реально экспортирован | `Grep src/entities/session/` | ✅ `model/queries.ts:31`, реэкспорт в `index.ts` |
| 19 | `entities/*/lib/` — принятая в проекте структура | `ls -d src/entities/*/lib` | ✅ прецеденты: instagram, monitoring, scraper, task |
| 20 | **Страницы используют `PageContainer`** | `grep -rln PageContainer src/pages/` | ⚠️ **8 из 8 страниц используют — в плане не упомянут** |
| 21 | **Конвенция loading на уровне страницы** | `grep -rln Loader2 src/pages/` vs `Skeleton` | ⚠️ **`Loader2` + «Загрузка…» в 5 страницах; `Skeleton` только в 2 виджетах-таблицах — план предписывал `Skeleton`** |
| 22 | **Конвенция error на уровне страницы** | `Read src/pages/tasks/ui/tasks-page.tsx:49-52` | ⚠️ `query.isError` → блок с `TriangleAlert` — в плане не зафиксировано |
| 23 | `Tabs` + `TabsContent` уже применяются в проекте | `Read src/pages/tasks/ui/tasks-page.tsx:3-9` | ✅ подтверждает правку C4 из pass 1 |

---

## Findings by Dimension

### D7. Code Health Impact
**C6 (Critical).** План не упоминает `PageContainer`, хотя его используют **все восемь**
существующих страниц (`configuration`, `tasks`, `about`, `monitoring-post`, `about-me`,
`accounts`, `task`, `monitoring`). Новая страница без него получит другие отступы и
ширину, чем весь остальной интерфейс — визуальный рассинхрон, который заметят не на
ревью кода, а глазами в проде.

**C7 (Critical).** План предписывает `Skeleton` для состояния загрузки. Фактическая
конвенция страниц — `Loader2` со спиннером и текстом «Загрузка…» (`tasks`,
`monitoring`, `monitoring-post`, `about-me`, `task`); `Skeleton` применяется только
внутри двух виджетов-таблиц (`accounts-table`, `subscription-check`), где скелет
повторяет строки таблицы. Календарь — не таблица. Следование плану дало бы третий
вариант отображения загрузки в проекте. Аналогично для ошибки: конвенция —
`query.isError` → блок с `TriangleAlert` (`tasks-page.tsx:49-52`), в плане
формулировка была абстрактной («явное сообщение»).

### D11. Output Verification
**C8 (Critical).** Test strategy обещает проверить `todayInAppZone` «при подменённой зоне
браузера». Это невыполнимо: часовой пояс процесса задаётся `TZ` **до** старта Node, V8
кэширует данные `Intl`, и переключить зону из отдельного теста нельзя — тест либо
окажется невозможно написать, либо будет молча проверять не то. Ship-it упрётся в это
на середине фазы. Правка: `todayInAppZone(now: Date)` принимает момент времени
аргументом, и тест фиксирует инстант около полуночи UTC
(`2026-07-31T20:00:00Z` → в `Asia/Bishkek` это уже **1 августа**), проверяя саму
конверсию зоны, а не окружение процесса. Функция при этом остаётся чистой — как и
заявлено в спеке («„Сегодня“ всегда приходит аргументом»), то есть правка ещё и
устраняет внутреннее противоречие плана со спекой.

### D6. Failure Mode Analysis
**C9 (Critical, частично применимо).** Manual-проверки обеих фаз («`/calendar` под
админом и под `qa_nonadmin`») предполагают доступ к учётным записям, которого сейчас
нет: попытка входа `admin`/`admin` в этой же сессии вернула
`401 Invalid username or password` (пароль сменился в ходе работ по PIN-логину).
Пароль `qa_nonadmin` тоже неизвестен. Ручная верификация — единственный способ поймать
визуальные дефекты сетки, и она заблокирована. Правка: требование зафиксировано в
Risks с явным условием — получить credentials до фазы manual-проверки, иначе
verification-гейт закрывается только автотестами, и это должно быть сказано вслух,
а не молча пропущено.

---

## Hard Rules Violations

Новых нарушений в pass 2 не найдено. Правки pass 1 (H1 — видимость битых дат) в плане
присутствуют и сформулированы корректно.

---

## BLOCKING Findings

Нет.

---

## Critical Findings

### C6. `PageContainer` не упомянут
- **Dimension:** D7 · **Applied:** Yes

### C7. Loading/error расходятся с конвенцией проекта
- **Dimension:** D7 · **Applied:** Yes (`Loader2` + «Загрузка…», `TriangleAlert` для ошибки)

### C8. `todayInAppZone` невозможно протестировать как описано
- **Dimension:** D11 · **Applied:** Yes (момент времени — аргумент функции)

### C9. Нет credentials для ручной верификации
- **Dimension:** D6 · **Applied:** Yes (зафиксировано в Risks как условие, не как допущение)

---

## Missing Steps (applied)

- M6. `PageContainer` — добавлен в What changes и outline Phase 1.
- M7. `Loader2` / `TriangleAlert` — заменили `Skeleton` в acceptance criteria Phase 1.
- M8. Сигнатура `todayInAppZone(now: Date)` — уточнена в outline и в Test strategy.
- M9. Условие по credentials — добавлено в Risks.

---

## Applied Fixes (summary)

- **[C6/M6]** Страница строится внутри `PageContainer`, как все восемь существующих страниц.
- **[C7/M7]** Загрузка — `Loader2` + «Загрузка…»; ошибка — блок с `TriangleAlert` по образцу `tasks-page.tsx:49`. `Skeleton` убран.
- **[C8/M8]** `todayInAppZone(now: Date)` принимает инстант аргументом; тест проверяет конверсию на `2026-07-31T20:00:00Z` → 1 августа в `Asia/Bishkek`, без попыток подменить зону процесса.
- **[C9/M9]** Ручная верификация помечена как заблокированная до получения паролей `admin` / `qa_nonadmin`.

---

## Unresolved (требует решения пользователя)

- **[C5]** (перенесено из pass 1, решение не получено) `GET /api/accounts` отдаёт `pin`
  и `phone` всех сотрудников; календарь — первая страница, вызывающая эндпоинт от имени
  не-админа. Варианты (а) оставить / (б) узкий `GET /api/accounts/birthdays` (+фаза
  backend, 40–60 мин). Без ответа `/ship-it` пойдёт по варианту (а).
- **[C9-part]** Пароли `admin` и `qa_nonadmin` для локальной ручной проверки. Нужны
  либо credentials, либо разрешение сбросить локальный хеш админа.

---

## Verdict Rationale

Pass 2 не нашёл галлюцинаций и не нашёл новых нарушений правил проекта — основания для
BLOCK отсутствуют. Зато нашёл три расхождения с фактическими конвенциями кодбазы
(`PageContainer`, `Loader2`/`TriangleAlert`) и один невыполнимый пункт test strategy
(подмена часового пояса), который остановил бы ship-it на середине Phase 1. Все четыре
исправимы патчем и применены. Два вопроса остаются за пользователем: приватность
payload'а и доступ для ручной верификации.

---

## Next Action

План обновлён. Пользователю ответить по [C5] и [C9-part], затем `/ship-it`.
