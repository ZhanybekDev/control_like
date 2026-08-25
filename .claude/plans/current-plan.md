# Plan: Роли и доступы без хардкода + документация проекта

**Goal:** Администратор из веб-интерфейса создаёт роли и раздаёт им права по разделам («смотреть»/«менять»), сервер и UI подчиняются этим данным, а следующий разработчик понимает систему с одного прочтения документации.

**Context:** Сейчас роль — union-тип `'admin' | 'hr' | 'user'` в коде (`users/entities/user.entity.ts:18`), доступ раздан 51 декоратором `@Roles(...)` по 12 контроллерам, а фронт дублирует то же двумя хардкодами (`RequireAdmin`, `ADMIN_ONLY`). Любая правка прав = деплой. Research (`.claude/research/rbac-admin-panel.md`) отверг CASL/Casbin: у нас плоский RBAC, их DSL противоречит требованию «понять с одного прочтения».

**Total estimate:** 6 часов / 1 сессия Claude Code

---

## Phase 1: Движок прав на бэкенде

**Estimate:** 2.5 часа

**Модель данных.** `user.role` остаётся varchar, но становится внешним ключом на `role.code` (`ON UPDATE CASCADE`, `ON DELETE RESTRICT`). Это ключевое решение: таблицу `user` мигрировать не нужно вовсе — значения `admin`/`hr`/`user` уже валидны, как только эти роли засеяны, и все 20+ мест, читающих `user.role`, продолжают работать без правок.

```
role              id, code (uniq), name, isSystem, isSuperuser, isDefault, createdAt, updatedAt
role_permission   id, roleId (FK ON DELETE CASCADE), permission, uniq(roleId, permission)
```

Три флага, каждый решает свою проблему из research'а:
- `isSuperuser` — у роли все права, включая те, что появятся в коде завтра. Без него добавление нового права в каталог молча отрезало бы админа от новой страницы. Только у `admin`.
- `isSystem` — роль нельзя удалить и нельзя сменить `code`. У `admin` и `user`.
- `isDefault` — какую роль получает новый логин. Ровно одна такая роль, сервис это проверяет.

**Каталог прав** (`auth/permissions.ts`) — константа в коде, потому что право без эндпойнта, который его проверяет, — пустая галочка. 8 разделов × 2 операции + 1 особая = 17 прав:

`accounts` (Пользователи), `monitoring` (Мониторинг), `attendance` (Активность и графики смен), `contracts` (Контракты), `cv` (Анкеты), `configuration` (Конфигурация), `fund` (Касса), `roles` (Роли и доступы) — каждый в вариантах `.view` и `.manage`.

**Раздел определяется модулем бэкенда, а не страницей интерфейса.** Это должно попасть в документацию: «Графики смен» — тайл на странице «Конфигурация», но эндпойнты живут в `attendance-admin.controller.ts`, поэтому право на них — `attendance.manage`, а не `configuration.manage`.

**Особые операции.** Двух операций хватает не везде: `POST /contracts/notify` (ручная рассылка о истекающих контрактах) сегодня доступен администратору, но НЕ кадровику, хотя весь остальной контроллер контрактов кадровику открыт. Свести это к `contracts.manage` значило бы подарить кадровику рассылку по сотрудникам. Поэтому раздел может объявлять именованные операции сверх пары view/manage — сейчас такая ровно одна, `contracts.notify`. В матрице они показываются отдельной группой «Особые» с человеческим описанием.

