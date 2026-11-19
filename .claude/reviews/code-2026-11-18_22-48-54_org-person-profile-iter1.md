# Code Review — org-person-profile (iteration 1)

**Timestamp:** 2026-11-18 22:48:54
**Verdict:** `APPROVE`
**Iteration:** 1 of max 2
**Files reviewed:** 21 (19 изменённых + 2 новых)
**Lines changed:** +742 / -73 (изменённые) + 90 (новые `org.controller.spec.ts`, `org-person-dialog.tsx`)
**Blocking findings:** 0
**Critical findings:** 0
**Minor findings:** 7
**Hard Rules violations:** 0

Scope: только файлы задачи «профиль человека из оргструктуры» в рабочей копии `feature/video-reports` (там же лежат чужие правки video-reports, их не смотрели). Работа в основной папке без worktree — сознательное решение руководителя, не находка.

---

## Проверки (запущены по просьбе вызывающего)

| Команда | Результат |
|---|---|
| backend `npx tsc --noEmit -p tsconfig.build.json` | 0 ошибок |
| backend `REDIS_URL=redis://127.0.0.1:56379 npx jest src/org src/accounts` | 10 suites, 168 tests passed (вкл. PG-тесты `personCard`) |
| frontend `npx tsc --noEmit -p tsconfig.app.json` | 0 ошибок |
| frontend `npx vitest run src/pages/org src/features/account-details src/entities/org src/entities/account src/shared/i18n` | 13 files, 98 tests passed (вкл. `locales.test.ts`, `no-hardcoded-text.test.ts`) |

`npm run lint` не запускался (не входил в список).

---

## Files Reviewed

| File | Changes | Context checked |
|---|---|---|
| `backend/src/org/org-units.sql.ts` | +28 | `UNIT_MEMBERS`, `PERSON_FIELDS`, `CANDIDATES_SQL`, `SUBDIVISION_PEOPLE_SQL` |
| `backend/src/org/org-units.service.ts` | +72 | `isSeconded`, `todayIsoInAppZone`, `addMembers` |
| `backend/src/org/org.controller.ts` | +18 | все маршруты контроллера |
| `backend/src/org/org.controller.spec.ts` | new, 28 | `PERMISSIONS_KEY`, `IS_PUBLIC_KEY` |
| `backend/src/org/org-units.sql.spec.ts` | +176/-?? | помощник `person()` |
| `backend/src/accounts/accounts.service.ts` | +18 | `directory()`, `findOne`, `getMyProfile`, `findAllWithRoles`, `Account` entity |
| `backend/src/accounts/accounts.controller.ts` | +6 | `GET /accounts`, `/directory`, `/me`, `/:id` |
| `backend/src/accounts/accounts.service.spec.ts` | +31 | — |
| `frontend/src/entities/org/**` | +55 | `orgKeys`, мутации |
| `frontend/src/entities/account/{api,model,index}` | +21 | тип `Account`, `accountKeys` |
| `frontend/src/features/account-details/ui/account-details-dialog.tsx` (+ test) | +87 / +114 | все ветки формы, `useHasPermission` |
| `frontend/src/pages/org/ui/org-person-dialog.tsx` | new, 62 | — |
| `frontend/src/pages/org/ui/org-people-sheet.tsx` (+ test) | +92 / +97 | режимы `target`/`unassigned` |
| `frontend/src/shared/i18n/locales/{ru,ky}.json` | `orgUnits.openProfile`, `accounts.details.orgUnits` | паритет проверен тестом |

---

## Проверка утечек (главный вопрос)

### 1. Что отдаёт `GET /org/people/:accountId` любому авторизованному

SQL (`org-units.sql.ts:119-138`) перечисляет колонки явно; сервис (`org-units.service.ts:177-194`) собирает ответ поле за полем. Наружу уходит ровно:

