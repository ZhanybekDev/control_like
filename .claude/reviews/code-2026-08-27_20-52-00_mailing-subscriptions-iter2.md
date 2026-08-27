# Code Review — mailing-subscriptions (iteration 2)

**Timestamp:** 2026-08-27 20:52:00
**Verdict:** `NEEDS_FIX`
**Iteration:** 2 of max 2
**Files reviewed:** 12 (диапазон `fe345a6~1..fe345a6`, вся ветка перечитана в iter1)
**Lines changed:** +422 / -126
**Blocking findings:** 0
**Critical findings:** 1
**Minor findings:** 2
**Hard Rules violations:** 0

---

## Статус находок iteration 1

| # | Находка | Статус | Чем закрыта |
|---|---|---|---|
| C1 | Новая роль без подписок | ✅ закрыта | `roles.service.ts:139-146` выдаёт `DEFAULT_MAILINGS`; тесты `should_subscribe_a_new_role_to_the_default_mailings`, `should_not_subscribe_a_new_role_to_the_contracts_digest` |
| C2 | Рассылки недоступны роли с полным доступом | ✅ закрыта | `permission-matrix.tsx:115-131` карточка и блок рассылок соседствуют; `payload()` шлёт только `mail.*`; два теста, оба проверены на сломанной версии |
| H1 | `audience` — поле-украшение | ✅ закрыта | заменено на `defaultForNewRoles`, работает в `create`, наружу не едет (`roles.controller.ts:44-47`), из типа фронта убрано |
| H2 | Мёртвый `isMailingCode` | ✅ закрыта | фильтрует payload суперюзер-роли (`permission-matrix.tsx:70`) |
| H3 | Мёртвый репозиторий аккаунтов в контрактах | ✅ закрыта | инжект, импорт и `Account` в `forFeature` убраны |
| M1 | Лишний `MailingsModule` в `app.module` | ✅ закрыта | убран |
| M2 | Двойной map в `toView` | ✅ закрыта | `const granted` |
| M4 | Незнакомый код рассылки молчал | ✅ закрыта | `mailing-recipients.service.ts` бросает исключение |
| M3 | `aria-label` дублирует видимое название | ⏸️ принята как есть | тот же приём, что в блоке «Особые права» рядом; менять — трогать существующий код вне задачи |
| M5 | `mail.birthdays` с неверным `audience` | ✅ снята | поля больше нет |

---

## Findings by Dimension

### D1. Correctness
Чисто. `payload()` у обычной роли отдаёт весь набор, у суперюзера — только `mail.*`; `dirty` считается от полного `selected`, поэтому кнопка не залипает.

### D4. Error Handling
**C3** — см. ниже.

### D6. Failure Mode / Blast Radius
**C3** — см. ниже.

### D11. Test Coverage
Чисто. Оба новых сценария интерфейса проверены на заведомо сломанной версии компонента (ранний выход и нефильтрованный payload) — падают именно они.

### D12. Maintainability
**M6** — см. ниже.

---

## Critical Findings

### C3. Создание роли и выдача подписок — две отдельные записи без транзакции

- **Dimension:** 4 (Error Handling) / 6 (Blast Radius)
- **Severity:** Critical
- **Where:** `backend/src/roles/roles.service.ts:130-149`
- **Problem:** Роль сохраняется одним запросом, подписки — вторым. Если второй не пройдёт (обрыв соединения с базой, таймаут), роль останется в базе без единой подписки, а администратор получит ошибку. Дальше он повторит создание, упрётся в «Роль с кодом … уже есть», решит, что всё в порядке, — и получит ровно то состояние, ради устранения которого добавлялся сид: роль, которой молча не приходят письма.
- **Evidence:**
  ```ts
  const saved = await this.roles.save(this.roles.create({ … }));
  const subscriptions = DEFAULT_MAILINGS.map((permission) =>
    this.rolePermissions.create({ roleId: saved.id, permission }),
  );
  await this.rolePermissions.save(subscriptions);
  ```
- **Прецедент рядом:** `setPermissions` в этом же файле пишет через `this.roles.manager.transaction` (`roles.service.ts:228-236`) — ровно из тех же соображений.
- **Suggested fix:** Обернуть обе записи в `this.roles.manager.transaction`. Тест: «если запись подписок упала, роли в базе не остаётся».

---

## Minor Findings

- **M6** `backend/src/roles/roles.controller.ts:18-19` — объявление `type MailingView` вклинено между импортами: блок импортов разорван пополам. Линтер молчит, но читается как опечатка. Перенести объявление ниже импортов.
- **M7** `frontend/src/features/manage-roles/ui/permission-matrix.tsx:93-109` — у роли с полным доступом карточка теперь ждёт каталог, и при ошибке загрузки вместо неё показывается «Не удалось загрузить список разделов». Для такой роли разделов на экране нет вовсе — текст уводит не туда. Стоит писать «Не удалось загрузить каталог».

---

## Blast Radius Analysis

C3 срабатывает только при сбое записи в базу — редко, но последствие то же самое, что закрывали в iter1: роль без писем и никакого следа. Остальное косметика. Ядро ветки (общая служба получателей, миграция, восемь точек подключения, подписки новой роли, рассылки у суперюзер-роли) перечитано целиком и держится.

---

## Verdict Rationale

Все пять находок первой итерации закрыты, регрессий не внесено. Осталась одна дыра того же класса — частичная запись при создании роли, — и она чинится пятью строками по образцу из соседнего метода.

---

## Next Action

**NEEDS_FIX** → iteration 2 исчерпана формально, но находка одна и с готовым решением: ship-it закрывает C3 (плюс M6, M7 заодно), после чего проводится финальная проверка iteration 3.
