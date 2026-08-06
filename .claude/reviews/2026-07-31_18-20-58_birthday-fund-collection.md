# Plan Review — birthday-fund-collection (pass 2)

**Timestamp:** 2026-07-31 18:20:58
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** HIGH
**Plan source:** `.claude/plans/current-plan.md`
**Probed assumptions:** 16 всего (12 в pass 1 + 4 новых)
**Failed assumptions:** 1 — источник списка ПССИ в плане не совпадает с реальными данными
**Applied fixes:** 4
**Предыдущий отчёт:** `.claude/reviews/2026-07-31_18-17-02_birthday-fund-collection.md`

---

## Assumption Register (новые проверки pass 2)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 13 | **`sendPhoto` принимает байты** | `grep sendPhoto node_modules/grammy/out/core/api.d.ts:215` | ❌ сигнатура `photo: InputFile \| string` — Buffer не подойдёт |
| 14 | `AccountsModule` экспортирует `AccountsService` | `Read src/accounts/accounts.module.ts` | ✅ |
| 15 | Проект связывает сущности через `@ManyToOne` + `@JoinColumn`, а не голыми int-колонками | `Read src/tasks/task-comment.entity.ts:23-32`, `monitored-post-snapshot.entity.ts` | ✅ конвенция есть |
| 16 | **Список ПССИ из `config_option` покрывает всех сотрудников** | `psql`: аккаунты, чьего `pssiName` нет в picklist | ❌ **20 из 40** — ПССИ Нарын (7), Ош (6), Джалал-Абад (7) |

---

## Findings by Dimension

### D1. Domain Model Audit
**C6 (Critical, подтверждено данными).** Phase 1 брала список подразделений из
`config_option` категории `subdivision`. Запрос к реальной базе показал: **у 20
из 40 активных аккаунтов `pssiName` вообще отсутствует в этом списке** —
«ПССИ Нарын», «ПССИ Ош», «ПССИ Джалал-Абад». Это не гипотетический дрейф, а
текущее состояние данных, и оно неизбежно: `config_option` описан как
«picklist, not a foreign key: editing or deleting one changes only what future
forms offer» — то есть аккаунты хранят строку и переживают любое изменение
списка.

Следствие по исходному плану: половина сотрудников не появилась бы в редакторе
настроек, для их подразделений никогда не завели бы сумму и QR, и рассылка до
них **молча** не дошла бы. Пустой экран у них выглядел бы как «сбор не
настроен», а причина была бы в том, что подразделения нет в справочнике.

**Fix applied:** источник списка — **фактические `pssiName` активных аккаунтов**
(`SELECT DISTINCT`), объединённые со значениями picklist; ни один реально
существующий сотрудник не выпадает. Добавлен критерий и тест.

### D2. Cross-Component Pipeline
**C7 (Critical).** План описывал `sendPhoto(chatId, bytes, caption)`. Реальная
сигнатура grammY — `sendPhoto(chat_id, photo: InputFile | string, …)`
(`api.d.ts:215`): передать Buffer нельзя, нужен `new InputFile(buffer)`. Как
написано, код не скомпилировался бы.
**Fix applied:** сигнатура уточнена, обёртка в `InputFile` прописана явно.

**C8 (Critical).** План клал скачивание файла в `fund-receipts.service.ts`.
Ссылка на файл требует токена бота (`https://api.telegram.org/file/bot<token>/…`),
то есть `FundModule` пришлось бы дать `TELEGRAM_BOT_TOKEN` — конфиг телеграм-слоя
протёк бы в доменный модуль и продублировался.
**Fix applied:** скачивает хендлер бота (у него уже есть `ctx` и токен), в
`FundService` приходят готовые байты и MIME. Домен остаётся без телеграм-секретов.

### D7. Code Health Impact
**M6.** `fund_contribution.accountId` в плане был безымянной колонкой. Проект
последовательно использует `@ManyToOne` + `@JoinColumn` с `onDelete: 'CASCADE'`
(`task-comment.entity.ts:23-32`). Без каскада удаление аккаунта оставило бы
висячие взносы.
**Fix applied:** связь оформлена по конвенции проекта с `onDelete: 'CASCADE'`.

---

## Hard Rules Violations

Нет новых. Правки pass 1 в плане присутствуют и сформулированы корректно.
C6 попутно усиливает соблюдение NO FALLBACKS: раньше «нет подразделения в
справочнике» молча превращалось в «сбор не настроен».

---

## BLOCKING Findings

Нет. Failed assumption №16 касается источника данных внутри фазы и чинится
патчем, а не пересмотром архитектуры.

---

## Critical Findings

### C6. Список ПССИ из справочника не покрывает половину сотрудников
- **Dimension:** D1 · **Applied:** Yes

### C7. `sendPhoto` не принимает Buffer — нужен `InputFile`
- **Dimension:** D2 · **Applied:** Yes

### C8. Скачивание файла в доменном модуле тянет туда токен бота
- **Dimension:** D2 · **Applied:** Yes

---

## Missing Steps (applied)

- M6. Связь `fund_contribution → account` через `@ManyToOne` + `@JoinColumn` + `onDelete: 'CASCADE'`.
- M7. Тест: подразделение, которого нет в `config_option`, всё равно доступно для настройки и получает рассылку.

---

## Applied Fixes (summary)

- **[C6/M7]** Список подразделений строится из фактических `pssiName` активных аккаунтов ∪ picklist — иначе 20 из 40 сотрудников выпадали из сбора молча.
- **[C7]** `sendPhoto` оборачивает байты в `InputFile`.
- **[C8]** Скачивание чека выполняет телеграм-слой; `FundService` получает байты и не знает токена.
- **[M6]** Связь взноса с аккаунтом по конвенции проекта, с каскадным удалением.

---

## Unresolved (перенесено из pass 1, ответа нет)

- **[C5]** Где живёт экран сбора: раздел под календарём или отдельная страница `/fund`.
- **Порядок работ.** `telegramChatId` заполнен у 1 из 40 — Phase 2 будет исправной и почти невидимой, пока сотрудники не запустят бота.

---

## Verdict Rationale

Pass 2 нашёл дефект, который pass 1 пропустил, потому что проверял существование
сущностей, а не **содержимое** данных: список подразделений в справочнике
расходится с реальными значениями у аккаунтов на 20 записей из 40, и план,
опиравшийся на справочник, тихо исключил бы половину компании из сбора. Плюс
две ошибки интеграции: `sendPhoto` не принимает Buffer, а скачивание файла в
доменном модуле протащило бы туда токен бота. Все три исправимы патчем,
галлюцинаций нет — BLOCK не требуется.

---

## Next Action

Пользователю решить по [C5] и порядку работ, затем `/ship-it`.
