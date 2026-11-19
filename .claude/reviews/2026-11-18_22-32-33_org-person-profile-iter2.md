# Plan Review — org-person-profile (iter 2)

**Timestamp:** 2026-11-18 22:32:33
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** MEDIUM
**Plan source:** /Users/mak/Desktop/ССИ/control_like/.claude/plans/org-person-profile.md
**Probed assumptions:** 6 (новые/изменённые места)
**Failed assumptions:** 0
**Applied fixes:** 8

---

## Original Plan (snapshot)

````
# Plan: Профиль человека из окна блока оргструктуры

**Goal:** нажали на человека в окне блока или ПССИ на странице «Оргструктура», и открылась его карточка. Сотрудник без `accounts.view` получает только публичный набор полей, и отрезает его сервер. С `accounts.view` открывается полная карточка, с `accounts.manage` служебная часть показывается так же, как сейчас.

**Context:** сейчас строка человека в `OrgPeopleSheet` (`frontend/src/pages/org/ui/org-people-sheet.tsx`) ничего не делает при нажатии. Для просмотра коллеги в проекте уже есть `AccountDetailsDialog` (`features/account-details`) с двумя формами: публичной (`DirectoryEntry`, её открывают календарь и лента дней рождения) и полной (`Account`, её открывает таблица пользователей). Нужен ещё один источник публичной формы: в нём должность, подразделение и блоки, потому что оргструктура с 2026-11-11 и так открывает их всем (docs/ROLES.md §87). Принцип «один маршрут — одна форма ответа» уже принят в проекте (комментарий над `GET /accounts/directory`), поэтому публичная карточка получает отдельный маршрут и не меняет форму ответа в зависимости от прав.

**Research:** skipped. Задача расширяет существующий код (маршрут в `OrgController`, готовый `AccountDetailsDialog`, `AccountAvatar`, `useNameLabels`, `localizedName`). Новых библиотек и паттернов нет. Вложенные диалоги Radix уже работают на этой же странице: `AddToUnitDialog` открывается внутри `OrgPeopleSheet`.

**Total estimate:** 1–1,5 часа, одна сессия Claude Code.

---

## Рабочее место (до Phase 1)

Основная копия `~/Desktop/ССИ/control_like` стоит на `feature/video-reports` с чужой незакоммиченной работой (video-reports, карта выездов). Переключать в ней ветку нельзя, а смешивать оргструктуру с видеоотчётами в одной ветке запрещает «один PR — одна тема» (`.claude/rules/git-branch.md`).

**Ruling:** работа идёт в отдельном worktree от свежего `main` — `git worktree add ../control_like-wt/org-person-profile -b feature/org-person-profile main` (случай «переключаться нельзя» из раздела «Когда worktree всё-таки оправдан»). — Почему: чужие правки остаются нетронутыми, а diff этой задачи чистый. — Цена ошибки: если работать в основной копии, коммит захватит чужие файлы (`ru.json`, `ky.json`, `STRUCTURE.md`, `MEMORY.md`, `docs/ROLES.md` уже изменены там), а откатить это без потерь у другого исполнителя будет нельзя.

Шаги:
1. `git fetch origin && git worktree add ../control_like-wt/org-person-profile -b feature/org-person-profile origin/main`.
2. Скопировать в worktree `.env` из корня, `backend/` и `frontend/` (они вне git и сами не появятся).
3. `npm ci` в `backend/` и `frontend/` worktree.
4. Все пути ниже относятся к worktree. Файлы задачи в `main` совпадают с основной копией (проверено `git diff --stat main` по `backend/src/org`, `backend/src/accounts`, `frontend/src/pages/org`, `features/account-details`, `entities/org`), поэтому план от этого не меняется.

---

## Публичный набор полей (решение и обоснование)

Брал только то, что проект **уже** отдаёт любому авторизованному. Это объединение двух существующих публичных ответов, без новых полей:

