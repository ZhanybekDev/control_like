# Plan Review — attendance-no-photo

**Timestamp:** 2026-08-26 14:00:00
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** HIGH
**Plan source:** .claude/plans/current-plan.md
**Files touched (по плану):** ~25
**Probed assumptions:** 12
**Failed assumptions:** 1
**Applied fixes:** 8

---

## Assumption Register

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | `checkinPhoto` — `NOT NULL` | `entities/shift.entity.ts:58` | ✅ |
| 2 | Одна смена за день не ограничена | `one_open_shift` только по `checkoutAt IS NULL` | ✅ |
| 3 | Mini App публичен, личность — подпись Telegram | `attendance.controller.ts:52-55` | ✅ |
| 4 | `GET /attendance/activity/photo/:shiftId` существует | `attendance-admin.controller.ts:193` | ✅ |
| 5 | `APP_TIME_ZONE` = `Asia/Bishkek` | `common/time.constants.ts:8` | ✅ |
| 6 | `AccountsService.findByLoginUsername` существует и экспортируется | `accounts.service.ts:216`, `accounts.module.ts:21` | ✅ |
| 7 | `AttendanceModule` НЕ импортирует `AccountsModule` | Только `TypeOrmModule.forFeature([… Account])` | ✅ (импорт придётся добавить) |
| 8 | Импорт `AccountsModule` не создаёт цикла | `TelegramModule → AttendanceModule`; `AccountsModule → {Instagram→Settings, Roles, Settings, Users}` — до `TelegramModule` не доходит | ✅ проверено графом, а не сборкой |
| 9 | `openShift` НЕ задаёт `checkinAt` — работает дефолт `now()` БД | `attendance.service.ts:118-130` | ❌ ломает `workDate` |
| 10 | `image.ts` нужен только для селфи | `prepareImageForUpload` — аватары и анкеты, `isHeic` — 5 мест | ❌ остаётся |
| 11 | `checkinPhoto` встречается в спеках | `attendance.service.spec.ts`, `shift.repository.spec.ts`, `activity.service.spec.ts` | ✅ |
| 12 | `ATTENDANCE_PHOTO_DIR` упомянут в доках | `docs/ONBOARDING.md:105`, `backend/.env.example:66` | ✅ |

---

## Findings by Dimension

### D1. Domain Model Audit

**C1 (Critical) — два разных часа на одну строку.**

- **Where:** `attendance.service.ts:118-130`, план — Phase 1, `workDate`
- **Problem:** `openShift` не передаёт `checkinAt`: колонка заполняется дефолтом БД `now()`. `workDate` же посчитает приложение из своего `now`. В 23:59:59.9 два источника времени расходятся, и появится смена, у которой `workDate` — вчера, а `checkinAt` — сегодня. Ровно это и обещает не допускать критерий приёмки «смена, открытая в 23:50, принадлежит дню прихода».
- **Fix applied:** в план внесено требование вставлять `checkinAt` явно тем же `now`, из которого считается `workDate`; дефолт БД остаётся только для страховки.

### D2. Cross-Component Pipeline

**C2 (Critical) — `ON CONFLICT DO NOTHING` не говорит, какой индекс сработал.**

- **Where:** `attendance.service.ts:131-136`, план — «признак „день уже отмечен“, отличимый от „смена уже открыта“»
- **Problem:** `orIgnore()` даёт `ON CONFLICT DO NOTHING` без указания цели. И `one_open_shift`, и новый `UNIQUE (accountId, workDate)` вернут одинаково пустой `RETURNING`. Различить их по результату вставки невозможно — план обещает то, чего механизм не даёт.
- **Fix applied:** добавлен шаг — после пустой вставки читать смену за сегодня по `(accountId, workDate)`: нашлась открытая → «смена уже открыта», нашлась закрытая → «день уже отмечен», не нашлась → конфликт по вчерашней открытой смене (см. C3).

### D6. Failure Mode Analysis

**C3 (Critical) — незакрытая вчерашняя смена запирает сегодняшний день.**

- **Where:** `one_open_shift` — индекс глобальный, не подневный
- **Problem:** Если автозакрытие не отработало (контейнер лежал ночью, крон пропустил час), вчерашняя смена осталась открытой. Сегодняшняя отметка упрётся в `one_open_shift`, и сотрудник не сможет отметить день **вообще**, а сообщение скажет «смена уже открыта» — про вчерашнюю, о которой он не помнит. До этой задачи цена ошибки была ниже: можно было закрыть и открыть заново. Теперь день расходуется однократно.
- **Fix applied:** в план внесено — `state` и `checkin` отдельно распознают «открыта смена за прошлый день» и предлагают её завершить; текст называет дату. Автозакрытие остаётся штатным путём, это — про случай, когда оно не сработало.

