# Plan Review — org-person-profile (iter 1)

**Timestamp:** 2026-11-18 22:30:46
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** MEDIUM
**Plan source:** /Users/mak/Desktop/ССИ/control_like/.claude/plans/org-person-profile.md
**Files touched (по плану):** ~20
**Probed assumptions:** 24
**Failed assumptions:** 1 (образец теста метаданных отсутствует в `main`) — исправлено
**Applied fixes:** 11

---

## Original Plan (snapshot)

````
# Plan: Профиль человека из окна блока оргструктуры

**Goal:** нажали на человека в окне блока или ПССИ на странице «Оргструктура», и открылась его карточка. Сотрудник без `accounts.view` получает только публичный набор полей, и отрезает его сервер. С `accounts.view` открывается полная карточка, с `accounts.manage` служебная часть показывается так же, как сейчас.

**Context:** сейчас строка человека в `OrgPeopleSheet` (`frontend/src/pages/org/ui/org-people-sheet.tsx`) ничего не делает при нажатии. Для просмотра коллеги в проекте уже есть `AccountDetailsDialog` (`features/account-details`) с двумя формами: публичной (`DirectoryEntry`, её открывают календарь и лента дней рождения) и полной (`Account`, её открывает таблица пользователей). Нужен ещё один источник публичной формы: в нём должность, подразделение и блоки, потому что оргструктура с 2026-11-11 и так открывает их всем (docs/ROLES.md §87). Принцип «один маршрут — одна форма ответа» уже принят в проекте (комментарий над `GET /accounts/directory`), поэтому публичная карточка получает отдельный маршрут и не меняет форму ответа в зависимости от прав.

**Research:** skipped. Задача расширяет существующий код (маршрут в `OrgController`, готовый `AccountDetailsDialog`, `AccountAvatar`, `useNameLabels`, `localizedName`). Новых библиотек и паттернов нет. Вложенные диалоги Radix уже работают на этой же странице: `AddToUnitDialog` открывается внутри `OrgPeopleSheet`.

**Total estimate:** 1–1,5 часа, одна сессия Claude Code.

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
- `backend/src/org/org-units.sql.ts`: новый `PERSON_CARD_SQL`. Использует тот же CTE `UNIT_MEMBERS`, явно перечисляет колонки (`id`, `fullName`, `position`, `pssiName`, `username`, `showsInstagram`, `birthDate`, `secondedTo`, `secondedFrom`, `secondedUntil`, `hasAvatar` = `"avatarMime" IS NOT NULL`, `updatedAt`), агрегирует блоки в `json_agg(json_build_object('id','name','labelRu','labelKy') ORDER BY u."sortOrder", u."id") FILTER (WHERE u."id" IS NOT NULL)` с `COALESCE(..., '[]')`. Условие `WHERE a."id" = $1 AND a."isActive"`, `GROUP BY a."id"`.
- `backend/src/org/org-units.service.ts`: интерфейс `OrgPersonCard` { `id`, `fullName`, `position`, `pssiName`, `username: string | null`, `birthDate`, `secondedTo: string | null`, `hasAvatar`, `updatedAt`, `units: { id; name; labelRu; labelKy }[]` } и метод `personCard(accountId)`. Он явно собирает объект: `username` = `showsInstagram ? username : null`, `secondedTo` = `isSeconded(row, todayIsoInAppZone()) ? secondedTo : null`. `showsInstagram`, `secondedFrom` и `secondedUntil` наружу не уходят. Если строки нет (нет такой карточки или человек уволен), бросает `NotFoundException('Сотрудник не найден или уволен')`. Это тот же текст, что в `addMembers`.
- `backend/src/org/org.controller.ts`: `@Get('people/:accountId')` без `@RequirePermission`, потому что чтение оргструктуры открыто всем авторизованным. Дописать JSDoc контроллера: что отдаётся и почему без права.
- `backend/src/org/org-units.sql.spec.ts` (реальный PostgreSQL): кейсы для `personCard`.
- `backend/src/org/org.controller.spec.ts` (новый, по образцу `video-reports-admin.controller.spec.ts`): у `personCard` нет `PERMISSIONS_KEY` и нет `IS_PUBLIC_KEY`. Маршрут доступен авторизованному, но не публичен.
- `frontend/src/entities/org/model/types.ts`, `api/org-api.ts`, `model/queries.ts`, `index.ts`: тип `OrgPersonCard`, `orgApi.person(id, signal)` → `/org/people/${id}`, ключ `orgKeys.person(id)`, хук `useOrgPersonCard(accountId: number | null)` с `enabled: accountId !== null`.
- `frontend/src/features/account-details/ui/account-details-dialog.tsx`:
  - `account: Account | DirectoryEntry | OrgPersonCard | null`;
  - новые необязательные пропсы: `orgUnits?: readonly string[]` (уже локализованные названия блоков), `loading?: boolean`, `error?: Error | null`. Когда `account === null`, показывается спиннер `Loader2` или `role="alert"` с `error.message`;
  - в публичной ветке для формы `OrgPersonCard` (`'position' in account && !('phone' in account)`) добавляются строки «Должность» (`names.position`), «Название ПССИ» (`names.subdivision`), «Откомандирован в» (`secondment.secondedTo`, только место, через `names.subdivision`, и только если `secondedTo !== null`). Для `DirectoryEntry` (календарь, дни рождения) вывод не меняется;
  - строка «Блоки оргструктуры» выводится в обеих ветках, когда передан `orgUnits`. Пустой список показывается как «—», как в соседних строках;
  - обновить JSDoc компонента: третья форма и откуда она приходит.
