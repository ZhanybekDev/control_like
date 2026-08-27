# Code Review — custom-mailings (iteration 1)

**Timestamp:** 2026-08-27 22:55:00
**Verdict:** `NEEDS_FIX`
**Iteration:** 1 of max 2
**Files reviewed:** 18 (коммит 948d9a2)
**Lines changed:** +1663 / −29
**Blocking findings:** 0
**Critical findings:** 2
**Minor findings:** 3
**Hard Rules violations:** 0

---

## Files Reviewed

| File | Читал целиком / импортёров |
|---|---|
| `backend/src/mailings/custom-mailing.service.ts` | ✅ + оба вызывающих (контроллер, крон) |
| `backend/src/mailings/custom-mailing.controller.ts` | ✅ + `auth/decorators`, `permissions.spec` |
| `backend/src/mailings/custom-mailing.scheduler.ts` | ✅ |
| `backend/src/mailings/entities/custom-mailing.entity.ts` + миграция | ✅ сверены поле в поле |
| `backend/src/mailings/mailing-recipients.service.ts` | ✅ + 5 потребителей системных рассылок |
| `backend/src/telegram/telegram-sender.service.ts` | ✅ + все вызывающие `sendReminders` |
| `backend/src/common/time.constants.ts` | ✅ |
| `backend/src/auth/permissions.ts`, `app.module.ts` | ✅ |
| `frontend/src/entities/mailing/*`, `features/compose-mailing/*`, `pages/mailings/*` | ✅ |
| `router-provider.tsx`, `sidebar-content.tsx` | ✅ |

---

## Findings by Dimension

### D1. Correctness / D6. Failure Mode
**C1** и **C2** — см. ниже.

### D2. Integration
Чисто. Сущность и миграция сходятся поле в поле; `text[]` объявлен массивом и в той, и в другой; форма шлёт `scheduledDate`/`scheduledTime`, DTO их принимает, момент собирает сервис. Права `mailings.view` и `mailings.manage` оба стоят на маршрутах — страж каталога это требует.

### D10. Security
Чисто. SQL параметризован (`$1::text[]`, `$2::text[]`), интерполируются только константные условия. Отключённые логины и неактивные аккаунты исключены. Чтение под правом, изменения — под вторым.

### D11. Test Coverage
Ключевые пути покрыты (23 теста), гонка и `retry_after` проверены на заведомо сломанном коде. Пробел — **C2**: состояние `sending` после падения процесса не покрыто ничем.

### D12. Maintainability
**M1**–**M3** — см. ниже.

---

## Critical Findings

### C1. Провал записи ПОСЛЕ успешной отправки приводит к повторной рассылке всей компании

- **Dimension:** 1 (Correctness) / 6 (Blast Radius)
- **Severity:** Critical
- **Where:** `backend/src/mailings/custom-mailing.service.ts:212-245`
- **Problem:** `try` накрывает и отправку, и запись результата. Если `sendReminders` отработал, а `finish` упал (отказ записи в базу), `catch` возвращает статус в `scheduled` — и крон отправит то же письмо всем ещё раз через минуту. Это ровно тот отказ, ради которого делался атомарный захват строки: «повторный тик и параллельная кнопка не дают второй отправки».
- **Evidence:**
  ```ts
  try {
    const { sent, failed } = await this.sender.sendReminders(...);
    return this.finish(mailing, audience.length, reachable.length, sent, failed);
  } catch (error) {
    await this.mailings.update(mailing.id, {
      status: mailing.scheduledAt === null ? 'draft' : 'scheduled',
    });
    throw error;
  }
  ```
- **Suggested fix:** Разделить два случая. Возврат статуса допустим только если отправка ещё не начиналась; если сообщения уже ушли, а записать итог не удалось — оставить строку в `sending`, залогировать громко и не возвращать в очередь. Лучше застрявшая строка, которую видно, чем письмо, ушедшее всей компании дважды. Тест: «упавшая запись итога после успешной отправки не возвращает рассылку в очередь».

### C2. Из статуса `sending` нет выхода — ни кодом, ни руками

- **Dimension:** 6 (Failure Mode / Blast Radius)
- **Severity:** Critical
- **Where:** `custom-mailing.service.ts:61,114,133,161,379`
- **Problem:** `sending` не попадает ни в один путь: `EDITABLE` его не содержит, `cancel` требует `scheduled`, крон ищет только `scheduled`. Если процесс умрёт во время отправки — а контейнер пересобирается каждым `./deploy.sh` — строка останется в `sending` навсегда. Кнопки на странице для неё рисуются (условие `status !== 'sent'`), но сервер отвечает на них сообщениями «уже отправлена» и «отправленная остаётся историей» — оба неправды, и починить нечем.
- **Evidence:**
  ```ts
  const EDITABLE: CustomMailingStatus[] = ['draft', 'scheduled'];
  if (mailing.status !== 'scheduled') throw new ConflictException('Отменить можно только запланированную рассылку');
  where: { status: 'scheduled', scheduledAt: LessThanOrEqual(now) },
  ```
- **Suggested fix:** При старте модуля найти строки в `sending`, залогировать и вернуть их в `draft` — автоматически дослать нельзя, потому что неизвестно, сколько успело уйти; решение за администратором. Тест: «зависшая при перезапуске рассылка возвращается в черновики и видна».

---

## Hard Rules Violations

Нет. Проверено против `CLAUDE.md` и пяти файлов `.claude/rules/`: типы строгие (ни `any`, ни `@ts-ignore`), ошибки не глушатся, «бот не настроен» и «получателей нет» отвечают явно, тесты внутри фазы, research приложен, эстимация в часах.

---

## Minor Findings

- **M1** `frontend/src/pages/mailings/ui/mailings-page.tsx:55` — `describeAudience` печатает **коды** ролей (`hr`, `user`), а администратор выбирал «Кадровик» и «Сотрудник». Названия есть в `useRoles()`.
- **M2** `mailings-page.tsx:206` — «Удалить» срабатывает сразу, без подтверждения. Удаляются только черновики и запланированные, но текст рассылки человек писал руками.
- **M3** `mailings-page.tsx:169` — тело рассылки печатается целиком: четыре тысячи символов растянут список. Уместно свернуть до нескольких строк.

---

## Blast Radius Analysis

C1 бьёт по всей компании: повторная отправка одного и того же письма всем сотрудникам — то, что видно сразу и объяснять придётся людям, а не логам. C2 тише: одна рассылка застревает и перестаёт поддаваться управлению, причём сообщения об ошибке вводят в заблуждение. Остальное — косметика страницы. Системные рассылки затронуты только правкой отправителя (`retry_after`), и она в нужную сторону: 429 больше не считается потерей.

---

## Verdict Rationale

Ядро сделано верно: захват строки, догон после простоя, изоляция сбоя одной рассылки, перевод времени по зоне приложения — всё покрыто тестами и проверено на сломанном коде. Но два пути отказа ведут ровно к тем последствиям, которые задача обещала исключить: двойная отправка и неуправляемая строка.

---

## Next Action

**NEEDS_FIX** → ship-it закрывает C1 и C2 (M1–M3 по желанию), затем review-code iteration 2.