**What changes:**
- `backend/src/auth/permissions.ts` — каталог: коды, русские названия разделов, `PERMISSIONS` как `as const`, тип `Permission`.
- `backend/src/roles/entities/role.entity.ts`, `role-permission.entity.ts` — сущности.
- `backend/src/roles/roles.service.ts` — CRUD ролей, выдача прав, in-memory кэш `code → Set<Permission>` с инвалидацией на любой записи.
- `backend/src/roles/roles.controller.ts` — `GET/POST/PATCH/DELETE /api/roles`, `PUT /api/roles/:id/permissions`, `GET /api/roles/permissions` (каталог для UI).
- `backend/src/roles/dto/*.ts` — create/update/set-permissions.
- `backend/src/roles/roles.module.ts` + регистрация в `app.module.ts`.
- `backend/src/auth/decorators/require-permission.decorator.ts` — `@RequirePermission('accounts.manage')`.
- `backend/src/auth/guards/permissions.guard.ts` — заменяет `RolesGuard`; `isSuperuser` короткозамыкает проверку. **Регистрируется глобально** через `APP_GUARD` в `app.module.ts` сразу за `JwtAuthGuard`. Сейчас `RolesGuard` подключается вручную — `@UseGuards(RolesGuard)` в каждом из 12 контроллеров, — то есть `@Roles` без этой строки молча ничего не защищает, и вся безопасность держится на том, что 12 раз не забыли. Глобальная регистрация делает такую ошибку невозможной; 12 `@UseGuards(RolesGuard)` удаляются.
- `backend/src/auth/strategies/jwt.strategy.ts` — кладёт `permissions: Permission[]` в `request.user` (права по-прежнему НЕ в токене — свежесть на каждый запрос, как уже задумано в `auth.types.ts`).
- `backend/src/auth/auth.types.ts` — `role: string`, `roleName: string`, `permissions: Permission[]`.
- 12 контроллеров — 51 `@Roles(...)` → `@RequirePermission(...)`; чтение → `.view`, запись → `.manage`, `POST /contracts/notify` → `contracts.notify`.
- `backend/src/users/entities/user.entity.ts` — `UserRole` перестаёт быть union'ом.
- `backend/src/users/dto/*.ts`, `accounts/dto/update-account-role.dto.ts` — валидация роли против БД, а не против массива литералов.
- `backend/src/migrations/{ts}-CreateRoles.ts` — таблицы, FK с `user.role`, сид трёх ролей **ровно с текущими правами, без единого лишнего**: `admin` — `isSuperuser`; `hr` — только `contracts.view` + `contracts.manage` (анкеты кандидатов ему сегодня закрыты, рассылка `contracts.notify` — тоже); `user` — пусто, `isDefault`. Миграция обратима: `down` снимает FK и удаляет обе таблицы.
- Удаляются: `auth/guards/roles.guard.ts`, `auth/decorators/roles.decorator.ts`.

**Acceptance criteria:**
- [ ] После миграции права ровно те же, что были на хардкоде: кадровик видит контракты, обычный сотрудник — нет, админ видит всё.
- [ ] Роль с назначенными сотрудниками не удаляется (409 с внятным текстом), системная роль не удаляется, `code` системной не меняется.
- [ ] Нельзя снять права/удалить последнего администратора и нельзя менять роль самому себе.
- [ ] `.manage` без `.view` **отклоняется** явной ошибкой — сервер никогда не дописывает `.view` сам; автопростановка галочки существует только в форме браузера, чтобы человек до этой ошибки не доходил.
- [ ] Права кадровика после миграции совпадают с сегодняшними один в один: контракты — да, рассылка `POST /contracts/notify` — нет, анкеты — нет.
- [ ] Тест сверяет каталог с кодом в обе стороны: каждое право из каталога стоит хотя бы на одном маршруте, каждый `@RequirePermission` ссылается на существующее право, и ни один маршрут, закрытый до миграции, не остался без декоратора.
- [ ] `npm run lint`, `npm run build`, `npm run test` зелёные.

**Implementation outline:**
1. Каталог прав + сущности + миграция с сидом.
2. `RolesService` с кэшем, инварианты (последний админ, системные роли, default-роль, manage⇒view).
3. `PermissionsGuard` + декоратор, замена 46 сайтов, снос старого guard'а.
4. `JwtStrategy` и `auth.types` отдают права; `PermissionsGuard` — в `APP_GUARD`, старые `@UseGuards(RolesGuard)` вычищены.
5. Контроллер ролей + DTO.
6. Тесты, self-review, гейты.

**Test strategy:**
- Unit (Jest): `RolesService` — CRUD, все инварианты, инвалидация кэша; `PermissionsGuard` — есть право / нет права / superuser / роут без декоратора.
- Integration: тест-сверка каталога и декораторов по AST/грепу исходников.
- Manual: `curl` на `/api/accounts` под ролью без `accounts.view` → 403.

---

