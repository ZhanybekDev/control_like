# Research — secondment (откомандирование)

**Timestamp:** 2026-09-06
**Task classification:** new-feature (доменная модель + правила по подсистемам)
**Research triggered:** yes

## Summary

Готовой библиотеки здесь нет и не нужно: задача — доменная модель внутри уже существующей
сущности `account`. Индустрия HR-систем моделирует это как пару «home unit» (место найма) и
«host unit» (место фактической работы) с датами начала и конца; текущее место вычисляется от даты,
а не проставляется джобом. Именно так и делаем.

## Current best practices (2026)

- **Home / host разделяются, а не подменяются.** Трудовые отношения остаются с родным
  подразделением, работа идёт в принимающем; система обязана знать оба, иначе после возврата не
  восстановить принадлежность.
- **Предопределённые даты начала и конца** — обязательная часть записи: по ним планируют возврат и
  шлют напоминания.
- **Эффективное значение считается от даты** (effective dating), а не переписывается по расписанию:
  ночной джоб, «возвращающий» сотрудника, — лишняя точка отказа, а забытый упавший джоб оставляет
  людей в чужом районе.

## Ready-made solutions

Не применимо: это не интеграция и не утилита, а поле предметной области. Ни одна HR-библиотека не
встраивается в существующую схему `account` дешевле, чем три колонки и одна чистая функция.

## Existing code in project

- `backend/src/accounts/entities/account.entity.ts:28` — `pssiName` с умолчанием
  «Центральный аппарат»; это и есть home unit.
- `backend/src/attendance/attendance.service.ts:150` — график смены берётся
  `schedules.effectiveFor(account.pssiName)`: опоздание и автозакрытие считаются по подразделению.
- `backend/src/attendance/attendance-schedule.service.ts:145,154` — напоминания о приходе и уходе
  отбирают людей по `account.pssiName`.
- `backend/src/attendance/attendance.service.ts:349` — ночное автозакрытие группирует смены по
  `account."pssiName"`.
- `backend/src/birthdays/birthday-notifications.service.ts:147` — поздравления уходят коллегам с тем
  же `pssiName`.
- `backend/src/mailings/mailing-recipients.service.ts:143` — аудитория рассылки фильтруется по
  `a."pssiName"`.
- `backend/src/attendance/activity.service.ts:258,337,386` — `pssiName` попадает в ленту КПД и
  месячную сводку.
- `frontend/src/features/filter-accounts/model/filters.ts:33,66,102` — фильтр «Район» на странице
  «Пользователи» сравнивает `account.pssiName`.
- `frontend/src/entities/account/lib/birthdays.ts:104` — календарь показывает только своё ПССИ.
- `backend/src/attendance/entities/shift-schedule.entity.ts:18` — график привязан к строке названия
  подразделения (picklist, не внешний ключ): переименование не каскадит.

## Recommendation

**Подход:** три колонки на `account` (`secondedTo`, `secondedFrom`, `secondedUntil`) плюс одна
чистая функция «фактическое подразделение на дату», через которую проходят все шесть мест выше.
Отдельная таблица истории не заводится: она добавила бы JOIN в каждый из этих запросов, а истории
командировок никто не просил.

**Почему:** «фактическое место» нужно шести подсистемам, и единственный способ не разойтись —
считать его в одном месте. Дата окончания делает возврат автоматическим без ночного джоба.

**Не делаем:** таблицу истории назначений, согласование командировки, уведомления о скором
возврате — ни одно из этого не требовалось, а каждое тянет свой экран.

## Sources

- https://www.centuroglobal.com/articles/what-is-secondment/
- https://humaans.io/hr-glossary/secondment
- https://hr.wisc.edu/hr-guides/for-hr-professionals/temporary-change-in-responsibilities/
