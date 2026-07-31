# Research — birthday-calendar

**Timestamp:** 2026-07-31
**Task classification:** new-feature (новая страница UI)
**Research triggered:** yes

> **Инструменты.** Exa MCP и Context7 MCP в этой сессии не подключены — доступен только
> `WebSearch`. Research выполнен на документированном fallback
> (`.claude/rules/mcp-search.md`: «WebSearch — fallback, если Exa недоступен»).
> Версии библиотек ниже взяты из результатов поиска, а не подтверждены через Context7.

## Summary

Готовые календарные библиотеки делятся на два класса, и **ни один не подходит** под эту
задачу: date-picker'ы (`react-day-picker`, на котором построен shadcn Calendar) решают
задачу *выбора даты*, а не отображения событий в ячейках; event-календари
(`FullCalendar`, `react-big-calendar`) рассчитаны на расписание с временем суток и тащат
собственный CSS, конфликтующий с Tailwind v4 + токенами shadcn. Рекомендация — считать
сетку на нативном `Date`, как и заложено в спеке. Главная находка research'а не про
выбор библиотеки, а про **баг-класс парсинга date-only строк** (раздел Pitfalls) — он
обязателен к учёту в реализации.

## Current best practices (2026)

- Календарные даты (день рождения, срок) хранить и обрабатывать как **plain date string**,
  а не как instant. В проекте это уже так: `Account.birthDate` — `varchar` `YYYY-MM-DD`.
- Для повторяющихся событий вычисления вести в **named IANA time zone**, не в UTC-смещении.
  В проекте есть `APP_TIME_ZONE = 'Asia/Bishkek'` (`frontend/src/shared/lib/datetime.ts`).
- `Temporal` — будущий штатный API для таких задач, но на 2026 в браузерах ещё не
  повсеместен; для date-only арифметики достаточно строкового разбора.

## Ready-made solutions

### Candidate 1: react-day-picker v9 (+ shadcn Calendar)
- **Maintenance:** активная, основа shadcn/ui Calendar; headless, zero-dependency, TS-native, WCAG 2.1 AA.
- **Fit for our case:** **low**
- **Почему нет:** это *date picker* — его модель построена вокруг выбора дня (single/multiple/range).
  Нам выбор не нужен вообще; нужны произвольные чипы людей внутри ячейки дня. Это делается только
  через полную подмену компонента `Day`, то есть библиотека используется как пустой каркас.
  Вид «Год» (12 мини-месяцев со счётчиками) в его модель не укладывается вовсе.
  Плюс тянет `date-fns` как зависимость для форматирования.

### Candidate 2: FullCalendar
- **Maintenance:** активная, plugin-based, минимизирует бандл через модули.
- **Fit for our case:** **low**
- **Почему нет:** платформа для расписаний с временем суток. У нас ~3 all-day события в месяц.
  Собственная система стилей плохо ложится на Tailwind v4 + shadcn-токены; часть возможностей
  под премиум-лицензией.

### Candidate 3: react-big-calendar
- **Maintenance:** активная, React-idiomatic, render props для кастомного рендера событий.
- **Fit for our case:** **low**
- **Почему нет:** по отзывам — крутая кривая обучения и сложные SASS-файлы; в проекте нет
  SASS-пайплайна (Tailwind v4 через `@tailwindcss/vite`). Тоже ориентирован на расписание.

### Candidate 4: нативный `Date` + собственная сетка
- **Fit for our case:** **high**
- Сетка месяца — арифметика на `Date.UTC` и `getUTCDay()`, порядка 40 строк.
  Ноль новых зависимостей, полный контроль над содержимым ячейки, единый стиль с остальным UI.

## Common pitfalls

1. **`new Date("1990-06-15")` парсится как UTC-полночь.** У пользователя западнее UTC
   `.getDate()` вернёт **14**, и день рождения уедет на сутки назад. Это самый
   распространённый баг именно в календарях дней рождения.
   → Разбирать date-only строку **только** через `split('-')`, никогда не через
   конструктор `Date`. В проекте уже есть эталон: `formatBirthDate()`
   (`frontend/src/shared/lib/birth-date.ts`) делает ровно так.
2. **«Сегодня» через `new Date().getDate()`** берёт календарный день в зоне *браузера*,
   а не приложения. Для пользователя вне Бишкека подсветится не тот день.
   → Получать сегодняшнюю дату в `APP_TIME_ZONE` через `Intl.DateTimeFormat` с
   `timeZone`, затем работать уже с числами.
3. **Переполнение несуществующих дат.** `new Date(2026, 1, 29)` молча даёт 1 марта —
   JS не выдаёт ошибку, а «нормализует». Для 29 февраля правило должно быть задано
   явно (в спеке: показывать 28 февраля в невисокосный год), а не отдано на откуп `Date`.
4. **Смешение локальных и UTC-геттеров** (`getDate()` против `getUTCDate()`) в одной
   функции — источник плавающих off-by-one. → Внутри модуля расчёта использовать
   единообразно UTC-геттеры.

## Existing code in project

- `frontend/src/shared/lib/birth-date.ts` — `BIRTH_DATE_REGEX`, `isValidBirthDate`,
  `formatBirthDate` (эталон безопасного разбора через `split`). Переиспользуется.
- `frontend/src/shared/lib/datetime.ts` — `APP_TIME_ZONE = 'Asia/Bishkek'`. Переиспользуется.
- `frontend/src/entities/account/model/queries.ts` — `useAccounts()`, `useMyAccount()`.
  Отдельный хук не нужен.
- `frontend/src/entities/account/ui/account-avatar.tsx` — `AccountAvatar`, грузит фото
  авторизованным `fetch`. **Одна сетевая загрузка на аватар** → в виде «Год» аватары не
  рендерим (только точки и счётчики), в месяце их ~3.
- `frontend/src/features/account-details` — `AccountDetailsDialog`, готовый диалог подробностей.
- `frontend/src/shared/ui` — `Tabs/TabsList/TabsTrigger` (готовый переключатель «Месяц │ Год»),
  `Card`, `Skeleton`, `Badge`, `Button`, `Tooltip`. Свой переключатель писать не нужно.

## Recommendation

**Подход:** написать расчёт на нативном `Date` + переиспользовать существующие
компоненты и хелперы проекта. Новые зависимости не добавлять.

**Почему:** доступные библиотеки решают соседние задачи (выбор даты / расписание со
временем), а не «события в ячейках месяца + обзор года». Любая из них потребовала бы
подменить рендер ячейки целиком, добавив при этом зависимость и чужой CSS в проект,
где UI-слой уже унифицирован на Tailwind v4 + shadcn. Сетка месяца — задача на ~40 строк.

**Не делаем:** `react-day-picker` / shadcn Calendar, `FullCalendar`, `react-big-calendar`,
`date-fns` — обоснование по каждому выше.

## Sources

- https://daypicker.dev/docs/grid-and-months
- https://ui.shadcn.com/docs/components/base/calendar
- https://www.builder.io/blog/best-react-calendar-component-ai
- https://bryntum.com/blog/react-fullcalendar-vs-big-calendar/
- https://npm-compare.com/fullcalendar,react-big-calendar,vue-cal
- https://medium.com/@talipi/stop-using-javascripts-date-object-for-date-only-values-820e7fe8a14d
- https://crosscheck.cloud/blogs/handling-dates-and-timezones-javascript/
- https://www.vatsalpandya.com/blog/javascript-utc-date-horrors
