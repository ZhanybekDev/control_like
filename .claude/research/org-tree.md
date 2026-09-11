# Research: OrgTree — дерево оргструктуры

**Дата:** 2026-09-11 (September 2026)

## 1. Что искали

Переиспользуемый компонент дерева/пирамиды сотрудников на три сценария (онбординг, кадры,
мониторинг задач) плюс серверная часть: иерархия, агрегаты по поддереву, оповещение в Telegram
с cooldown.

## 2. Готовые решения — и почему они не берутся

Заказчиком **явно отвергнуты до начала работы**: React Flow, d3, готовые org-chart библиотеки
(`react-organizational-chart`, `orgchart.js`, `GoJS`, `dhtmlxDiagram`). Причина в постановке:
ноды статичны и не перетаскиваются, а всё перечисленное тянет canvas/SVG-движок,
собственную модель координат и свою систему событий ради задачи, которую решает вложенный `ul`.

Отдельно рассматривался `react-accessible-treeview` (реализует WAI-ARIA tree pattern). Не берётся:
это список с отступами, а не пирамида сверху вниз; render-props под карточку с метриками и
действиями там нет, а переопределять пришлось бы почти всё.

**Вывод: новая зависимость не добавляется.** Всё, что нужно, уже лежит в `package-lock.json` —
см. п. 4.

## 3. Текущая практика (сентябрь 2026)

### Доступность дерева
WAI-ARIA APG предписывает `role="tree"` на контейнере, `role="treeitem"` на узле, `role="group"`
на списке детей, плюс `aria-expanded`, `aria-level`, `aria-setsize`, `aria-posinset`.

Фокус — **roving tabindex**, а не `aria-activedescendant`: на всё дерево ровно один `tabIndex=0`,
остальные `-1`, Tab входит и выходит из виджета, а не обходит узлы. Практика подтверждает выбор:
`aria-activedescendant` ведёт себя нестабильно в VoiceOver на macOS и iOS. Клавиши: ↑ ↓ по видимым
узлам, → раскрыть или перейти к первому ребёнку, ← свернуть или перейти к родителю, Home/End,
Enter активировать.

### Раскладка
Современный подход к org-chart без библиотеки — вложенные списки + CSS Grid/Flexbox, связи
псевдоэлементами `::before`/`::after`, media query для перехода в вертикальное дерево на узком
экране. Позиции и линии считает движок рендеринга браузера, главный поток свободен.

### Рекурсия в PostgreSQL
`WITH RECURSIVE ... CYCLE <колонки> SET <флаг> USING <путь>` — штатная защита от зацикливания,
**с PostgreSQL 14**, в 17 (наша версия) на месте. Рекурсия сама останавливается на обнаруженном
цикле, флаг и путь приезжают колонками результата. Это снимает необходимость писать обход
массивом руками и страховать запрос `LIMIT`-ом.

## 4. Что уже есть в проекте (anti-reinvent)

| Нужно | Уже есть | Где |
|---|---|---|
| Popover, HoverCard, AlertDialog, Progress, Toast | **Всё в lock-файле** — зонтик `radix-ui@1.4.3` тянет 57 примитивов, включая `react-popover`, `react-hover-card`, `react-alert-dialog`, `react-progress`, `react-toast` | `frontend/package-lock.json` |
| Стиль обёрток shadcn | `import { Dialog as DialogPrimitive } from 'radix-ui'` | `shared/ui/dialog.tsx`, `dropdown-menu.tsx`, `tooltip.tsx` |
| Выбор сотрудника с поиском | `SearchableSelect` — комбобокс с поиском, второй строкой-подсказкой, порталом и клавиатурой | `shared/ui/searchable-select.tsx` |
| Аватар сотрудника | `AccountAvatar` (authenticated fetch → blob URL) поверх `UserAvatar` (инициалы) | `entities/account/ui/account-avatar.tsx` |
| Выбор месяца | `MonthPicker` + `currentMonthValue` | `shared/ui/month-picker.tsx` |
| Счёт задач по сотруднику | `taskStats(period)` — `total` и `accepted` (статус «Принято») одним запросом | `backend/src/kpd/kpd-activity.service.ts:503` |
| Связь account → user в SQL | `JOIN "user" u ON u."username" = COALESCE(a."telegramUsername", a."username")` | там же, :515 |
| Та же связь в коде | `loginUsernameOf(account)` | `backend/src/common/login-username.ts` |
| Отправка ЛС в Telegram | `TelegramSender` за токеном `TELEGRAM_SENDER`, модуль-лист без цикла | `backend/src/telegram/telegram-sender.ts` |
| Вынос SQL-выражения в общее место + сверка с настоящим PG | `secondment.sql.ts` + `secondment.sql.spec.ts` | `backend/src/accounts/lib/` |
| Скелет загрузки | `Skeleton` | `shared/ui/skeleton.tsx` |
| Вкладки в адресе (`?tab=`) | `activity-page.tsx` | `pages/activity/ui/` |

