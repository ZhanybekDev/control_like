# Research — birthday-telegram-notifications

**Timestamp:** 2026-07-31
**Task classification:** new-feature + add-library (планировщик)
**Research triggered:** yes

> **Инструменты.** Exa MCP и Context7 MCP в сессии не подключены — использован
> документированный fallback `WebSearch` (`.claude/rules/mcp-search.md`).

## Summary

Ежедневная рассылка требует планировщика, которого в проекте не было. Штатное
решение экосистемы — `@nestjs/schedule`: актуальная версия **6.1.3**,
совместима с NestJS 11 (в проекте `@nestjs/core ^11.0.1`), построена на пакете
`cron`, декоратор `@Cron` принимает `timeZone` — то есть бишкекское время
задаётся конфигурацией, без ручной арифметики. Своей отправки писать не нужно:
`TelegramSenderService.sendReminders()` уже существует и используется
мониторингом и заявками.

## Ready-made solutions

### `@nestjs/schedule` 6.1.3 — **выбрано**
- Официальный пакет NestJS, обновляется вместе с ядром (Nest 11.1.28, июль 2026).
- `@Cron(expr, { timeZone })` — таймзона из коробки.
- Регистрируется одной строкой `ScheduleModule.forRoot()`.
- **Fit: high.**

### Внешний cron, дёргающий HTTP-эндпоинт
- Ноль зависимостей, но расписание уезжает из приложения и может тихо
  перестать выполняться; в Docker-деплое проекта пришлось бы держать отдельный
  контейнер или host-cron.
- **Fit: medium.** Отклонено — расписание должно жить с кодом.

### `nest-schedule` (сторонний)
- Старее, не официальный, ценности поверх `@nestjs/schedule` не даёт.
- **Fit: low.**

## Existing code in project (переиспользовано, не написано заново)

- `src/telegram/telegram-sender.ts` — интерфейс `TelegramSender` + токен
  `TELEGRAM_SENDER`; зависимость берётся через `@Inject(TELEGRAM_SENDER)`, а не
  от класса, поэтому сервис тестируется без grammY.
- `src/telegram/telegram-sender.service.ts` — `sendReminders()` уже шлёт ЛС
  пачкой с задержкой 50 мс (ниже лимита Telegram ~30 msg/s) и считает
  sent/failed. Своего throttling писать не нужно.
- `src/settings/settings.service.ts` — key/value поверх `app_setting` с
  кэшем в памяти. Используется как отметка «за какой день уже разослано»,
  поэтому **новая таблица и миграция не нужны**.
- `src/common/birth-date.constants.ts` — `BIRTH_DATE_REGEX`, тот же, что на
  фронте.

## Common pitfalls (учтены в коде)

1. **День считается по UTC.** Рассылка в 09:00 по бишкекскому времени — это
   03:00 UTC; если брать календарный день из UTC-даты, поздравления за 1-е
   число уйдут 31-го. → `todayInZone(now, 'Asia/Bishkek')`.
2. **`new Date('1990-06-15')` = UTC-полночь**, западнее UTC даёт предыдущий
   день. → разбор через `split('-')`, как и на фронтенде.
3. **Повторная отправка при рестарте.** Контейнер, поднявшийся в 09:0x, снова
   попадёт в окно крона. → отметка даты последней рассылки в `app_setting`,
   ставится и в дни без именинников.
4. **29 февраля.** Без правила такой сотрудник остаётся без поздравления три
   года из четырёх. → в невисокосный год отмечается 28-го, тем же правилом,
   что и в календаре на фронтенде.

## Ограничение данных (не техническое)

ЛС можно отправить только тому, кто нажал `/start` у бота — у аккаунта должен
быть `telegramChatId`. На локальной БД он заполнен у **1 из 40** активных
сотрудников. Пока сотрудники не запустят бота, рассылка будет доходить почти ни
до кого; сам код при этом работает штатно и просто не находит получателей.

## Recommendation

Установить `@nestjs/schedule@^6.1.3`, зарегистрировать `ScheduleModule.forRoot()`,
вынести рассылку в отдельный `BirthdaysModule`; отправку, хранение отметки и
разбор дат переиспользовать из существующего кода. Ничего своего для очередей,
throttling и key/value не писать.

## Sources

- https://www.npmjs.com/package/@nestjs/schedule
- https://docs.nestjs.com/techniques/task-scheduling
- https://github.com/nestjs/schedule/releases
- https://github.com/nestjs/schedule/blob/master/lib/decorators/cron.decorator.ts
- https://oneuptime.com/blog/post/2026-02-02-nestjs-task-scheduling/view