- `frontend/src/pages/org/ui/org-person-dialog.tsx` (новый, на уровне страницы): `OrgPersonDialog({ accountId, onClose })`. Тянет `useOrgPersonCard(accountId)`, локализует `units` через `localizedName(unit.name, unit, names.language)` и рендерит `AccountDetailsDialog` с `account = card`, `orgUnits`, `loading`, `error`.
- `frontend/src/pages/org/ui/org-people-sheet.tsx`: состояние `viewingId: number | null`. Аватар, имя и подпись строки оборачиваются в `<button type="button">` с `aria-label={t('orgUnits.openProfile', { name })}`, текст выровнен по левому краю, фокус видимый. Кнопка «убрать» (X) остаётся рядом и не вкладывается в эту кнопку. `<OrgPersonDialog>` рендерится внутри `DialogContent`, рядом с `AddToUnitDialog`. При закрытии окна блока `viewingId` сбрасывается. Работает в обоих режимах (`target` и `unassigned`).
- `frontend/src/shared/i18n/locales/ru.json`, `ky.json`: `orgUnits.openProfile` («Открыть профиль: {{name}}» / «Профилин ачуу: {{name}}») и `accounts.details.orgUnits` («Блоки оргструктуры» / «Оргструктуранын блоктору»). Перед записью ky-текста свериться с терминами, которые уже есть в `ky.json` в разделе `orgUnits`. Правки точечные: в файлах уже лежат незакоммиченные изменения video-reports.
- Тесты: `frontend/src/pages/org/ui/org-people-sheet.test.tsx`, `features/account-details/ui/account-details-dialog.test.tsx`.

**Acceptance criteria:**
- [ ] `GET /org/people/:id` отдаёт ровно ключи `OrgPersonCard`. В тесте сравнивается весь список ключей, а не «нет ли телефона». Скрытый Instagram приходит как `null`, а не пустой строкой.
- [ ] Командировка: действующая отдаёт место, будущая или истёкшая отдаёт `null`, сроки не приходят никогда.
- [ ] `units` перечисляет блоки по должности, по подразделению и поимённо, без дублей. Если блоков нет, приходит `[]`.
- [ ] Уволенный или несуществующий id отдаёт 404 с текстом «Сотрудник не найден или уволен».
- [ ] На маршруте нет `@RequirePermission` и `@Public` (проверено тестом метаданных). Без сессии запрос получает 401 от глобального guard.
- [ ] Нажатие на человека в окне блока (и в окне ПССИ) открывает карточку поверх окна блока. Escape закрывает только карточку, окно блока остаётся.
- [ ] Должность, подразделение, командировка и блоки показаны на языке сайта: ru и ky через `useNameLabels` и `localizedName`.
- [ ] Календарь и лента дней рождения выглядят как раньше: существующие тесты `AccountDetailsDialog` на форме `DirectoryEntry` зелёные и не переписаны.
- [ ] `locales.test.ts` (паритет ru/ky) и `no-hardcoded-text.test.ts` зелёные.
- [ ] `backend`: `npm run lint`, `npm run build`, `npm run test`; `frontend`: `npm run lint`, `npm run build`, `npm run test`. Все зелёные, код выхода проверяется без `| tail`.