## Phase 2: Страница «Роли и доступы» и фронт на правах

**Estimate:** 2 часа

**What changes:**
- `frontend/src/entities/role/` — типы, `roles-api.ts`, queries/mutations (по образцу `entities/config-option`).
- `frontend/src/entities/session/model/types.ts` — `permissions: Permission[]`, `roleName`.
- `frontend/src/entities/role/model/mutations.ts` — после изменения прав роли и после смены роли сотрудника инвалидируется и список ролей, и `useCurrentUser`: права сервер читает на каждый запрос, но сессия на фронте лежит в кэше TanStack Query, и без инвалидации сайдбар с гейтами останутся прежними до перезагрузки страницы.
- `frontend/src/shared/lib/permissions.ts` — `useHasPermission(code)`.
- `frontend/src/pages/roles/` — страница: список ролей (название, код, число сотрудников, бейдж «системная»), создание/переименование/удаление, матрица прав (строки — разделы, колонки «Просмотр»/«Изменение»).
- `frontend/src/features/manage-roles/` — редактор матрицы: колонки «Просмотр» / «Изменение» плюс группа «Особые» для именованных операций вроде `contracts.notify`. Включение «Изменение» ставит и «Просмотр» — сервер такой набор отверг бы, и доводить до ошибки незачем. У superuser-роли чекбоксы задизейблены с пояснением «полный доступ, включая права, которые появятся позже».
- `frontend/src/app/providers/router-provider.tsx` — `RequirePermission` вместо `RequireAdmin` и `RequireContractsAccess`; оба удаляются.
- `frontend/src/widgets/app-sidebar/ui/sidebar-content.tsx` — у пункта `permission?: Permission` вместо `roles`; `ADMIN_ONLY`/`CONTRACTS_ROLES` удаляются; новый пункт «Роли и доступы».
- `frontend/src/features/manage-users/ui/account-role-select.tsx` — список ролей из API вместо трёх литералов.
- `frontend/src/entities/account/model/types.ts`, `entities/user/model/types.ts` — `AccountRole` перестаёт быть union'ом.

**Acceptance criteria:**
- [ ] Админ создаёт роль «Бухгалтер», ставит `fund.view` + `fund.manage`, назначает сотруднику — тот видит «Кассу» в меню и открывает её; сняли право — пункт исчезает после обновления сессии.
- [ ] Сотрудник без права, зашедший на `/roles` по прямой ссылке, отправляется на главную; сервер отвечает 403 независимо от UI.
- [ ] Системная роль администратора не удаляется и не обесправливается из интерфейса.
- [ ] Состояния loading / error / empty у страницы обработаны.
- [ ] `npm run lint`, `npm run build`, `npm run test` зелёные.

**Test strategy:**
- Unit (Vitest + RTL): матрица — рендер, `manage` включает `view`, disabled у superuser; `useHasPermission`; фильтрация пунктов сайдбара; редирект `RequirePermission`.
- Manual: браузер на http://localhost:5175 — сценарий из первого критерия.

---

## Phase 3: Документация проекта для передачи

**Estimate:** 1.5 часа

Независимый slice: полезен сам по себе, даже если бы Phase 1-2 не было.

**What changes:**
- `docs/ROLES.md` — спека: чем роль отличается от должности (частая путаница, `account.position` — это кадровый атрибут и на доступ не влияет), модель данных, каталог прав таблицей, три флага роли и зачем каждый, как добавить новое право (пошагово: каталог → декоратор → сайдбар → сид), что делать при self-lockout.
- `docs/ARCHITECTURE.md` — карта 19 доменных модулей бэкенда и 19 контроллеров, схема данных, FSD-слои фронта, поток аутентификации (ПИН/телефон → JWT в httpOnly-куке → перечитывание пользователя из БД на каждый запрос), и раздел **«Известные несоответствия»**, найденные ревью плана в коде: `SettingsModule` существует, но не импортирован в `app.module.ts` (мёртвый код); комментарий `contracts.controller.ts:31` ссылается на `MyContractController`, которого в проекте нет, — то есть сотрудник свой контракт увидеть не может, вопреки написанному; `GET /api/whatsapp/status` открыт любому авторизованному.
- `docs/ONBOARDING.md` — точка входа для нового разработчика: запуск за 10 минут, грабли (конфликт Telegram-токена с продом, кириллица в пути ломает `pkill`, `strictPort`), переменные окружения по назначению, ветки и MR, где что искать.
- `docs/GITHUB-ACCESS.md` — как выдаётся доступ к репозиторию, роли участников, что делать первым делом после инвайта.
- `STRUCTURE.md`, `MEMORY.md` — новый модуль ролей, ссылки на новые доки.