| Поле | Где уже отдаётся всем | В карточке |
|---|---|---|
| ФИО | `/accounts/directory`, `/org/units/:id/people` | ✅ |
| Фото (`hasAvatar`, `updatedAt`; файл через `GET /accounts/:id/avatar`, маршрут без права) | оба | ✅ |
| Должность | `/org/.../people` (`PERSON_FIELDS`) | ✅ |
| Подразделение / ПССИ (`pssiName`) | оба | ✅ |
| Командировка: только место на сегодня (`secondedTo` или `null`), **без сроков** | `/accounts/directory` (считается через `isSeconded(row, today)`) | ✅ |
| Блоки оргструктуры (id, name, labelRu, labelKy) | `/org/units`, а состав блока видно через `/org/.../people` | ✅ |
| Instagram, только если `showsInstagram`, иначе `null` | `/accounts/directory` | ✅ |
| Дата рождения **полностью, с годом** | `/accounts/directory`. Лента дней рождения сама показывает возраст («исполняется N», `turningAge`) | ✅ |

**Не входит** (сейчас это видно только с `accounts.view` или в узком контексте): телефон (он же логин входа), Telegram (handle и chatId), кабинет (виден только участникам чата своего кабинета), даты командировки, статус, подписка, подрядчик, язык, даты создания и изменения, пароль. Рабочего телефона в схеме нет: `account.phone` используется как ключ входа (CLAUDE.md, flow 1), поэтому коллегам его не показываем.

---

## Phase 1: Публичная карточка коллеги из оргструктуры

**Estimate:** 45–60 минут

**What changes:**
- `backend/src/org/org-units.sql.ts`: новый `PERSON_CARD_SQL`. Использует тот же CTE `UNIT_MEMBERS`, явно перечисляет колонки (`id`, `fullName`, `position`, `pssiName`, `username`, `showsInstagram`, `birthDate`, `secondedTo`, `secondedFrom`, `secondedUntil`, `hasAvatar` = `"avatarMime" IS NOT NULL`, `updatedAt`), агрегирует блоки: `COALESCE(json_agg(json_build_object('id', u."id", 'name', u."name", 'labelRu', u."labelRu", 'labelKy', u."labelKy") ORDER BY u."sortOrder", u."id") FILTER (WHERE u."id" IS NOT NULL), '[]'::json) AS "units"` (у `json_build_object` аргументы идут парами «ключ, значение»). Соединение: `FROM "account" a LEFT JOIN unit_members um ON um."accountId" = a."id" LEFT JOIN "org_unit" u ON u."id" = um."unitId"`, как в `CANDIDATES_SQL`. Условие `WHERE a."id" = $1 AND a."isActive"`, `GROUP BY a."id"`. Дублей нет: `unit_members` даёт одну строку на пару «блок — человек», потому что у `org_unit_member` первичный ключ `(unitId, accountId)`. Территориальный блок в `unit_members` не попадает (у него нет `positions` и `subdivisions`, а поимённо в него не добавляют), поэтому у человека ПССИ `units` обычно `[]`; см. Ruling о ПССИ ниже.
- `backend/src/org/org-units.service.ts`: интерфейс `OrgPersonCard` { `id`, `fullName`, `position`, `pssiName`, `username: string | null`, `birthDate`, `secondedTo: string | null`, `hasAvatar`, `updatedAt`, `units: { id; name; labelRu; labelKy }[]` } и метод `personCard(accountId)`. Он явно собирает объект: `username` = `showsInstagram ? username : null`, `secondedTo` = `isSeconded(row, todayIsoInAppZone()) ? secondedTo : null`. `showsInstagram`, `secondedFrom` и `secondedUntil` наружу не уходят. Если строки нет (нет такой карточки или человек уволен), бросает `NotFoundException('Сотрудник не найден или уволен')`. Это тот же текст, что в `addMembers`.
- `backend/src/org/org.controller.ts`: метод `personCard(@Param('accountId', ParseIntPipe) accountId: number): Promise<OrgPersonCard>` с `@Get('people/:accountId')`, без `@RequirePermission`, потому что чтение оргструктуры открыто всем авторизованным. Нечисловой id получает 400 от `ParseIntPipe`. В JSDoc контроллера («имена, фото, должности; телефон и Telegram сюда не попадают») дописать карточку человека: что в ней (Instagram при `showsInstagram`, дата рождения, место командировки на сегодня, блоки) и почему без права.
- `backend/src/org/org-units.sql.spec.ts` (реальный PostgreSQL): кейсы для `personCard`. Помощник `person()` сейчас принимает только `pssiName` и `isActive`: расширить его объектом переопределений полей `Account` (`username`, `showsInstagram`, `birthDate`, `secondedTo`, `secondedFrom`, `secondedUntil`), не заводя второй помощник.
- `backend/src/org/org.controller.spec.ts` (новый): у `personCard` нет `PERMISSIONS_KEY` и нет `IS_PUBLIC_KEY`. Маршрут доступен авторизованному, но не публичен. Образец чтения метаданных: `instagram-graph.controller.spec.ts` (`PERMISSIONS_KEY`) и `config-options/subdivision-regions.controller.spec.ts` (`Reflect.getMetadata(IS_PUBLIC_KEY, …)`). Оба есть в `main`; `video-reports-admin.controller.spec.ts` в `main` нет, это незакоммиченная чужая работа.
- `frontend/src/entities/org/model/types.ts`, `api/org-api.ts`, `model/queries.ts`, `index.ts`: тип `OrgPersonCard`, `orgApi.person(id, signal)` → `/org/people/${id}`, ключ `orgKeys.person(id)`, хук `useOrgPersonCard(accountId: number | null)` с `enabled: accountId !== null`.
- `frontend/src/features/account-details/ui/account-details-dialog.tsx`:
  - `account: Account | DirectoryEntry | OrgPersonCard | null`;
  - новые необязательные пропсы: `orgUnits?: readonly string[]` (уже локализованные названия блоков), `loading?: boolean`, `error?: Error | null`. При `account === null` и `error` показывается `role="alert"` с `error.message`, при `account === null` и `loading` показывается спиннер `Loader2`. В обоих состояниях остаётся `DialogTitle` (`t('fields.user')`), иначе Radix ругается на окно без заголовка. Без этих пропсов (календарь, таблица, лента дней рождения) ветка `account === null` остаётся как сейчас;
  - в публичной ветке для формы `OrgPersonCard` (`'position' in account && !('phone' in account)`) добавляются строки «Должность» (`names.position`), «Название ПССИ» (`names.subdivision`), «Откомандирован в» (`secondment.secondedTo`, только место, через `names.subdivision`, и только если `secondedTo !== null`). Для `DirectoryEntry` (календарь, дни рождения) вывод не меняется;
  - строка «Блоки оргструктуры» выводится в обеих ветках, когда передан `orgUnits`. Пустой список показывается как «—», как в соседних строках;
  - обновить JSDoc компонента: третья форма и откуда она приходит.