**Чего в проекте нет и что придётся написать:** иерархии (колонки `managerId`), любых деревьев
в UI, тостов, и рекурсивных запросов — ни одного `WITH RECURSIVE` в `backend/src`.

## 5. Ловушки

1. **Задачи висят на `user`, дерево — на `account`.** Связь между ними не внешний ключ, а совпадение
   имени логина. Агрегат обязан ходить через готовый `COALESCE`-join, иначе сотрудник с Telegram-хэндлом
   потеряет свои задачи.
2. **`isSuperuser` даёт пустой `permissions`.** Любая проверка права обязана смотреть флаг ДО списка,
   иначе администратор окажется «бесправным» (прямо оговорено в `auth.types.ts`).
3. **i18n роняет сборку.** `locales.test.ts` требует кыргызский перевод для каждого русского ключа,
   отсутствие ключей-сирот и несовпадение строк. Новый текст — сразу в оба файла.
4. **Утечка справочника уже случалась** (MEMORY.md, 2026-09-05): право `accounts.view` оказалось
   у роли `user`, и сотрудники получили ПИНы с телефонами. Отсюда правило проекта: что нельзя
   показывать — не кладём в ответ вообще, а не прячем в разметке.
5. **Кэш прав живёт в памяти процесса.** `RolesService` держит права до перезапуска; правки через
   интерфейс сбрасывают кэш сами, прямой SQL — нет.
6. **`window.confirm` и строка под кнопкой** — текущая обратная связь проекта. Тост вводится впервые,
   значит провайдер нужно смонтировать в `app/index.tsx` рядом с `TooltipProvider`.

## 6. Рекомендация

Писать своё, опираясь на то, что уже лежит в проекте: примитивы Radix из зонтика (ноль новых
зависимостей), вложенные `ul/li` + CSS-псевдоэлементы для раскладки, roving tabindex по APG,
`WITH RECURSIVE ... CYCLE` для поддерева и проверки циклов, существующий `TELEGRAM_SENDER` для
оповещений, существующий `COALESCE`-join для метрик.

## 7. Источники

- [WAI-ARIA APG / roving tabindex — Accessibility.build](https://accessibility.build/guides/accessible-tree-view)
- [Considerations for making a tree view component accessible — GitHub Blog](https://github.blog/engineering/user-experience/considerations-for-making-a-tree-view-component-accessible/)
- [Keyboard Navigation Patterns for Complex Widgets (2026) — UXPin](https://www.uxpin.com/studio/blog/keyboard-navigation-patterns-complex-widgets/)
- [CSS flex-based orgchart — DZone](https://dzone.com/articles/css-flex-based-orgchart-with-zk)
- [PostgreSQL 17 — 7.8. WITH Queries (CTE)](https://www.postgresql.org/docs/17/queries-with.html)
- [Safe Recursive Queries in PostgreSQL: CYCLE clause — Mamezou](https://developer.mamezou-tech.com/en/blogs/2025/01/17/cycle-postgres/)