| Поле карточки | Уже отдаётся всем через | Вывод |
|---|---|---|
| `id`, `fullName`, `hasAvatar`, `updatedAt` | `/accounts/directory`, `/org/units/:id/people` | не новое |
| `username` (только при `showsInstagram`, иначе `null`) | `/accounts/directory` (та же логика) | не новое |
| `pssiName` | оба | не новое |
| `birthDate` (с годом) | `/accounts/directory` | не новое |
| `secondedTo` (только на сегодня, через `isSeconded`), без сроков | `/accounts/directory` (та же логика) | не новое |
| `position` | `/org/units/:id/people`, `/org/subdivisions/:id/people` (`PERSON_FIELDS`) | не новое (решение владельца №2) |
| `units[] {id,name,labelRu,labelKy}` | `/org/units` + состав через `/org/units/:id/people` | не новое |

Не уходят: `phone`, `telegramUsername`, `telegramChatId`, `telegramLinkToken*`, `cabinetId`, `secondedFrom/Until`, `showsInstagram`, `isActive`, `isSubscribed`, `isContractor`, `language`, `createdAt`, `avatar` (bytea). Тест `should_hand_out_exactly_the_public_fields` сравнивает весь список ключей. Уволенные получают 404 — карточка уже справочника (`directory` отдаёт и выключенных).

Маршрут без `@RequirePermission` и без `@Public` (тест метаданных `org.controller.spec.ts`), то есть под глобальным guard сессии.

### 2. `GET /accounts/:id` остался под `accounts.view`

`accounts.controller.ts:143` — `@RequirePermission('accounts.view')` на месте, изменилась только форма ответа (`+hasAvatar`). Маршрут стоит ниже `directory` и `me`.

### 3. Фронт не запрашивает полную карточку без права

`org-person-dialog.tsx:31` — `useAccount(accountId, canView)`, внутри `enabled: enabled && id !== null` (`entities/account/model/queries.ts:23-29`). `useHasPermission` до загрузки сессии отвечает `false`, т.е. ошибка возможна только в сторону «не запросить». Тест `should_open_the_public_card_of_a_colleague_without_accounts_view` проверяет по вызовам `fetch`, что `/accounts/8` не дёргался. Сокрытие в UI здесь не единственная защита — сервер всё равно отвечает 403.

### 4. Фильтрация на сервере

Да: и `showsInstagram`, и командировка решаются в `OrgUnitsService.personCard`, клиент получает уже вычисленные значения.

---

## Findings by Dimension

D1 Correctness, D2 Integration, D3 Performance, D4 Error Handling, D8 Abstraction, D9 Reuse — чисто (по существу; мелочи ниже).

- D3: `UNIT_MEMBERS` — нерекурсивный CTE с одной ссылкой, PG 12+ инлайнит, `a."id" = $1` выводится и на nullable-сторону LEFT JOIN; данных сотни строк. Не находка.

---

## Minor Findings

