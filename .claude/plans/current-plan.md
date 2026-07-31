# Plan: Календарь дней рождения

> Ревью пройдено шесть раз, все — `APPROVE_WITH_CHANGES`:
> `.claude/reviews/2026-07-31_15-18-44_birthday-calendar.md` (pass 1, 6 правок),
> `.claude/reviews/2026-07-31_15-23-57_birthday-calendar.md` (pass 2, 4 правки),
> `.claude/reviews/2026-07-31_15-27-35_birthday-calendar.md` (pass 3, 3 правки),
> `.claude/reviews/2026-07-31_15-30-56_birthday-calendar.md` (pass 4, 3 правки),
> `.claude/reviews/2026-07-31_15-33-53_birthday-calendar.md` (pass 5, 2 правки),
> `.claude/reviews/2026-07-31_15-36-18_birthday-calendar.md` (pass 6, 1 правка — только эта строка).
> **Цикл ревью исчерпан** (pass 7 подтвердил): содержательных дефектов нет,
> последние проходы находили только регрессии от собственных правок.
> **Все открытые вопросы закрыты** — решения по [C5], [C9], [C13] в конце файла.
> План готов к `/ship-it`.
> Предыдущий план (PIN-логин) сохранён в `.claude/plans/2026-07-24_pin-login.md`.

**Goal:** Страница `/calendar`, доступная любому авторизованному пользователю, с двумя масштабами просмотра — месяц (подробно) и год (обзор с переходом в детали) — показывающая дни рождения сотрудников на основе уже существующего поля `Account.birthDate`.

**Context:** Спека утверждена (`docs/superpowers/specs/2026-07-31-birthday-calendar-design.md`). Research (`.claude/research/birthday-calendar.md`) подтвердил: готовые календарные библиотеки решают соседние задачи (выбор даты / расписание со временем), новых зависимостей не добавляем. Backend, БД и API не меняются — `GET /api/accounts` уже отдаёт `birthDate` любому авторизованному (доказано реализацией `RolesGuard`: маршруты без `@Roles()` открыты всем).

**Total estimate:** 2.5–3 часа (одна сессия Claude Code)

---

## Phase 1: Календарь по месяцам с панелью «Ближайшие»

**Estimate:** 1.5–2 часа