- `frontend/src/pages/org/ui/org-person-dialog.tsx` (новый, на уровне страницы): `OrgPersonDialog({ accountId, onClose })`. Тянет `useOrgPersonCard(accountId)`, локализует `units` через `localizedName(unit.name, unit, names.language)` и рендерит `AccountDetailsDialog` с `account = card`, `orgUnits`, `loading`, `error`.
- `frontend/src/pages/org/ui/org-people-sheet.tsx`: состояние `viewingId: number | null`. Аватар, имя и подпись строки оборачиваются в `<button type="button">` с `aria-label={t('orgUnits.openProfile', { name })}`, текст выровнен по левому краю, фокус видимый. Кнопка «убрать» (X) остаётся рядом и не вкладывается в эту кнопку. `<OrgPersonDialog>` рендерится внутри `DialogContent`, рядом с `AddToUnitDialog`. При закрытии окна блока `viewingId` сбрасывается. Работает в обоих режимах (`target` и `unassigned`).
- `frontend/src/shared/i18n/locales/ru.json`, `ky.json`: `orgUnits.openProfile` («Открыть профиль: {{name}}» / «Профилин ачуу: {{name}}») и `accounts.details.orgUnits` («Блоки оргструктуры» / «Структуранын блоктору»; в `ky.json` блок структуры уже называется «Структуранын блогу», `orgUnits.editTitle`). Правки точечные, через Edit, без переформатирования файла.
- Тесты: `frontend/src/pages/org/ui/org-people-sheet.test.tsx`, `features/account-details/ui/account-details-dialog.test.tsx`.