**Implementation outline:**
1. SQL и сервис `personCard` с явной сборкой ответа, затем маршрут в контроллере.
2. Тесты на реальном PG в `org-units.sql.spec.ts`: человек с должностью из блока A, подразделением блока B и поимённо в блоке C, каждый блок по одному разу. Скрытый Instagram, командировка трёх видов, уволенный, несуществующий id, полный список ключей.
3. Тест метаданных маршрута в `org.controller.spec.ts`.
4. Фронт: тип, API, хук. Затем расширение `AccountDetailsDialog`, `OrgPersonDialog`, кнопка в строке листа, ключи i18n.
5. Тесты фронта, после них self-review всего diff и обновление `docs/ROLES.md` §87 (`GET /org/people/:accountId` и его набор полей), `STRUCTURE.md`, `MEMORY.md`.

**Test strategy:**
- Unit/Integration backend (Jest + `control_like_test`): кейсы `personCard`, перечисленные выше. Тест метаданных маршрута.
- Unit frontend (Vitest + RTL): в `org-people-sheet.test.tsx` нажатие на «Открыть профиль: Кубатбеков Мелисбек» открывает `dialog` с должностью, подразделением и строкой «Блоки оргструктуры». При сессии без прав ни одного запроса к `/accounts/8` нет. Escape закрывает только карточку. Мок `fetch` должен различать `/org/people/8` и `/org/units/19/people`: нынешний `path.includes('/people')` поймал бы оба. В `account-details-dialog.test.tsx` форма `OrgPersonCard` без прав показывает должность, ПССИ, блоки и «Сотрудник скрыл свой логин», а телефона, Telegram и «Пароль для входа» нет. Отдельно проверяются `loading` и `error`.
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
| 2 | Маршрут без `@RequirePermission` открыт любому авторизованному | CLAUDE.md, flow 2; паттерн теста в `video-reports-admin.controller.spec.ts` | ✅ |
| 3 | `AccountDetailsDialog` уже разделяет публичную и полную формы (`'phone' in account`) и служебную часть по `accounts.manage` | `features/account-details/ui/account-details-dialog.tsx` | ✅ |
| 4 | Instagram коллег отдаётся только при `showsInstagram`, иначе `null` | `AccountsService.directory()`, `accounts.service.spec.ts:176` | ✅ |
| 5 | Дата рождения с годом и возраст уже видны всем | `DirectoryEntry.birthDate`, `birthday-card.tsx:98` (`turningAge`) | ✅ |
| 6 | `accounts.manage` всегда идёт вместе с `accounts.view` | `findManageWithoutView` в `auth/permissions.ts` | ✅ |
| 7 | `GET /accounts/:id` (`accounts.view`) не отдаёт `hasAvatar`, а фронт его не вызывает | `accounts.service.ts:428`, grep по `frontend/src` | ✅ |
| 8 | `/org/people/:id` ещё не занят | `org.controller.ts` | ✅ |
| 9 | Названия блоков локализуются через `labelRu`/`labelKy` и `localizedName` | `org-unit.entity.ts`, `entities/config-option/index.ts:19`, `unit-chart.tsx` | ✅ |
| 10 | Вложенный диалог внутри `OrgPeopleSheet` уже используется | `AddToUnitDialog` внутри `DialogContent` | ✅ |
| 11 | Паритет ru/ky и отсутствие литералов проверяются тестами | `shared/i18n/locales.test.ts`, `no-hardcoded-text.test.ts` | ✅ |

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

