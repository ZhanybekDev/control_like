# Code Review — mailing-subscriptions (iteration 1)

**Timestamp:** 2026-08-27 20:45:00
**Verdict:** `NEEDS_FIX`
**Iteration:** 1 of max 2
**Files reviewed:** 37 (`git diff main...HEAD`, коммиты 128bec2 + 470bdad)
**Lines changed:** +1361 / -135
**Blocking findings:** 0
**Critical findings:** 2
**Minor findings:** 5
**Hard Rules violations:** 3

---

## Scope

Ветка `feature/mailing-subscriptions`. Рабочее дерево чистое, ревью по `main...HEAD`.

Суть изменений: восемь кодов `mail.*` в каталоге `backend/src/auth/permissions.ts`, общая служба получателей `backend/src/mailings/mailing-recipients.service.ts`, миграция `SeedMailingSubscriptions1786100000000`, блок «Рассылки» в матрице ролей, восемь рассылок (контракты, дни рождения, фонд, приход, завершение дня, КПД, лайки, комментарии) переведены на общую службу.

---

## Files Reviewed

| File | Changes | Читал целиком / импортёров |
|---|---|---|
| `backend/src/auth/permissions.ts` | +98 | ✅ + `roles.service.ts`, `permissions.guard.ts` |
| `backend/src/mailings/mailing-recipients.service.ts` | +129 | ✅ + все 5 потребителей |
| `backend/src/mailings/mailings.module.ts` | +18 | ✅ + 5 модулей-импортёров + `app.module.ts` |
| `backend/src/migrations/1786100000000-SeedMailingSubscriptions.ts` | +62 | ✅ + `role-permission.entity.ts` (UQ есть, `ON CONFLICT` валиден) |
| `backend/src/roles/roles.service.ts` | +35/-12 | ✅ + `accessFor` → `auth.service.ts` → сессия фронта |
| `backend/src/roles/roles.controller.ts` | +16/-5 | ✅ + `roles-api.ts` (форма ответа изменена согласованно) |
| `backend/src/contracts/contract-notifications.service.ts` | +18/-46 | ✅ |
| `backend/src/{birthdays,fund,attendance,monitoring}/*.service.ts` | +114/-22 | ✅ |
| `frontend/src/features/manage-roles/ui/permission-matrix.tsx` | +37/-1 | ✅ |
| `frontend/src/shared/model/permissions.ts` | +25 | ✅ + grep потребителей |
| `frontend/src/entities/monitoring/lib/format.ts` + `model/types.ts` | +5/-2 | ✅ |
| `docs/ROLES.md` | +46/-9 | ✅ |

---

## Findings by Dimension

### D1. Correctness
Чисто. Проверено: `findManageWithoutView` идёт по `PERMISSION_SECTIONS` и коды `mail.*` не разбирает; `subscribedIds([])` не превращается во «всех»; `unreachable` в мониторинге считается от подписанной аудитории, а не от всех не прокомментировавших.

### D2. Integration
**C2** — см. ниже. Форма ответа `GET /roles/permissions` изменена (массив → объект) и согласована с `roles-api.ts` и матрицей; других потребителей нет (grep).

### D3. Performance
Чисто. По одному дополнительному запросу на рассылку, все с `= ANY($2::int[])` по первичному ключу.

### D5. Dead Code / Bloat
**H1**, **H2**, **H3** — см. ниже.

### D6. Failure Mode / Blast Radius
**C1** — см. ниже.

### D10. Security
Чисто. Параметризованный SQL, `mail.*` не проверяется ни одним `@RequirePermission` (страж в `permissions.spec.ts`), отключённые логины и неактивные аккаунты исключены в общем запросе.

### D11. Test Coverage
Каждая из восьми рассылок закрыта тестом «подписанная роль получает, отписанная нет». Пробел: интерфейс не покрыт тестом на роль с полным доступом (см. C2).

---

## Critical Findings

### C1. Новая роль не получает ни одной подписки — и узнать об этом неоткуда

- **Dimension:** 6 (Failure Mode / Blast Radius)
- **Severity:** Critical
- **Where:** `backend/src/roles/roles.service.ts:114-140`, `backend/src/migrations/1786100000000-SeedMailingSubscriptions.ts:33-56`
- **Problem:** Миграция раздаёт подписки существующим ролям, а `create()` сохраняет роль вовсе без строк в `role_permission`. Роль, созданная завтра, не получит ни напоминания отметиться, ни вопроса про КПД, ни сбора на подарок — молча. Диалог создания роли говорит про права («Права выдаются галочками после создания», `create-role-dialog.tsx:94`) и про рассылки не говорит ничего.
- **Evidence:**
  ```ts
  const saved = await this.roles.save(
    this.roles.create({ code, name, isSystem: false, isSuperuser: false, isDefault: false }),
  );
  this.invalidate();
  return this.toView({ ...saved, permissions: [] }, 0);
  ```
- **Why it matters:** Это ровно тот отказ, который комментарий самой миграции называет главным риском задачи: «письма тихо перестанут приходить, и никто не свяжет это с выкаткой». Миграция закрывает его для сегодняшних ролей и оставляет открытым для завтрашних.
- **Suggested fix:** При создании роли выдавать подписки с `audience: 'employee'` (это и есть смысл поля, см. H1) — новая роль ведёт себя как все, лишнее администратор снимает. Тест: «созданная роль подписана на рассылки для сотрудников». Альтернатива — сказать об этом в диалоге создания, но молчание недопустимо в любом случае.

### C2. Подписки роли с полным доступом недоступны в интерфейсе