**Acceptance criteria:**
- [ ] `GET /org/people/:id` отдаёт ровно ключи `OrgPersonCard`. В тесте сравнивается весь список ключей, а не «нет ли телефона». Скрытый Instagram приходит как `null`, а не пустой строкой.
- [ ] Командировка: действующая отдаёт место, будущая или истёкшая отдаёт `null`, сроки не приходят никогда.
- [ ] `units` перечисляет блоки по должности, по подразделению и поимённо, без дублей. Если блоков нет (в том числе у человека ПССИ), приходит `[]`.
- [ ] Нечисловой id (`/org/people/abc`) отдаёт 400.
- [ ] Уволенный или несуществующий id отдаёт 404 с текстом «Сотрудник не найден или уволен».
- [ ] На маршруте нет `@RequirePermission` и `@Public` (проверено тестом метаданных). Без сессии запрос получает 401 от глобального guard.
- [ ] Нажатие на человека в окне блока (и в окне ПССИ) открывает карточку поверх окна блока. Escape закрывает только карточку, окно блока остаётся.
- [ ] Должность, подразделение, командировка и блоки показаны на языке сайта: ru и ky через `useNameLabels` и `localizedName`.
- [ ] Календарь и лента дней рождения выглядят как раньше: существующие тесты `AccountDetailsDialog` на форме `DirectoryEntry` зелёные и не переписаны.
- [ ] `locales.test.ts` (паритет ru/ky) и `no-hardcoded-text.test.ts` зелёные.
- [ ] `backend`: `npm run lint`, `npm run build`, `npm run test`; `frontend`: `npm run lint`, `npm run build`, `npm run test`. Все зелёные, код выхода проверяется без `| tail`.

**Implementation outline:**
1. SQL и сервис `personCard` с явной сборкой ответа, затем маршрут в контроллере.
2. Тесты на реальном PG в `org-units.sql.spec.ts`: человек с должностью из блока A, подразделением блока B и поимённо в блоке C, каждый блок по одному разу. Человек ПССИ без блоков (`[]`). Скрытый Instagram, командировка трёх видов (даты считаются от `todayIsoInAppZone()`, а не литералами, иначе тест протухнет), уволенный, несуществующий id, полный список ключей.
3. Тест метаданных маршрута в `org.controller.spec.ts`.
4. Фронт: тип, API, хук. Затем расширение `AccountDetailsDialog`, `OrgPersonDialog`, кнопка в строке листа, ключи i18n.
5. Тесты фронта, после них self-review всего diff и обновление `docs/ROLES.md` (абзац «Оргструктура — из блоков-подразделений…» в разделе прав: `GET /org/people/:accountId` и его набор полей), `STRUCTURE.md`, `MEMORY.md`.

**Test strategy:**
- Unit/Integration backend (Jest + `control_like_test`): кейсы `personCard`, перечисленные выше. Тест метаданных маршрута.
- Unit frontend (Vitest + RTL): в `org-people-sheet.test.tsx` нажатие на «Открыть профиль: Кубатбеков Мелисбек» открывает `dialog` с должностью, подразделением и строкой «Блоки оргструктуры». При сессии без прав ни одного запроса к `/accounts/8` нет. Escape закрывает только карточку. Мок `fetch` должен различать `/org/people/8` и `/org/units/19/people`: нынешний `path.includes('/people')` поймал бы оба. Ещё он должен отвечать на `/auth/me` через `sessionFixture({ permissions })`, а на `/cabinets` пустым списком. Сейчас мок на любой другой адрес отдаёт `[unit]`, и после появления `AccountDetailsDialog` (его `useHasPermission` выполняется при каждом рендере листа, даже при закрытой карточке) `user.permissions.includes` упал бы с `TypeError` во всех трёх существующих тестах. В `account-details-dialog.test.tsx` форма `OrgPersonCard` без прав показывает должность, ПССИ, блоки и «Сотрудник скрыл свой логин», а телефона, Telegram и «Пароль для входа» нет. Отдельно проверяются `loading` и `error`.
- Manual (`TESTING-SKILL.md`, отдельная сессия): локальный стенд, вход под ролью «Сотрудник». В DevTools ответ `/org/people/:id` не содержит телефона. Переключиться на ky.

---

## Phase 2: Полная карточка для `accounts.view` / `accounts.manage`

**Estimate:** 30 минут