- **M1 (pre-existing, вне scope — рекомендую отдельную задачу с приоритетом)** `backend/src/accounts/accounts.service.ts:443-446` (`findOneWithAvatarFlag`) и уже существующий `findAllWithRoles` (`:260-279`) отдают сущность `Account` целиком, включая `telegramLinkToken` и `telegramLinkTokenExpiresAt` (`account.entity.ts:79-82`). Этот токен — одноразовый ключ привязки Telegram к карточке (`linkTelegramChatByToken`, `:741-759`): держатель `accounts.view` может взять живой токен коллеги и привязать к его карточке свой Telegram. Уровень доступа новым кодом не меняется (то же уже отдаёт `GET /accounts` всем с `accounts.view`), но теперь фронт ещё и кладёт эту форму в кеш React Query из оргструктуры. Фикс (отдельной задачей): общая проекция полной карточки без `telegramLinkToken*` для `GET /accounts`, `GET /accounts/:id`, `PATCH /accounts/:id`; тест на точный список ключей, как у `personCard`.
- **M2** Документация по плану (шаг 5) не обновлена: в `docs/ROLES.md`, `STRUCTURE.md`, `MEMORY.md` нет ни `GET /org/people/:accountId`, ни его набора полей (grep пустой). `docs/ROLES.md` — источник правды по правам, новый маршрут «без права» должен быть там. Фикс: дописать абзац в раздел «Оргструктура — из блоков-подразделений…».
- **M3** `frontend/src/features/account-details/ui/account-details-dialog.tsx:161-164` — ошибка выводится как `error.message`: при обрыве связи будет английское «Failed to fetch», при 5xx — «Request failed with status 502», и на ky-интерфейсе тоже. В проекте есть `requestFailureText(error, t)` (`shared/api/failure-text.ts`). Соседние окна оргструктуры тоже пишут `error.message`, так что это согласовано с модулем, но новое окно могло бы сразу взять правильный помощник. Фикс: `requestFailureText(error, t)`.
- **M4** `frontend/src/pages/org/ui/org-person-dialog.tsx:40-46` + `org-people-sheet.tsx:373-376` — при закрытии `viewingId` сразу становится `null`, `account` → `null`, и во время анимации закрытия Radix содержимое окна подменяется пустой шапкой «Пользователь». Косметика. Фикс: хранить последний открытый id отдельно от `open` (например, `open` = булев флаг, id не обнулять до следующего открытия).
- **M5** `account-details-dialog.tsx:90-92` — `isOrgPersonCard` различает формы по наличию ключей (`'position' in account && !('phone' in account)`). Если владелец решит добавить должность в `/accounts/directory` (план, Out of scope), календарь и лента дней рождения молча начнут рисовать строки ПССИ/командировки/должности через ветку `orgCard`. Фикс: явный дискриминант (проп `kind` или `orgCard` отдельным пропом) вместо структурной догадки.
- **M6** API-уровень: карточку можно получить по любому id действующего сотрудника перебором, включая людей ЦА «без блока» (их список в UI — только под `accounts.manage`) и карточки с `pssiName` вне справочника. Должность ЦА-людей и так доступна через `/org/subdivisions/<id ЦА>/people`, а должность объявлена несекретной (решение владельца №2), так что это не утечка, но формулировка «ровно то, что уже отдаётся всем» верна с этой оговоркой. Фикс не нужен; при желании — одна строка в `docs/ROLES.md`.
- **M7** Тесты: критерии плана «нечисловой id → 400» и «без сессии → 401» проверены только косвенно (`ParseIntPipe` в коде, метаданные без `@Public`). e2e/HTTP-теста маршрута нет. Фикс (по желанию): тест через `Test.createTestingModule` + supertest, либо явный тест на пайп.

---

## Hard Rules Check

`CLAUDE.md`, `.claude/rules/code-quality.md`, `no-fallbacks.md`, `self-review.md` — нарушений нет. `any`/`@ts-ignore` нет; non-null `id!` в `queryFn` под `enabled` — устоявшийся в проекте паттерн (`mandatory-notice/model/queries.ts:63`). Тихого отката на публичную форму при ошибке полной карточки нет (NO FALLBACKS соблюдён). Имена тестов `should_*`.

---

## Blast Radius Analysis

Новый маршрут только читает. `findOneWithAvatarFlag` используется только контроллером `GET /accounts/:id`; внутренние `findOne` не тронуты. `AccountDetailsDialog` расширен необязательными пропсами — календарь, таблица пользователей и лента дней рождения проходят старыми ветками (их тесты не переписаны и зелёные). Изменения i18n точечные, паритет ru/ky зелёный.

---

## Verdict Rationale

Сервер отдаёт по новому маршруту строго подмножество уже публичных данных, собранное явно и закреплённое тестом на точный список ключей; `GET /accounts/:id` остался под `accounts.view`; фронт не запрашивает полную карточку без права, это проверено тестом. Типы и тесты зелёные. Blocking и Critical нет; M1 — существовавшая раньше дыра, которую стоит закрыть отдельной задачей.

---

## Next Action

**APPROVE** → можно в verify-ui / finalize. M2 (документация) желательно закрыть до коммита; M1 — отдельная задача.