- **Dimension:** 2 (Integration)
- **Severity:** Critical
- **Where:** `frontend/src/features/manage-roles/ui/permission-matrix.tsx:81-94`
- **Problem:** Бэкенд специально разрешает суперюзер-роли галочки `mail.*` (`roles.service.ts:180-190`), миграция выдала администратору все семь, `docs/ROLES.md` обещает: «Роли с полным доступом рассылки выдаются. Это единственное, что вообще можно отметить у суперюзер-роли». Матрица же для `role.isSuperuser` возвращает карточку «Полный доступ» **до** блока рассылок — галочек нет. Администратор не может отписать себя ни от чего, то есть основной заказчик функции ею воспользоваться не может.
- **Evidence:**
  ```tsx
  if (role.isSuperuser) {
    return (<div …>Полный доступ… Отдельные галочки ей не выдаются и не снимаются…</div>)
  }
  // блок «Рассылки» рендерится ниже и до него не доходит
  ```
- **Дополнительно:** отправка формы у такой роли и не сработала бы: `selected` инициализируется из `role.permissions`, у суперюзера это `ALL_PERMISSIONS` + подписки, и сервер отклонит запрос с «отдельные права ей не выдаются». Значит для суперюзер-роли нужен payload только из `mail.*`.
- **Suggested fix:** Для `isSuperuser` показывать карточку «Полный доступ» **и** блок «Рассылки», отправляя при сохранении только коды `mail.*`. Тест: «у роли с полным доступом видны рассылки, а в payload уходят только они».

---

## Hard Rules Violations

### H1. Поле `audience` не читает никто — абстракция «на будущее»

- **Rule source:** `.claude/rules/self-review.md` §0 Scope — «Нет новых абстракций „на будущее“»; `CLAUDE.md` Golden Rule.
- **Where:** `backend/src/auth/permissions.ts:118` (+ восемь значений), `frontend/src/shared/model/permissions.ts:40`
- **Violation:** Поле объявлено, задокументировано, ездит по API и продублировано в типе фронта. Ни одного чтения (grep по `backend/src`, `frontend/src` — только объявления и литералы).
- **Побочное следствие:** ошибку в значении никто не заметит. `mail.birthdays` помечена `responsible` («письмо ответственному о чужих делах»), хотя поздравление получают все коллеги именинника, то есть `employee`.
- **Suggested fix:** Либо дать полю работу (см. C1 — подписки новой роли), либо убрать из каталога и из типа фронта.

### H2. `isMailingCode` — мёртвый экспорт

- **Rule source:** `.claude/rules/code-quality.md` §Final checklist — нет мёртвого кода.
- **Where:** `frontend/src/shared/model/permissions.ts:49`, реэкспорт `frontend/src/shared/model/index.ts:8`
- **Violation:** Функция не вызывается нигде (grep: только объявление и реэкспорт). Матрица различает права и рассылки по данным каталога, а не по префиксу.
- **Suggested fix:** Удалить обе строки.

### H3. Неиспользуемая зависимость в `ContractNotificationsService`

- **Rule source:** `.claude/rules/git-branch.md` §Implementation Verification — «все импорты нужны, ни одного лишнего».
- **Where:** `backend/src/contracts/contract-notifications.service.ts:5,66-67`
- **Violation:** После переезда запроса в `MailingRecipientsService` репозиторий `accounts` не используется ни разу, но по-прежнему инжектится (`@InjectRepository(Account) private readonly accounts: Repository<Account>`), а `Account` импортируется только ради него.
- **Suggested fix:** Убрать инжект и импорт; проверить, нужен ли `Account` в `TypeOrmModule.forFeature` модуля контрактов (его использует `ContractsService` — проверить перед удалением из массива).

---

## Minor Findings

- **M1** `backend/src/app.module.ts:58` — `MailingsModule` в корневом модуле лишний: его импортируют пять модулей-потребителей, глобальным он не объявлен, ничего не регистрирует.
- **M2** `backend/src/roles/roles.service.ts:275-287` — `role.permissions` мапится дважды и склеивается; для не-суперюзера результат тождественен исходному списку. Читается тяжелее, чем есть.
- **M3** `frontend/src/features/manage-roles/ui/permission-matrix.tsx:206-224` — `aria-label` чекбокса дублирует видимое название внутри `<label>`; пояснение (`hint`) в доступное имя не попадает.
- **M4** `backend/src/mailings/mailing-recipients.service.ts` — код рассылки не сверяется с каталогом (`isMailing`). Опечатка в литерале даёт тихое «никому», а не ошибку; сейчас ловится только тестами, но правило `.claude/rules/no-fallbacks.md` просит падать явно.
- **M5** `backend/src/auth/permissions.ts:132` — `mail.birthdays` с `audience: 'responsible'` (см. H1).

---

## Blast Radius Analysis

C1 бьёт по всем ролям, созданным после выката: их носители перестают получать напоминания о приходе, завершении дня, КПД, сборе и днях рождения — без ошибки в логах и без следа в интерфейсе. C2 запирает функцию для той роли, ради которой её просили. H1–H3 не ломают ничего в рантайме, но это код, который через месяц придётся объяснять. Ядро (общая служба получателей, миграция, восемь точек подключения, тесты на каждую рассылку) выглядит верным: SQL параллеен старому, подписка не подменяет отбор по данным, «отписан» и «нет чата с ботом» разведены.

---

## Verdict Rationale

Два Critical и три нарушения правил проекта. Ни одно из них не портит данные и не открывает доступ — блокировать нечего, но выкатывать в таком виде нельзя: одна дыра тихо лишает будущие роли писем, вторая не даёт администратору воспользоваться тем, что он просил.

---

## Next Action

**NEEDS_FIX** → повторный ship-it с C1, C2, H1, H2, H3 как задачей; затем review-code iteration 2.