**What changes:**
- `backend/src/accounts/accounts.service.ts`: метод `findOneWithAvatarFlag(id)` возвращает `AccountWithAvatarFlag` по образцу `getMyProfile`. Нужен, потому что `GET /accounts/:id` сейчас отдаёт сущность без `hasAvatar`, и `AccountAvatar` показал бы инициалы вместо фото. Внутренние вызовы `findOne` не трогаются.
- `backend/src/accounts/accounts.controller.ts`: `findOne` вызывает `findOneWithAvatarFlag`. Право `accounts.view` остаётся. Фронт этот маршрут сейчас не вызывает (проверено grep), так что ломать нечего.
- `backend/src/accounts/accounts.service.spec.ts`: `hasAvatar` считается по `avatarMime`. Если карточки нет, 404.
- `frontend/src/entities/account/api/accounts-api.ts`, `model/queries.ts`, `index.ts`: `accountsApi.get(id)` и `useAccount(id: number | null, enabled: boolean)` с ключом `[...accountKeys.all, 'one', id]`. В комментарии написать, что звать его можно только при `accounts.view`.
- `frontend/src/pages/org/ui/org-person-dialog.tsx`: `canView = useHasPermission('accounts.view')`. С правом дополнительно тянется `useAccount(accountId, canView)`, и в `AccountDetailsDialog` уходит `Account`, а `orgUnits` по-прежнему берётся из публичной карточки, поэтому блоки видны и в полной форме. Без права `/accounts/:id` не запрашивается совсем. `loading` и `error` складываются из обоих запросов: ошибку показываем явно, тихого отката на публичную форму при 403 нет (NO FALLBACKS).
- Тесты: `frontend/src/pages/org/ui/org-people-sheet.test.tsx`.

**Acceptance criteria:**
- [ ] С `accounts.view` из окна блока открывается полная карточка: телефон, Telegram, кабинет, должность и блоки. Без `accounts.manage` служебной части (пароль, статус, подписка, даты) нет.
- [ ] С `accounts.manage` видны «Пароль для входа» и «Сбросить пароль», то есть то же, что в таблице пользователей.
- [ ] Фото в полной карточке грузится (`hasAvatar` приходит).
- [ ] Без права запросов к `/accounts/:id` нет (проверено в тесте по вызовам `fetch`).
- [ ] Все гейты lint, build и test на бэке и фронте зелёные.

**Implementation outline:**
1. `findOneWithAvatarFlag`, контроллер, тест сервиса.
2. `accountsApi.get`, `useAccount`, ветка по праву в `OrgPersonDialog`.
3. Тесты фронта на три сессии (`[]`, `['accounts.view']`, `['accounts.view','accounts.manage']`), затем self-review, `STRUCTURE.md` и `MEMORY.md`.

**Test strategy:**
- Unit backend: `accounts.service.spec.ts` (мок репозитория, как в соседних кейсах).
- Unit frontend: `org-people-sheet.test.tsx` с `sessionFixture({ permissions })`. Проверить, что приходит телефон, есть или нет «Пароль для входа», и что при пустых правах `fetch` ни разу не позвали с `/accounts/8`.
- Manual: под администратором открыть человека из блока, сверить с карточкой в «Пользователях».

---

## Assumptions (проверено)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | Чтение `/org/*` открыто всем авторизованным, должность в нём отдаётся | `org.controller.ts` (нет декоратора на `people`), `PERSON_FIELDS` в `org-units.sql.ts`, `docs/ROLES.md:87` | ✅ |
| 2 | Маршрут без `@RequirePermission` открыт любому авторизованному | CLAUDE.md, flow 2; паттерн теста в `instagram-graph.controller.spec.ts` и `subdivision-regions.controller.spec.ts` (оба в `main`) | ✅ |
| 3 | `AccountDetailsDialog` уже разделяет публичную и полную формы (`'phone' in account`) и служебную часть по `accounts.manage` | `features/account-details/ui/account-details-dialog.tsx` | ✅ |
| 4 | Instagram коллег отдаётся только при `showsInstagram`, иначе `null` | `AccountsService.directory()`, `accounts.service.spec.ts:176` | ✅ |
| 5 | Дата рождения с годом и возраст уже видны всем | `DirectoryEntry.birthDate`, `birthday-card.tsx:98` (`turningAge`) | ✅ |
| 6 | `accounts.manage` всегда идёт вместе с `accounts.view` | `findManageWithoutView` в `auth/permissions.ts` | ✅ |
| 7 | `GET /accounts/:id` (`accounts.view`) не отдаёт `hasAvatar`, а фронт его не вызывает | `accounts.service.ts:428`, grep по `frontend/src` | ✅ |
| 8 | `/org/people/:id` ещё не занят | `org.controller.ts` | ✅ |
| 9 | Названия блоков локализуются через `labelRu`/`labelKy` и `localizedName` | `org-unit.entity.ts`, `entities/config-option/index.ts:19`, `unit-chart.tsx` | ✅ |
| 10 | Вложенный диалог внутри `OrgPeopleSheet` уже используется | `AddToUnitDialog` внутри `DialogContent` | ✅ |
| 11 | Паритет ru/ky и отсутствие литералов проверяются тестами | `shared/i18n/locales.test.ts`, `no-hardcoded-text.test.ts` | ✅ |
| 12 | Даты карточки (`birthDate`, `secondedFrom`, `secondedUntil`) хранятся строками ISO, поэтому сырой SQL отдаёт строки, а не `Date` | `account.entity.ts`: `@Column({ type: 'varchar' })` | ✅ |
| 13 | `useHasPermission` падает, если `/auth/me` вернул не сессию | `entities/session/model/queries.ts:36` (`user.permissions.includes`) | ✅ |
| 14 | Территориальный блок не входит в `unit_members` | `UNIT_MEMBERS` в `org-units.sql.ts`; `update` запрещает ему `positions`/`subdivisions`, `addMembers` запрещает поимённых | ✅ |