**What changes:**
- `frontend/src/entities/account/lib/birthdays.ts` — чистый модуль: `BirthdayEvent`, `birthdaysByDay`, `upcomingBirthdays`, `turningAge`, `todayInAppZone(now: Date)`, `accountsMissingBirthDate`
- `frontend/src/entities/account/lib/birthdays.test.ts` — unit-тесты чистой логики
- `frontend/src/entities/account/index.ts` — публичный экспорт модуля
- `frontend/src/shared/lib/plural.ts` — `pluralDays(n)` на `Intl.PluralRules('ru')`, возвращает **только** форму существительного (в проекте плюрализации нет вообще — проверено grep'ом)
- `frontend/src/shared/lib/plural.test.ts`
- `frontend/src/shared/lib/index.ts` — экспорт `pluralDays`
- `frontend/src/widgets/birthday-calendar/ui/month-grid.tsx` — сетка месяца с чипами людей
- `frontend/src/widgets/birthday-calendar/ui/month-grid.test.tsx`
- `frontend/src/widgets/birthday-calendar/ui/upcoming-panel.tsx` — ближайшие 5 дней рождения
- `frontend/src/widgets/birthday-calendar/ui/upcoming-panel.test.tsx`
- `frontend/src/widgets/birthday-calendar/index.ts`
- `frontend/src/pages/calendar/ui/calendar-page.tsx` — `PageContainer`, состояние года/месяца, раскладка, nudge, состояния загрузки/ошибки
- `frontend/src/pages/calendar/ui/calendar-page.test.tsx`
- `frontend/src/pages/calendar/index.ts`
- `frontend/src/app/providers/router-provider.tsx` — маршрут `/calendar` внутри `RequireAuth`, без `RequireAdmin`
- `frontend/src/widgets/app-sidebar/ui/sidebar-content.tsx` — пункт «Календарь» (`CalendarDays`) после «Задания», без `adminOnly`
- `frontend/src/widgets/app-sidebar/ui/sidebar-content.test.tsx` — добавить «Календарь» в `NAV_LABELS`
- `STRUCTURE.md`, `MEMORY.md`

**Acceptance criteria:**
- [ ] `/calendar` открывается у пользователя с ролью `user` и у админа; неавторизованного редиректит на `/login`
- [ ] Сетка месяца: недели с понедельника, корректный сдвиг первой недели, навигация `‹ ›` с переходом через границу года, кнопка «Сегодня» возвращает к текущим году и месяцу
- [ ] Сегодняшний день определяется в `APP_TIME_ZONE`, а не в зоне браузера; `todayInAppZone(now: Date)` **принимает момент времени аргументом** — иначе конверсию зоны невозможно протестировать (`TZ` задаётся до старта Node и из теста не меняется)
- [ ] **Страница обёрнута в `PageContainer`** — как все восемь существующих страниц
- [ ] `birthDate` разбирается только через `split('-')`; конструктор `new Date(iso)` для date-only строк не используется нигде
- [ ] **Аккаунты с `isActive === false` исключены из сетки и из панели «Ближайшие»** — у уволенного сотрудника день рождения не показывается
- [ ] **Некорректное значение `birthDate` не попадает в события, но учитывается в админском счётчике незаполненных дат** — битые данные видны, а не проглочены молча (`.claude/rules/no-fallbacks.md`). Некорректной считается строка, не прошедшая `BIRTH_DATE_REGEX`, **и формально валидная дата с годом больше текущего** (`2050-01-01` регексп проходит; поле заполняется через `<input type="date">`, где опечатка в годе обычна) — иначе в панели появится «исполняется −24»
- [ ] Клик по человеку открывает существующий `AccountDetailsDialog`
- [ ] Панель «Ближайшие» показывает 5 событий, продолжаясь в следующий год
- [ ] **Относительная подпись собирается так:** `0 → «сегодня»`, `1 → «завтра»`, `n ≥ 2 → «через N {pluralDays(n)}»`. Склонение при `n ≥ 2`: «через 2 дня», «через 5 дней», «через 22 дня», «через 25 дней». Захардкоженное «дней» недопустимо — нужен `Intl.PluralRules('ru')`
- [ ] **`pluralDays(n)` возвращает только форму существительного** («день» / «дня» / «дней») и ничего больше. Слова «сегодня» и «завтра» собирает `upcoming-panel.tsx` — функция с именем «pluralDays», возвращающая «сегодня», нарушает «Одна функция — одна задача» и «Имена читаемые» (`.claude/rules/code-quality.md`)
- [ ] **«исполняется N» считается от года, которому принадлежит событие**, а не от года `today` — иначе в конце декабря все январские дни рождения покажут возраст на единицу меньше
- [ ] Nudge: своя незаполненная дата → ссылка на `/`; дополнительно у админа — счётчик «N из M» со ссылкой на `/accounts`
- [ ] Состояния обработаны **по конвенции страниц проекта**: загрузка — `Loader2` со спиннером и «Загрузка…»; ошибка — блок с `TriangleAlert` по образцу `tasks-page.tsx:49-52` (не пустая сетка); отдельно — пустой месяц. `Skeleton` не используем: он применяется только в виджетах-таблицах, где повторяет строки
- [ ] Тесты написаны и проходят; `npm run lint`, `npm run typecheck`, `npm run build`, `npm run test` зелёные

**Implementation outline:**
0. **Ветка.** **Закоммитить** 26 текущих незакоммиченных файлов (scraper → monitoring, viral-videos, `vite.config.ts`) — именно закоммитить, **не** застэшить: решение [C13] выбрало базой `feature/pin-login` ровно потому, что календарь опирается на эти правки; стэш убрал бы их из ветки. Затем создать `feature/birthday-calendar`. Без этого календарь ляжет в `feature/pin-login` поверх чужой темы — нарушение «Один PR = одна тема» (`.claude/rules/git-branch.md`), и откатить его отдельно будет нельзя. **База — текущая `feature/pin-login`** (решение [C13]).
1. `birthdays.ts` — чистые функции. `todayInAppZone(now: Date)` берёт календарную дату переданного инстанта через `Intl.DateTimeFormat` с `timeZone: APP_TIME_ZONE` (момент времени — аргумент, системные часы внутри не читаются). Разбор `birthDate` через `split('-')`; некорректные даты (не прошедшие `BIRTH_DATE_REGEX` **или** с годом больше текущего) и аккаунты с `isActive === false` в события не попадают. `turningAge` считается **от года события**, а не от года `today`. Внутри — единообразно UTC-геттеры. 29 февраля в невисокосный год → 28 февраля. Порядок в дне: `fullName` через `localeCompare('ru')`, `null` в конец, при равенстве — по `id`. Отдельная `accountsMissingBirthDate(accounts)` считает активные аккаунты без корректной даты (пустые **и** битые) — источник числа для админского nudge.
2. Тесты на `birthdays.ts` — до компонентов, логика фиксируется первой.
3. `month-grid.tsx` — сетка на арифметике `Date.UTC`, ячейки с `AccountAvatar` + фамилия.
4. `pluralDays` в `shared/lib` (только существительное) + тест; `upcoming-panel.tsx` собирает подписи: «сегодня» / «завтра» / «через N {pluralDays(n)}».
5. `calendar-page.tsx` — `PageContainer`, `useAccounts()` + `useMyAccount()` + `useIsAdmin()`, состояние `{year, month}`, раскладка, nudge, состояния загрузки/ошибки по конвенции `tasks-page.tsx`.
6. Роут + пункт сайдбара + правка существующего теста сайдбара.
7. Self-review по `.claude/rules/self-review.md`, прогон всех гейтов, обновление `STRUCTURE.md` / `MEMORY.md`.

**Test strategy:**
- Unit (Vitest, `plural.test.ts`): `pluralDays` на 1 («день»), 2 («дня»), 5 («дней»), 21 («день»), 22 («дня»), 25 («дней») — все три русские формы, включая переход через 20. Только существительное; «сегодня»/«завтра» здесь не проверяются — это ответственность панели.
- Unit (Vitest, `birthdays.test.ts`): переход через границу года; **`turningAge` для события, перешедшего в следующий год (30 декабря → 5 января: возраст от следующего года)**; 29 февраля в високосный и невисокосный год; `turningAge`; **дата с будущим годом (`2050-01-01`) исключена из событий и попала в счётчик**; `birthDate: null` и невалидная строка не попадают в события; **`isActive === false` исключён**; **`accountsMissingBirthDate` считает и пустые, и битые значения**; несколько людей в один день и стабильность порядка; **`todayInAppZone` на фиксированном инстанте `2026-07-31T20:00:00Z` → в `Asia/Bishkek` это уже 1 августа** (проверяем саму конверсию зоны, а не `TZ` процесса — подменить её из теста нельзя).
- Component (RTL, `*.test.tsx`, **через `renderWithProviders` из `@/shared/lib/test-utils`** — он даёт QueryClient, `MemoryRouter` и `TooltipProvider`, без которых компоненты не смонтируются): число ячеек и сдвиг для месяца, начинающегося в воскресенье; подсветка сегодняшнего дня; клик по чипу открывает диалог; **подписи панели: «сегодня» при n = 0, «завтра» при n = 1, «через N …» при n ≥ 2**; пустое состояние панели; появление/отсутствие обоих вариантов nudge; состояния загрузки и ошибки.
- Manual: `/calendar` под админом и под `qa_nonadmin`; проверить, что пункт сайдбара виден обеим ролям.

---

## Phase 2: Обзор года с переходом в месяц

**Estimate:** 45–60 минут

**What changes:**
- `frontend/src/entities/account/lib/birthdays.ts` — `birthdayCountsByMonth`, `birthdayDaysByMonth` (считаются из того же `birthdaysByDay`)
- `frontend/src/entities/account/lib/birthdays.test.ts` — тесты новых функций
- `frontend/src/widgets/birthday-calendar/ui/year-grid.tsx` — 12 мини-месяцев, навигация `‹ 2026 ›`
- `frontend/src/widgets/birthday-calendar/ui/year-grid.test.tsx`
- `frontend/src/widgets/birthday-calendar/ui/view-switch.tsx` — переключатель «Месяц │ Год» на существующих `Tabs` из `shared/ui`
- `frontend/src/widgets/birthday-calendar/index.ts` — экспорты
- `frontend/src/pages/calendar/ui/calendar-page.tsx` — режим `'month' | 'year'`, общий год на оба вида
- `frontend/src/pages/calendar/ui/calendar-page.test.tsx` — тесты переключения и drill-down
- `STRUCTURE.md`

**Acceptance criteria:**
- [ ] Переключатель «Месяц │ Год»; по умолчанию открывается «Месяц»
- [ ] **Сетки месяца и года рендерятся внутри `TabsContent`** — Radix даёт связанные `tablist`/`tabpanel`, а не триггеры с `aria-controls` в никуда
- [ ] Вид «Год»: ровно 12 мини-месяцев со счётчиками и точками на днях с событиями; месяцы без событий приглушены; текущий месяц обведён
- [ ] Клик по мини-месяцу переводит страницу в режим «Месяц» именно на этот месяц того же года
- [ ] Год общий для обоих видов: переключение «Месяц → Год» показывает год выбранного месяца, а не обязательно текущий календарный
- [ ] В виде «Год» аватары не грузятся (только точки и счётчики) — 40 авторизованных `fetch` за аватарами не происходит
- [ ] Панель «Ближайшие» присутствует в обоих режимах
- [ ] Сетка года адаптивна: 4×3 desktop, 2×6 планшет, 1 колонка мобильный
- [ ] Тесты написаны и проходят; все гейты зелёные

**Implementation outline:**
1. Дописать `birthdayCountsByMonth` / `birthdayDaysByMonth` поверх `birthdaysByDay` (фильтр `isActive` наследуется автоматически) + тесты.
2. `view-switch.tsx` на существующих `Tabs`; содержимое каждого режима — в своём `TabsContent`. Свой переключатель не пишем.
3. `year-grid.tsx` — мини-сетки без аватаров, колбэк `onSelectMonth(monthIndex)`.
4. Поднять режим в `calendar-page.tsx`, связать drill-down.
5. Self-review, гейты, `STRUCTURE.md`.

**Test strategy:**
- Unit: `birthdayCountsByMonth` длины 12, сумма равна числу **активных** аккаунтов с валидной датой, месяц без событий даёт `0`; `birthdayDaysByMonth` кладёт 29 февраля невисокосного года в день 28.
- Component (через `renderWithProviders`): рендер 12 месяцев с верными счётчиками; клик вызывает колбэк с нужным индексом; навигация `‹ ›` меняет год; переключение режимов и drill-down на уровне страницы; отсутствие `AccountAvatar` в виде «Год».
- Manual: пройти год ‹ › и клик по месяцу; проверить раскладку на узком экране.

---

## Assumptions (проверено)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | `Account.birthDate` существует, `YYYY-MM-DD`, nullable | `Read backend/src/accounts/entities/account.entity.ts` | ✅ |
| 2 | `GET /api/accounts` реально доступен не-админу | `Read backend/src/auth/guards/roles.guard.ts` — «Routes without @Roles() stay open»; `findAll` без `@Roles` | ✅ |
| 3 | Frontend-тип `Account` содержит `birthDate`, `fullName`, `hasAvatar`, `isActive`, `updatedAt` | `Read frontend/src/entities/account/model/types.ts` | ✅ |
| 4 | `useAccounts()` / `useMyAccount()` / `useIsAdmin()` есть | `Read frontend/src/entities/account/model/queries.ts`, `sidebar-content.tsx` | ✅ |
| 5 | `AccountDetailsDialog` готов к переиспользованию | `Read frontend/src/features/account-details/` | ✅ `{account, open, onOpenChange}` |
| 6 | `Tabs` есть в `shared/ui`, Radix-based | `Read frontend/src/shared/ui/tabs.tsx` | ✅ |
| 7 | `APP_TIME_ZONE = 'Asia/Bishkek'` | `Read frontend/src/shared/lib/datetime.ts` | ✅ |
| 8 | Безопасный разбор date-only уже принят в проекте | `Read frontend/src/shared/lib/birth-date.ts` | ✅ `formatBirthDate` через `split` |
| 9 | Календарного компонента в `shared/ui` нет | `ls frontend/src/shared/ui/` | ✅ не найден |
| 10 | Пользователь редактирует свою дату на `/` | `Read frontend/src/pages/about-me/ui/profile-card.tsx:174` | ✅ |
| 11 | Заполнена 1 дата из 40 — nudge оправдан | `psql … SELECT count(*), count("birthDate") FROM account` | ✅ |
| 12 | `AccountAvatar` грузит фото отдельным авторизованным `fetch` | `Read frontend/src/entities/account/ui/account-avatar.tsx:49` | ✅ принимает полный `Account` |
| 13 | Vitest настроен: jsdom, globals, `include: src/**/*.{test,spec}.{ts,tsx}` | `Read frontend/vitest.config.ts` | ✅ |
| 14 | Есть общий тест-хелпер с провайдерами | `Read frontend/src/shared/lib/test-utils.tsx` | ✅ `renderWithProviders` |
| 15 | Тест сайдбара перечисляет пункты через `NAV_LABELS` | `Read frontend/src/widgets/app-sidebar/ui/sidebar-content.test.tsx` | ✅ |
| 16 | `entities/account/lib/` ещё не создан | `ls -R frontend/src/entities/account/` | ✅ |

---

## Out of scope (явно не делаем)

- Уведомления о днях рождения в Telegram.
- Другие типы событий, кроме дней рождения.
- Любые изменения backend, миграции, новые эндпоинты.
- Импорт/бэкфилл дат рождения — данные наполняются пользователями через профиль.
- Синхронизация режима и месяца с URL (`?view=year&month=8`) — решение зафиксировано в спеке.

---

## Risks / Unknowns

- **Рабочее дерево не чистое.** На ветке `feature/pin-login` уже лежат незакоммиченные правки (scraper → monitoring, `viral-videos`, `vite.config.ts`). → Перед стартом **закоммитить** их (не стэшить — см. шаг 0 и решение [C13]), чтобы диф календаря читался отдельно; `sidebar-content.test.tsx` уже изменён — правку пункта меню вносить поверх текущего состояния файла, а не по памяти.
- **Off-by-one при разборе дат.** Главный баг-класс из research'а. → Митигация в acceptance criteria Phase 1 (запрет `new Date(iso)`, единообразные UTC-геттеры) + unit-тест на **фиксированном инстанте** (`2026-07-31T20:00:00Z` → 1 августа в `Asia/Bishkek`). Подменять зону процесса из теста нельзя — `TZ` задаётся до старта Node.
- **`.claude/rules/git-branch.md` устарел — не следовать буквально.** Правило предписывает ветвиться от `dev` и открывать MR в GitLab. Фактически: ветки `dev` **не существует** (ни локально, ни на origin), а remote — **GitHub** (`github.com/ZhanybekDev/control_like.git`). → **Решено [C13]:** ветвимся от текущей `feature/pin-login`. Само правило стоит обновить отдельной задачей (`dev` → `main`, GitLab → GitHub).
- **Почти пустые данные (1 из 40).** Тесты не должны опираться на прод-данные. → Все тесты на фикстурах; визуальную проверку делать, временно заполнив пару дат через профиль.
- **Ручная верификация: credentials восстанавливаются локально.** Вход `admin`/`admin` на локальной БД возвращает `401` (пароль сменился в ходе работ по PIN-логину). → **Решено [C9]:** перед manual-шагами сбросить хеш админа в **локальной** БД на `admin`/`admin` и выполнить проверку. Прод не трогаем. Ручная верификация из-за этого **не пропускается**.
- **Известное ограничение (принято осознанно):** `AccountAvatar` не кэширует загрузку между инстансами — человек, попавший одновременно в сетку и в панель «Ближайшие», грузится дважды. При ≤ ~13 аватарах на экране слой кэширования не оправдан.

---

## Решения по открытым вопросам (приняты 2026-07-31, до `/ship-it`)

- **[C5] → вариант (а): оставить как есть.** Эндпоинт и так открыт не-админам;
  календарь ничего не меняет на сервере. Задача остаётся frontend-only.
  Сужение payload'а — отдельная задача, не эта.
- **[C9] → сбросить локальный хеш админа** на `admin`/`admin` и выполнить ручную
  верификацию. **Только локальная БД**, прод не трогаем.
- **[C13] → ветвиться от текущей `feature/pin-login`.** Календарь опирается на
  работы по PIN-логину и на 26 незакоммиченных правок scraper/monitoring, которые
  есть только здесь. Перед созданием ветки — закоммитить текущие изменения.

Исходные формулировки вопросов сохранены ниже для контекста.

---

## Открытые вопросы (закрыты — см. решения выше)

**[C5] Приватность payload'а `GET /api/accounts`.** Эндпоинт отдаёт **полные** сущности,
включая `pin` (14-значный национальный идентификатор) и `phone` всех сотрудников.
Он открыт не-админам и сейчас, но до сих пор ни одна страница для рядового пользователя
его не вызывала — «Пользователи» админ-only. Календарь станет первым местом, где браузер
обычного сотрудника выкачивает ПИНы всех коллег. Календарь их не отображает, но данные
лежат в памяти вкладки и видны в devtools.

- **(а) Оставить как есть** — на сервере ничего не меняется, план остаётся frontend-only.
- **(б) Добавить узкий `GET /api/accounts/birthdays`** (`id`, `fullName`, `birthDate`, `hasAvatar`) — выводит задачу за рамки «только frontend», +фаза на backend, ~40–60 минут.

*(Исторический контекст. Решение принято — вариант (а), см. блок «Решения» выше.)*

**[C13] База для feature-ветки.** `.claude/rules/git-branch.md` требует ветвиться от
`dev` — **такой ветки в репозитории нет** (проверено `git branch -a`), а remote не
GitLab, а GitHub. Варианты: **(а)** от `main` — чистая ветка, но без незакоммиченных
работ по scraper/monitoring; **(б)** от текущей `feature/pin-login` — календарь ляжет
поверх незамёрдженной темы. Отдельно стоит решить, обновлять ли само правило
(`dev` → `main`, GitLab → GitHub).

**[C9] Credentials для ручной верификации.** `admin`/`admin` больше не подходит
(`401` на локальной БД), пароль `qa_nonadmin` неизвестен. Нужно либо сообщить пароли,
либо разрешить сбросить локальный хеш админа. Без этого manual-шаги обеих фаз
невыполнимы, и закрытие verification-гейта опирается только на автотесты.

---

## Golden Rule compliance

- ✅ Каждая фаза production-ready и выкатывается независимо: Phase 1 — рабочий календарь по месяцам, Phase 2 — добавляет масштаб года
- ✅ Нет stub / MVP / placeholder паттернов
- ✅ Vertical slices по пользовательскому сценарию, не по слоям
- ✅ Тесты внутри каждой фазы, отдельной фазы «тесты» нет
- ✅ Нет подготовительной и полировочной фаз
- ✅ Claude-scale эстимация в часах