- **`ru.json`/`ky.json` уже изменены незакоммиченной работой video-reports.** Митигация: правки только точечные через Edit, в разделы `orgUnits` и `accounts.details`, без переформатирования файла. Перед коммитом проверить `git diff` локалей.
- **Вложенные диалоги Radix: Escape и клик мимо могут закрыть оба окна.** Митигация: карточка рендерится внутри `DialogContent` окна блока, как `AddToUnitDialog`. Тест проверяет, что после Escape окно блока остаётся.
- **`UNIT_MEMBERS` считается по всем блокам и всем сотрудникам ради одного человека.** Это тот же CTE, что у `/org/candidates`, а данных сотни строк. Если `EXPLAIN` на прод-дампе (`local-stand-and-prod-db-sync`) покажет заметное время, сузить выборку внутри CTE до `a."id" = $1`. Это решение внутри фазы, отдельной задачи не нужно.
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
| 1 | `/org/*` чтение без права, `PERSON_FIELDS` с должностью | `org.controller.ts`, `org-units.sql.ts` | ✅ |
| 2 | `UNIT_MEMBERS` CTE существует, одна строка на пару | `org-units.sql.ts`, PK `org_unit_member(unitId, accountId)` | ✅ |
| 3 | `isSeconded`, `todayIsoInAppZone` есть на бэке | `accounts/lib/secondment.ts:32`, `common/time.constants.ts:119` | ✅ |
| 4 | Даты — varchar (сырой SQL вернёт строки) | `account.entity.ts` | ✅ |
| 5 | `DirectoryEntry` отдаёт Instagram по `showsInstagram`, командировку на сегодня | `accounts.service.ts:220-255` | ✅ |
| 6 | Принцип «один маршрут — одна форма» | комментарий над `@Get('directory')` | ✅ |
| 7 | `GET /accounts/:id` без `hasAvatar`, фронт его не вызывает | `accounts.service.ts:428`, grep `accounts/${` во фронте | ✅ |
| 8 | `GET /accounts/:id/avatar` без права | `accounts.controller.ts:171` | ✅ |
| 9 | `AccountDetailsDialog` различает формы по `'phone' in account`, служебное по `accounts.manage` | `account-details-dialog.tsx` | ✅ |
| 10 | `AccountAvatar` принимает `username: null` | `account-avatar.tsx:56` | ✅ |
| 11 | `useNameLabels`/`localizedName` экспортируются | `entities/config-option/index.ts` | ✅ |
| 12 | `AddToUnitDialog` вложен в `DialogContent` листа | `org-people-sheet.tsx:348` | ✅ |
| 13 | `orgKeys` под `['org']`, мутации членства инвалидируют `orgKeys.all` | `entities/org/model/{queries,mutations}.ts` | ✅ |
| 14 | `findManageWithoutView` | `auth/permissions.ts:199` | ✅ |
| 15 | `turningAge` в ленте ДР | `entities/account` | ✅ |
| 16 | i18n ключи `instagramHidden`, `passwordLabel`, `secondment.secondedTo`, `fields.pssiName/position` | `ru.json` | ✅ |
| 17 | `sessionFixture` в `test-utils` на `main` | `git show main:…/test-utils.tsx` | ✅ |
| 18 | `video-reports-admin.controller.spec.ts` как образец | на `main` нет, лежит в незакоммиченной чужой работе | ❌ → заменён |
| 19 | Мок `fetch` в `org-people-sheet.test.tsx` выдержит появление `useHasPermission` | мок отдаёт `[unit]` на `/auth/me` → `user.permissions` undefined → TypeError | ❌ (missing step) → добавлено |
| 20 | Территориальный блок даёт `units` людям ПССИ | нет: без `positions`/`subdivisions`, поимённо запрещено | ⚠️ → Ruling |
| 21 | PG версия (встраивание CTE) | `docker-compose.yml`: postgres:17 | ✅ |
| 22 | Файлы задачи совпадают в `main` и рабочей копии | `git diff --stat main -- …` пусто | ✅ |
| 23 | Ветка задачи | рабочая копия на `feature/video-reports`, грязная чужой работой | ❌ (Hard Rule) → Ruling worktree |
| 24 | `GET /cabinets` без права (диалог зовёт `useCabinets` всегда) | `cabinets.controller.ts:32` | ✅ |

---

## Findings by Dimension

### D1. Domain Model Audit
- `json_build_object('id','name','labelRu','labelKy')` в плане семантически неверен (аргументы парами ключ-значение — получилось бы `{"id":"name","labelRu":"labelKy"}`). → C2.