---

## Out of scope (явно не делаем)

- Клик по людям в `AddToUnitDialog`: там строка работает как чекбокс выбора, а не просмотр.
- Клик по имени руководителя (`holderName`) прямо на схеме, потому что нажатие на блок и так открывает окно с людьми.
- Изменение `/accounts/directory` и публичной карточки в календаре и ленте дней рождения (добавить им должность и подразделение решает владелец, см. ниже).
- Переход на `/profile` при нажатии на себя: своя публичная карточка показывается так же, как чужая.
- Правка карточки из этого окна: правка остаётся в «Пользователях».
- `pages/activity`, video-reports и карта выездов (их ведёт другой исполнитель).

---

## Risks / Unknowns

- **`ru.json`, `ky.json`, `STRUCTURE.md`, `MEMORY.md`, `docs/ROLES.md` меняет и незакоммиченная работа video-reports.** В worktree от `main` эти файлы чистые, но при слиянии второй из двух веток будет конфликт. Митигация: правки только точечные, в разделы `orgUnits` и `accounts.details` локалей и в свой абзац документов. Перед merge в `main` влить свежий `main` в ветку и разрешить конфликт сохранением обеих сторон, затем прогнать `locales.test.ts`.
- **Вложенные диалоги Radix: Escape и клик мимо могут закрыть оба окна.** Митигация: карточка рендерится внутри `DialogContent` окна блока, как `AddToUnitDialog`. Тест проверяет, что после Escape окно блока остаётся.
- **`UNIT_MEMBERS` объявлен по всем блокам и всем сотрудникам.** На PostgreSQL 17 (`docker-compose.yml`) нерекурсивный CTE, на который ссылаются один раз, встраивается в запрос, и условие `a."id" = $1` сужает выборку до одного человека. Сам CTE не меняется, он общий для четырёх запросов. Данных сотни строк.
- **Схема прода опережает main (`subdivisionId NOT NULL`, память `prod-schema-ahead-of-main`).** Миграций в плане нет, но SQL-тест вставляет `Account` без `subdivisionId`. На локальной тестовой базе из main это проходит. Если тестовая база снята с прода, взять тот же способ вставки, что уже работает в `org-units.sql.spec.ts`.
- **Комментарий над `DirectoryEntry` («должность видит только `accounts.view`») устарел после решения 2026-11-11.** В рамках Phase 1 поправить формулировку: в справочнике должности нет, но оргструктура её показывает. Поведение справочника не меняется.

---

## Решения, принятые без владельца

1. Дата рождения в публичной карточке полная, с годом: коллегам её уже показывает лента дней рождения вместе с возрастом. Если владелец захочет без года, это правка в двух местах сразу (справочник и карточка), отдельной задачей.
2. Должность и блоки показываются всем, потому что их уже показывает сама оргструктура.
3. Кабинет и сроки командировки обычному пользователю не показываются. Командировка видна только как место на сегодня.
4. В полной карточке (`accounts.view`) тоже выводятся блоки оргструктуры, иначе администратор видел бы меньше обычного сотрудника.
5. Публичная карточка отдаётся отдельным маршрутом `GET /org/people/:accountId`, а не веткой по правам в `/accounts/:id` (принцип «один маршрут — одна форма»).
6. По уволенному отдаётся 404, а не карточка: в оргструктуре уволенных нет.
7. **Ruling:** у человека ПССИ строка «Блоки оргструктуры» показывает «—», а принадлежность видна строкой «Название ПССИ». Блок «Территориальные подразделения» в `units` искусственно не подмешивается. — Почему: `units` честно отражает `unit_members` (тот же источник, что `/org/candidates` и счётчики блоков); подмешивание территориального блока по `pssiName` стало бы вторым правилом членства, которое разойдётся с остальной оргструктурой. — Цена ошибки: косметическая. Если владелец захочет видеть у ПССИ «Территориальные подразделения», это одна ветка в `personCard`, без смены формы ответа.

