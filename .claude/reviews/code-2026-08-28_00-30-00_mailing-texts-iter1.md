# Code Review — mailing-texts (iteration 1)

**Timestamp:** 2026-08-28 00:30:00
**Verdict:** `NEEDS_FIX`
**Iteration:** 1 of max 2
**Files reviewed:** 23 (коммит 9804d2c)
**Blocking findings:** 0
**Critical findings:** 1
**Minor findings:** 3
**Hard Rules violations:** 0

---

## Files Reviewed

| File | Читал целиком / импортёров |
|---|---|
| `mailings/template.ts` + spec | ✅ |
| `mailings/mailing-templates.catalog.ts` | ✅ + источники встроенных текстов |
| `mailings/mailing-templates.service.ts` + spec | ✅ |
| `mailings/mailing-templates.controller.ts`, `dto/save-template.dto.ts` | ✅ |
| `entities/mailing-template.entity.ts` + миграция | ✅ сверены поле в поле |
| Девять точек сборки текста | ✅ все, включая `telegram-commands.service.ts:337` |
| `telegram-reminder.util.ts`, `contracts.texts.ts` | ✅ + все вызывающие |
| `telegram.module.ts`, `mailings.module.ts` | ✅ проверено на цикл |
| `pages/mailings/ui/system-texts-tab.tsx` + spec, `mailings-page.tsx` | ✅ |
| `entities/mailing/*` | ✅ |

---

## Findings by Dimension

### D1. Correctness
Чисто. Встроенные тексты совпадают с прежними константами — это доказано тем, что 1040 прежних тестов остались зелёными без правки ожиданий, а двойник службы в них отдаёт именно встроенный текст.

### D2. Integration
Чисто. Цикла модулей нет: `TelegramModule → MailingsModule → TelegramSenderModule` (лист), обратных импортов не появилось. `hrDigest` получил третий параметр со значением по умолчанию — прежние вызовы не сломаны.

### D3. Performance
**M1** — см. ниже.

### D10. Security
Чисто. Письма уходят обычным текстом без `parse_mode`, поэтому подставленное значение не может быть разметкой; шаблон пишет администратор, и это его право.

### D11. Test Coverage
**C1** — см. ниже.

---

## Critical Findings

### C1. Команда бота `/notify` переведена на шаблоны и не покрыта ни одним тестом

- **Dimension:** 11 (Test Coverage)
- **Severity:** Critical
- **Where:** `backend/src/telegram/telegram-commands.service.ts:330-345`
- **Problem:** В `telegram-commands.service.spec.ts` нет ни одной проверки пути `/notify` — grep по «notify» в файле не находит ничего. Между тем именно эта точка была названа в плане как та, без которой «текст в вебе и в боте разъедется»: кнопка в мониторинге и команда бота обязаны слать одно и то же. Сейчас это держится только на том, что обе строки написаны одинаково; вернуть здесь захардкоженный текст — и ни один тест не упадёт.
- **Evidence:**
  ```ts
  text: this.templates.render(
    'mail.likes',
    reminderValues(url, account.fullName),
  ),
  ```
- **Suggested fix:** Тест на `handleNotify`: с подменённым шаблоном `mail.likes` письмо из команды бота содержит именно его. Ещё лучше — проверить, что кнопка мониторинга и команда бота дают одинаковый текст на одинаковых входных данных.

---

## Hard Rules Violations

Нет. Типы строгие, `any` и `@ts-ignore` не появились, ошибки не глушатся (неизвестный код текста — исключение, а не пустая строка), тесты внутри фазы, документация обновлена (`docs/ROLES.md`, `STRUCTURE.md`, `MEMORY.md`).

---

## Minor Findings

- **M1** `backend/src/fund/fund-collection.service.ts:113` — `render('mail.fund', …)` вызывается **внутри цикла по получателям**: один и тот же текст собирается заново на каждого. Для сорока человек это сорок лишних проходов регуляркой; вынести за цикл — одна строка.
- **M2** `frontend/src/pages/mailings/ui/system-texts-tab.tsx:96` — сброс делает одно и то же дважды: `onSuccess` ставит `defaultBody` в черновик, и ключ строки (`code:custom`) в тот же момент пересоздаёт компонент с тем же значением. Одно из двух лишнее.
- **M3** `backend/src/mailings/template.ts:12` — регулярка с флагом `i` принимает `{ИМЯ}` как подстановку `ИМЯ`, и она будет отклонена как неизвестная. Сообщение об ошибке при этом не намекает на регистр, хотя причина именно в нём.

---

## Blast Radius Analysis

Изменение затрагивает **все** системные письма разом: восемь рассылок собирают текст через одну службу. Ошибка в ней означала бы не «одно письмо неправильное», а «все письма неправильные». Защита от этого — встроенные тексты, которые байт в байт совпадают с прежними константами, и 1040 прежних тестов, проверяющих их без правок. Единственная непроверенная точка — команда бота `/notify` (C1).

---

## Verdict Rationale

Ядро сделано аккуратно: пустая таблица означает прежнее поведение, подстановки объявлены рядом с текстом, опечатка и потеря обязательной подстановки отклоняются при сохранении. Но одна из девяти точек — та самая, ради которой в план вносили отдельную правку, — не подтверждена ни одним тестом.

---

## Next Action

**NEEDS_FIX** → ship-it закрывает C1 (M1–M3 заодно), затем review-code iteration 2.