### D2. Cross-Component Pipeline
- Территориальный блок не входит в `unit_members`: у человека ПССИ, открытого из окна ПССИ, `units = []`. План этого не оговаривал. → C8 (Ruling).

### D6. Failure Mode Analysis
- Ветка `account === null` в `AccountDetailsDialog` по формулировке плана меняла поведение для всех существующих вызовов (календарь, таблица, лента ДР показывали бы спиннер на анимации закрытия). → C4.
- Состояния loading/error без `DialogTitle` — предупреждение Radix о доступности. → C4.

### D7. Code Health Impact
- `docs/ROLES.md §87` — ссылка на номер строки в файле, который параллельно меняется. → C6.

### D9. Existing Implementation
- Phase 2 могла бы взять `Account` из `useAccounts()` (список уже с `hasAvatar`) без изменения бэка. План выбрал точечный `GET /accounts/:id` — оба варианта рабочие, точечный дешевле по трафику. Не применено (альтернатива, не дефект).

### D11. Output Verification
- Мок `fetch` в `org-people-sheet.test.tsx`: `/auth/me` получает `[unit]`, и `useHasPermission` уронит все три существующих теста. → C3.
- Помощник `person()` в `org-units.sql.spec.ts` не принимает нужные поля. → C7.
- Даты командировки в тесте литералами протухнут. → C7.
- Образец теста метаданных `video-reports-admin.controller.spec.ts` в `main` отсутствует. → C1.

### D3. Cost
- Условное «если EXPLAIN покажет — сузить» — размытая формулировка. На PG17 CTE встраивается. → C9.

---

## Hard Rules Violations

### H1. Нет ветки / рабочего места
- **Rule:** `.claude/rules/git-branch.md` — feature-ветка от свежего `main`, один PR = одна тема; не переключать ветки с грязным деревом.
- **Where in plan:** отсутствовало.
- **Fix applied:** раздел «Рабочее место» с Ruling: worktree `../control_like-wt/org-person-profile`, ветка `feature/org-person-profile` от `origin/main`, копирование `.env`, `npm ci`.

---

## Critical Findings

### C1. Образец теста метаданных отсутствует в `main` — Applied: Yes (`instagram-graph.controller.spec.ts`, `subdivision-regions.controller.spec.ts`), Assumption #2 поправлен.
### C2. `json_build_object` — Applied: Yes, полный SQL агрегата и join'ов.
### C3. Мок `/auth/me` и `/cabinets` в тесте листа — Applied: Yes (Test strategy).
### C4. `account === null` без loading/error — прежнее поведение; `DialogTitle` в состояниях — Applied: Yes.
### C5. Риск локалей переписан под worktree + STRUCTURE/MEMORY/ROLES тоже конфликтуют — Applied: Yes.
### C6. `§87` → ссылка на абзац — Applied: Yes.
### C7. Расширение `person()`, даты от `todayIsoInAppZone()` — Applied: Yes.
### C8. `units` у ПССИ = `[]` — Applied: Yes (Ruling 7 + acceptance + тест).
### C9. Условие про EXPLAIN → конкретика PG17 — Applied: Yes.
### C10. Имя метода контроллера и `ParseIntPipe`, 400 на нечисловой id — Applied: Yes.
### C11. ky-термин «Структуранын блоктору» по образцу `orgUnits.editTitle` — Applied: Yes.

---

## Missing Steps (applied)

- M1. Создание worktree, `.env`, `npm ci` — раздел «Рабочее место».
- M2. Маршрутизация `/auth/me` и `/cabinets` в моке листа — Test strategy Phase 1.
- M3. Кейс «человек ПССИ без блоков» и «нечисловой id» — Acceptance + Outline.
- M4. Assumptions 12–14.

---

## Unresolved

Нет. Владельческие вопросы закрыты Ruling (worktree, блоки ПССИ).

---

## Verdict Rationale

Модель данных и права в плане верны и подтверждены кодом; галлюцинаций сущностей нет, кроме образца теста из чужой незакоммиченной работы. Нарушен git-branch (нет рабочего места при грязной чужой копии), один SQL-фрагмент неверен, существующие тесты листа упали бы. Всё исправимо патчем.

## Next Action

Итерация 2: перечитать план целиком после правок.