---

## Golden Rule compliance

- ✅ Каждая фаза production-ready: Phase 1 закрывает сценарий обычного сотрудника полностью, Phase 2 закрывает сценарий администратора
- ✅ Нет stub/MVP/placeholder паттернов
- ✅ Vertical slices: каждая фаза идёт от SQL/сервиса до UI и тестов
- ✅ Тесты внутри каждой фазы
- ✅ Claude-scale эстимация (1–1,5 часа)
````

---

## Assumption Register

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | Устаревший комментарий «Телефон, Telegram, должность…» над `DirectoryEntry` | `main:backend/src/accounts/accounts.service.ts:57`, `main:frontend/src/entities/account/model/types.ts:10` | ✅ (в двух местах, план называл одно) |
| 2 | `pssiName` в `Account` NOT NULL | `account.entity.ts:32` (`default: DEFAULT_PSSI_NAME`) | ✅ |
| 3 | `fullName`, `position`, `birthDate` nullable | `account.entity.ts` | ✅ |
| 4 | Существующий `person()` в SQL-спеке вставляет без `subdivisionId` и проходит | `org-units.sql.spec.ts:40-55` | ✅ |
| 5 | Ссылки `§87` / `ROLES.md:87` остались после iter1 в Context и Assumptions | чтение плана | ❌ → исправлено |
| 6 | Команда worktree в Ruling (`main`) и в шаге 1 (`origin/main`) расходятся | чтение плана | ❌ → исправлено |

---

## Findings by Dimension

### D1. Domain Model Audit
- Интерфейс `OrgPersonCard` перечислял ключи без типов — «ровно ключи» в тесте без типов не сверить с фронтом. → C1.

### D2. Cross-Component Pipeline
- `OrgPersonDialog` не указывал `open`/`onOpenChange`/`loading` — как связаны `accountId` и окно. → C2.
- Phase 2: «loading и error складываются» неоднозначно — какой `account` уходит, пока один запрос готов, а второй нет. → C3.

### D7. Code Health Impact
- Устаревший комментарий над `DirectoryEntry` — в двух файлах (бэк и фронт) плюс JSDoc диалога. → C4.

### D6. Failure Mode Analysis
- Риск «если тестовая база снята с прода» — условная формулировка без действия. → C5.

### Консистентность
- `§87` осталась в Context и Assumption #1. → C6.
- Ruling worktree: `main` против `origin/main` в шаге 1. → C7.
- «карта выездов» в описании чужой работы — не проверено кодом, заменено нейтральным «видеоотчёты и выезды». → C8.

---

## Hard Rules Violations

Нет.

---

## Critical Findings (все Applied: Yes)

- C1. Типы полей `OrgPersonCard` (бэк `updatedAt: Date`, фронт `string`).
- C2. `OrgPersonDialog`: `open={accountId !== null}`, `onOpenChange`, `loading`, `error`.
- C3. Phase 2: `account` уходит, только когда готовы оба запроса; `loading` — любой идёт; `error` — первая ошибка; `useAccount` с `enabled && id !== null`.
- C4. Комментарий `DirectoryEntry` — оба файла + JSDoc диалога.
- C5. Риск схемы прода переписан конкретно (тот же `person()`).
- C6. `§87` → ссылка на абзац (Context, Assumption #1).
- C7. Ruling worktree ссылается на команду шага 1 (`origin/main`).
- C8. Описание чужой работы без непроверенных деталей.

---

## Unresolved

Нет.

## Verdict Rationale

Фундамент после iter1 цел; найдены неточности стыков (диалог ↔ запросы) и остаточные несогласованности формулировок. Исправлено патчем.

## Next Action

Итерация 3.
