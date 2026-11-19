# Plan Review — video-reports (iter 4)

**Timestamp:** 2026-11-18 20-41-05
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** HIGH
**Plan source:** /Users/mak/Desktop/ССИ/control_like/.claude/plans/video-reports.md
**Previous iterations:** .claude/reviews/2026-11-18_20-31-08_video-reports.md (снимок исходного плана), .claude/reviews/2026-11-18_20-36-40_video-reports-iter2.md, .claude/reviews/2026-11-18_20-39-22_video-reports-iter3.md
**Probed assumptions (новые):** 7
**Failed assumptions:** 1
**Applied fixes:** 3

---

## Original Plan (snapshot)

Вход iter 4 = выход iter 3 без изменений (координатор правок не вносил). Полный текст исходного плана — в архиве iter 1; изменения каждой итерации — в соответствующих архивах.

---

## Assumption Register (iter 4)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | Тексты сводки можно положить в `kpd.texts.ts` | `common/i18n/kpd-texts.spec.ts`: ключи ky == ключи ru, переведённые строки отличаются от русских | ❌ сводка — данные записи на одном языке, а каталог требует пары ru/ky → вынесено в `video-summary.texts.ts` |
| 2 | Тело 409 с `code` — устоявшийся формат | `submissions/submissions.service.ts:82` — `conflict(code, message)` → `{ statusCode, code, message }` | ✅ (уточнён образец) |
| 3 | `hasConflictCode` на фронте | `shared/api/conflict-code.ts` | ✅ |
| 4 | `plainReport` доступен из `KpdService` | `kpd-activity.service.ts:735 export function plainReport`; `kpd-activity.service` не импортирует `kpd.service` — цикла файлов нет | ✅ |
| 5 | `ReportBody`, `KpdDayForm` существуют | `shared/ui` (импорт в `kpd-card.tsx`), `features/write-kpd` | ✅ |
| 6 | `workDateOf` в `kpd/work-date.ts` | файл | ✅ |
| 7 | Отказ по лишнему полю multipart проверяется на Postgres | природа проверки — `ValidationPipe`, не БД; в проекте спеки пересобирают тот же pipe из `VALIDATION_PIPE_OPTIONS` | ⚠️ тест перенесён в unit DTO-спек |

---

## Findings

### D1 / Hard Rules (i18n-каталог бота)
- **C29.** План клал заголовок «Ранее написанный КПД:» (а по смыслу и текст сводки) в `kpd.texts.ts`. Этот каталог выбирается по языку читателя, и `kpd-texts.spec.ts` требует для каждого ключа кыргызский перевод, отличающийся от русского. А сводка — содержимое строки `daily_report`, которое пишется один раз и читается всеми. Либо красный спек, либо ky-перевод, который никогда не покажется. **Fix applied:** тексты проекции — в `backend/src/video-reports/video-summary.texts.ts`; в каталог КПД идут только `VIDEO_ONLY` и `BOT_VIDEO_ONLY`.

### D9. Existing Implementation
- **C30.** Формат тела 409 не был привязан к существующему. **Fix applied:** по образцу `conflict()` в `submissions.service.ts` (`statusCode`, `code`, `message`), коды `CASE_CLOSED`/`SESSION_USED` — экспортируемые константы.

### D11. Output Verification
- **C31.** «multipart с `caseNumber` → 400» стоял в интеграционных тестах на Postgres, хотя это поведение `ValidationPipe`. **Fix applied:** unit DTO-спек через `ValidationPipe(VALIDATION_PIPE_OPTIONS)` (лишнее поле → 400, приведение координат `@Type`).

Остальные dimensions и правки iter 1–3 перепроверены — новых находок нет. Ruling C10, C11, C12, C23 в плане согласованы между собой и с кодом. Hard Rules: нарушений нет после C29.

---

## Applied Fixes (summary)

- **[C29]** Тексты сводки и «Ранее написанный КПД:» — в `video-reports/video-summary.texts.ts`, не в каталог `kpd.texts.ts`.
- **[C30]** Тело 409 по образцу `conflict()` из `submissions.service.ts`; коды — константы.
- **[C31]** Проверка лишнего `caseNumber` — unit DTO-спек, а не интеграционный.

---

## Unresolved

Нет.

---

## Verdict Rationale

Блокирующих находок нет. Одна реальная проблема — конфликт с `kpd-texts.spec.ts` (красный тест либо мёртвый перевод), плюс две уточняющие правки. Всё применено. После них открытых вопросов в плане нет.

---

## Next Action

`/ship-it` по плану. Если координатор хочет формального APPROVE без правок, нужна iter 5, но содержательно план готов.