### D5. Input/Output Waste

**C4 (Critical) — модуль сломается на DI, а план говорит только про массив провайдеров.**

- **Where:** `attendance.module.ts:44-68`
- **Problem:** `PhotoStorage` не только в `providers` — он инжектится в конструктор класса `AttendanceModule`, а `onModuleInit` вызывает `this.photos.ensureRoot()` и логирует путь. Убрав его только из `providers`, получим падение при старте.
- **Fix applied:** шаг уточнён — снять зависимость из конструктора и вычистить создание каталога из `onModuleInit`, оставив `logDisabledChecks()`.

### D11. Output Verification

**M1 — спеки, строящие `Shift` с `checkinPhoto`, не перечислены.** Три файла: `attendance.service.spec.ts`, `shift.repository.spec.ts`, `activity.service.spec.ts`. Без правки сборка тестов упадёт на несуществующем поле. **Fix applied:** добавлены в список изменяемых файлов.

---

## Hard Rules Violations

### H1. «Потом уточним» в плане
- **Rule:** `CLAUDE.md` — план самодостаточен для ship-it; `review-plan` — небрежные формулировки заменяются конкретным шагом.
- **Where in plan:** «`shared/lib/image.ts` — проверить, остались ли потребители; если он был только для селфи — удалить».
- **Fix applied:** проверка выполнена сейчас: `prepareImageForUpload` используют аватары (`edit-account-row.tsx:98`) и анкеты (`photo-picker.tsx:57`), `isHeic` — пять мест. Файл **остаётся**, пункт переписан утверждением вместо задачи.

### H2. Документация разойдётся с кодом
- **Rule:** `CLAUDE.md` — обновлять `STRUCTURE.md`/`MEMORY.md`; Golden Rule — изменение согласовано целиком.
- **Where in plan:** упомянут только `.env.example`.
- **Fix applied:** добавлены `docs/ONBOARDING.md` (таблица переменных, строка 105) и `CLAUDE.md` (критичный flow «Отметка рабочего дня» теперь имеет второй путь — веб под JWT).

---

## Что проверено и оказалось чистым

- **Цикл модулей.** `TelegramModule → AttendanceModule`, и если добавить `AttendanceModule → AccountsModule`, цепочка уходит в `{InstagramModule → SettingsModule, RolesModule, SettingsModule, UsersModule}` — ни один не импортирует `TelegramModule`. Цикла нет; проверено графом, а не отложено до сборки.
- **Отдельный контроллер для веба** вместо смешивания JWT и `initData` в одном `@Public()`-контроллере — верное решение: один недосмотр в общем контроллере открыл бы веб-маршрут наружу.
- **Хранимая `workDate` вместо выражения в индексе** — единственный рабочий вариант: `timezone(text, timestamptz)` помечена `STABLE`, в индекс не годится.
- **Отказ удалять чужие дубли молча** — миграция падает с перечислением. Соответствует NO FALLBACKS.

---

## Applied Fixes (summary)

- **[C1]** `checkinAt` вставляется явно тем же `now`, что и `workDate`.
- **[C2]** Как именно различаются «день отмечен» и «смена открыта» после пустой вставки.
- **[C3]** Незакрытая вчерашняя смена: распознаётся отдельно, текст называет дату.
- **[C4]** `PhotoStorage` снимается и из конструктора модуля, и из `onModuleInit`.
- **[M1]** Три спеки с `checkinPhoto` внесены в список файлов.
- **[H1]** `image.ts` остаётся — проверено, пункт из задачи стал утверждением.
- **[H2]** `docs/ONBOARDING.md` и `CLAUDE.md` внесены в список файлов.
- **[доп.]** В Assumptions зафиксировано, что цикла модулей нет, — проверено графом.

---

## Unresolved

Нет.

---

## Verdict Rationale

Замысел верен: хранимая `workDate` вместо выражения в индексе, отдельный контроллер для веба вместо смешивания двух видов личности, отказ молча удалять дубли. Но три места опирались на память, а не на код: `openShift` не задаёт `checkinAt` (два разных часа на одну строку), `orIgnore()` не различает конфликты (обещание в плане невыполнимо как написано), а `PhotoStorage` инжектится в сам модуль. Плюс один пункт был сформулирован как задача, а не как решение. Всё чинится патчем.

## Next Action

Перезапустить `/review-plan` по обновлённому плану — пользователь просил дойти до APPROVE без правок.