**Acceptance criteria:**
- [ ] `docs/ONBOARDING.md` доводит человека от чистой машины до работающего приложения без внешних вопросов.
- [ ] `docs/ROLES.md` отвечает на «как добавить новое право» пошагово и на «чем роль отличается от должности».
- [ ] Каждая ссылка на файл в доках указывает на реально существующий путь.
- [ ] Ни одного «TODO» и ни одного плейсхолдера.
- [ ] Раздел «Известные несоответствия» перечисляет расхождения кода и комментариев, а не замалчивает их.

**Test strategy:**
- Проверка ссылок скриптом (`grep` путей из доков + `test -e`).
- Прочитать доки целиком глазами как человек, который проект видит впервые.

---

## Вне фаз: доступ к репозиторию

`gh` авторизован как `ZhanybekDev`, репозиторий `ZhanybekDev/control_like` приватный, коллаборатор один. Инвайт по email через API невозможен — нужен GitHub-логин; поиск по `tatytygulovbatyrbek19@gmail.com` даёт 0 (почта скрыта). Единственный похожий аккаунт — `tatygulovbatyrbek19-ship-it`, но написание расходится с присланным адресом и профиль пуст. **Приглашение не отправляется до подтверждения логина** — ошибка означала бы выдачу приватной кодовой базы постороннему. Команда готова и записана в `docs/GITHUB-ACCESS.md`.

---

## Assumptions (проверено)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | Роль хранится строкой в `user.role`, ролей три | `Read users/entities/user.entity.ts:18` | ✅ |
| 2 | `@Roles` — 46 сайтов в 11 контроллерах | `grep -rn "@Roles(" backend/src` | ✅ |
| 3 | Роль перечитывается из БД на каждый запрос, в JWT её нет | `Read auth/strategies/jwt.strategy.ts:36-46` | ✅ |
| 4 | Фронт хардкодит доступ в двух местах | `router-provider.tsx:57-79`, `sidebar-content.tsx:28-29` | ✅ |
| 5 | Миграции ручные, `synchronize: false` | `Read config/typeorm.config.ts` | ✅ |
| 6 | Есть образец CRUD-модуля с тестами | `Read config-options/*` | ✅ |
| 7 | CASL/Casbin избыточны для плоского RBAC | `.claude/research/rbac-admin-panel.md` | ✅ |

---

## Out of scope (явно не делаем)

- ABAC / права на уровне записей («редактирует только свой отдел») — модель плоская.
- Несколько ролей на сотрудника — выбрана одна роль (комбинация делается созданием роли).
- Аудит-лог изменений прав.
- Redis-кэш — данных на десятки строк, хватает памяти процесса.
- Права на разделы, открытые всем авторизованным (Задания, Календарь, Главная) — они и остаются общими.

---

## Risks / Unknowns

- **Забытый `@RequirePermission` при замене 46 сайтов** → эндпойнт открыт всем авторизованным. Митигация: тест-сверка каталога с исходниками падает, если какой-то бывший `@Roles`-роут остался без декоратора.
- **Self-lockout администратора.** Митигация: `isSuperuser` + запрет трогать последнего админа + запрет менять роль себе.
- **Синхронизация ролей local→prod.** Роли — данные, как и config options (это уже известные грабли проекта). Митигация: роли и их права засеяны миграцией, а не руками, — приезжают вместе с деплоем.

---

## Golden Rule compliance

- ✅ Каждая фаза production-ready и выкатывается отдельно
- ✅ Нет stub / MVP / placeholder
- ✅ Vertical slices: движок целиком, интерфейс целиком, документация целиком
- ✅ Тесты внутри каждой фазы
- ✅ Claude-scale эстимация (часы)
