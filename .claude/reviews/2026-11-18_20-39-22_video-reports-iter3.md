# Plan Review — video-reports (iter 3)

**Timestamp:** 2026-11-18 20:39:22
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** HIGH
**Plan source:** /Users/mak/Desktop/ССИ/control_like/.claude/plans/video-reports.md
**Previous iterations:** .claude/reviews/2026-11-18_20-31-08_video-reports.md (снимок исходного плана), .claude/reviews/2026-11-18_20-36-40_video-reports-iter2.md
**Probed assumptions (новые):** 3
**Failed assumptions:** 0
**Applied fixes:** 6 (по ruling C23, внесено ревьюером) + 5 (находки iter 3)

---

## Original Plan (snapshot)

Вход iter 3 = выход iter 2 + ruling C23 от координатора (вариант «в»): номер дела передаётся в `startSession` (`POST /video-reports/me/sessions`, `{ caseNumber }`), нормализуется и проверяется до записи; закрытое дело → 409 «Дело закрыто — по нему видео не принимаются» на шаге 1, камера не открывается; номер дела входит в подпись сессии, на загрузке дело берётся из сессии, поле `caseNumber` из multipart убирается; дело, закрытое между стартом и загрузкой (≤ 10 мин), не мешает — видео принимается, дело остаётся закрытым. Ruling внёс в план ревьюер (по просьбе координатора), полный текст исходного плана — в архиве iter 1.

---

## Assumption Register (iter 3)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | В проекте есть способ показать 409 своим текстом, а не серверной строкой | `frontend/src/shared/api/conflict-code.ts` — `conflictCode`, `hasConflictCode` по `body.code` | ✅ — `CASE_CLOSED` через него |
| 2 | Лишнее поле multipart отвергается | `common/validation-pipe.options.ts`: `whitelist` + `forbidNonWhitelisted`, тело multer — в `@Body()` | ✅ — `caseNumber` в multipart → 400 |
| 3 | `KpdCard`/диалог: форма шага 1 доступна до камеры | план, `RecordVideoReportDialog` шаг 1 → шаг 2 | ✅ |

---

## Ruling C23 — что внесено в план

- «Решения, общие для фаз»: новый пункт с правилом C23 (проверка до записи, 409 `CASE_CLOSED` + i18n по `hasConflictCode`, дело из сессии, гонка «закрыли после старта» — видео принимается).
- Сессия: `caseNumber` в полезной нагрузке и в HMAC.
- `recording-session.ts`: `issueSession(accountId, caseNumber, now)`, `verifySession` возвращает `caseNumber`.
- Новый `case-number.ts` — `normalizeCaseNumber`, общий для `startSession`, `submit`, фильтра админского списка.
- `startSession(account, caseNumber)`: 403 / 422 (пустой) / 409 `CASE_CLOSED`; новое дело — не ошибка, в БД ничего не пишет.
- `submit`: дело из сессии, закрытость на загрузке не проверяется.
- Контроллер: `StartSessionDto { caseNumber }`; multipart без `caseNumber`; `dto/start-session.dto.ts` (`@MaxLength(64)`), `submit-video-report.dto.ts` без номера.
- Диалог: «К записи» → `useStartRecording({ caseNumber })`, 409 — текст под полем, камера не открывается; «Переснять» — новая сессия с проверкой.
- Acceptance и тесты: закрытое дело на шаге 1, подмена `caseNumber` в токене, multipart с `caseNumber`, закрытие между стартом и загрузкой, отсутствие `getUserMedia` при 409.

---

## Findings (iter 3)

### D6. Failure Mode Analysis
- **C24.** Сессия теперь выдаётся на шаге 1, до открытия камеры, а не в момент «Начать запись». Окно 10 минут включает выдачу прав камеры и предпросмотр; затянутый предпросмотр → снятый в поле ролик получает 410 на загрузке и пропадает — ровно то, чего ruling C23 избегает. **Fix applied:** перед «Начать запись», если остаток окна < `SESSION_RECORD_MARGIN_MS` (30 с записи + запас на загрузку), диалог берёт новую сессию с тем же номером (дело проверяется заново); остаток — по `expiresInMs` и `performance.now()`, без сравнения часов клиента и сервера. Тест на фейковых таймерах.

### D2. Cross-Component Pipeline
- **C25.** Два разных 409 на одном потоке — `CASE_CLOSED` и повтор сессии; без кода интерфейс показал бы «дело закрыто» на повторной отправке. **Fix applied:** повтор → 409 `{ code: 'SESSION_USED' }`.
- **C26.** Кириллический номер дела в токене, который едет сегментом пути `/sessions/:token/video`. **Fix applied:** формат `base64url(JSON).base64url(подпись)`, сравнение подписи `timingSafeEqual`, unit-тест на кириллицу.

### D10. Input Quality
- **C27.** Время на кадре — `startedAt` сессии — теперь момент перехода к камере, а не нажатия «Начать запись». **Fix applied:** семантика зафиксирована в плане; перевыпуск сессии (C24) держит разрыв в пределах предпросмотра.
- **C28.** Фильтр `case=` админского списка сравнивал бы сырой ввод с нормализованным `video_case.number`. **Fix applied:** `normalizeCaseNumber` и там.

Остальные dimensions — без новых находок. Hard Rules: нарушений нет (тексты — ключами i18n, перевыпуск сессии не маскирует ошибку: закрытое дело по-прежнему явно 409).

---

## Applied Fixes (summary)

- **[R-C23]** Ruling C23 внесён: «Решения», `recording-session.ts`, `case-number.ts`, `startSession`, `submit`, контроллер, оба DTO, шаг 1 диалога, acceptance, тесты.
- **[C24]** Перевыпуск сессии перед записью при малом остатке окна (`SESSION_RECORD_MARGIN_MS`).
- **[C25]** Код `SESSION_USED` для повтора сессии.
- **[C26]** Формат токена base64url и `timingSafeEqual`.
- **[C27]** Зафиксирована семантика времени на кадре.
- **[C28]** Нормализация номера в фильтре админского списка.

---

## Unresolved

Нет.

---

## Verdict Rationale

Ruling C23 внесён во все места, где живут сессия, дело и форма; противоречий с ruling C10–C12 и правками iter 1–2 нет. Найденное в iter 3 — следствия переноса выдачи сессии на шаг 1 (риск 410 после записи, смешение двух 409, кириллица в токене) — исправлено точечно. Открытых вопросов нет.

---

## Next Action

`/ship-it` по плану. Повторный ревью не нужен.
