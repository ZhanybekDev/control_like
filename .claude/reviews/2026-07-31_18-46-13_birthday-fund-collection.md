# Plan Review — birthday-fund-collection (pass 3)

**Timestamp:** 2026-07-31 18:46:13
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** HIGH
**Plan source:** `.claude/plans/current-plan.md`
**Probed assumptions:** 20 всего (16 + 4 новых)
**Failed assumptions:** 1 — метода поиска аккаунта по chat id не существует
**Applied fixes:** 2
**Предыдущие отчёты:** `18-17-02` (pass 1), `18-20-58` (pass 2)

---

## Assumption Register (новые проверки pass 3)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 17 | **Есть поиск аккаунта по `telegramChatId`** | `grep -rn telegramChatId src/` | ❌ **не существует.** Весь код либо пишет поле (`accounts.service.ts:258`, `submissions.service.ts:199`), либо читает его у уже найденного аккаунта (`birthday-notifications.service.ts:108`) |
| 18 | `telegramChatId` — тип и формат | `Read src/accounts/entities/account.entity.ts:63-67` | ⚠️ `bigint` в БД, **`string \| null` в TS** («Stored as string (bigint)»), а `ctx.chat.id` — число |
| 19 | `telegramChatId` уникален | `Read` той же сущности | ❌ **уникального индекса нет** — один chat id теоретически может совпасть с двумя аккаунтами |
| 20 | В проекте есть образец разрешения неоднозначного поиска | `Read src/accounts/accounts.service.ts:190-196` | ✅ `findLoginUsernameByPin`: `matches.length !== 1 → null`, «fail-closed defence in depth» |

---

## Findings by Dimension

### D1. Domain Model Audit
**C9 (Critical, failed assumption).** Phase 2 описывает «сопоставление чата с
аккаунтом» как данность. Такого метода в кодовой базе **нет**: `grep` по
`telegramChatId` показывает только запись поля и чтение у уже полученного
аккаунта. Обратного поиска (chat id → аккаунт) не существует ни в
`AccountsService`, ни где-либо ещё. Без него фото-хендлер не к чему привязать, и
это всплыло бы в середине Phase 2.
**Fix applied:** в Phase 2 добавлен явный пункт — новый
`AccountsService.findByTelegramChatId(chatId: string)` плюс тест на него.

### D2. Cross-Component Pipeline
**C10 (Critical).** Две ловушки вокруг этого поиска, обе тихие:
1. **Тип.** В БД колонка `bigint`, в TS — `string | null` (комментарий сущности:
   «Stored as string (bigint)»), а `ctx.chat.id` приходит **числом**. Запрос
   числом против строкового поля даст несовпадение типов; проект уже решает это
   приведением — `submissions.service.ts:199` пишет `String(chatId)`.
2. **Неоднозначность.** Уникального индекса на `telegramChatId` нет. При двух
   аккаунтах с одним chat id наивный `findOne` молча возьмёт произвольный, и чек
   запишется случайному человеку.

В проекте уже есть готовый образец для ровно такой ситуации:
`findLoginUsernameByPin` возвращает `null`, если совпадений 0 **или ≥2**, с
комментарием «fail-closed defence in depth».
**Fix applied:** поиск идёт по `String(ctx.chat.id)`; 0 или ≥2 совпадений →
отправитель считается неизвестным и получает тот же понятный ответ, что и чат без
привязанного аккаунта. Взнос не создаётся. Добавлены критерий и тесты.

---

## Hard Rules Violations

Нет новых. Применённый fix усиливает NO FALLBACKS: вместо «взять первого
попавшегося» — явный отказ с объяснением, по образцу, уже принятому в проекте.

---

## BLOCKING Findings

Нет. Отсутствующий метод — недостающий шаг внутри фазы, а не порок архитектуры.

---

## Critical Findings

### C9. Поиска аккаунта по chat id не существует
- **Dimension:** D1 · **Applied:** Yes

### C10. bigint-как-строка + отсутствие уникальности chat id
- **Dimension:** D2 · **Applied:** Yes

---

## Missing Steps (applied)

- M8. `AccountsService.findByTelegramChatId` + тесты (найден / не найден / ≥2 совпадений).
- M9. Критерий приёмки на приведение `String(chatId)` и fail-closed при неоднозначности.

---

## Applied Fixes (summary)

- **[C9/M8]** Явно добавлен недостающий `findByTelegramChatId` — план больше не опирается на несуществующий метод.
- **[C10/M9]** Поиск по `String(chatId)`; 0 или ≥2 совпадений → «неизвестный отправитель», взнос не создаётся (по образцу `findLoginUsernameByPin`).

---

## Unresolved (перенесено, ответа нет)

- **[C5]** Где живёт экран сбора: раздел под календарём или отдельная страница `/fund`.
- **Порядок работ.** `telegramChatId` заполнен у 1 из 40.

---

## Verdict Rationale

Pass 3 продолжил линию pass 2 — проверять не наличие файлов, а фактические
сигнатуры и данные — и нашёл, что центральный для Phase 2 механизм (найти
аккаунт по chat id) в проекте отсутствует, а вокруг него две тихие ловушки:
bigint, который в TS строка, и chat id без уникального индекса. Всё три
исправлены патчем с опорой на уже существующий в проекте образец fail-closed
поиска. Галлюцинаций нет, BLOCK не требуется.

---

## Next Action

Пользователю решить по [C5] и порядку работ, затем `/ship-it`.
