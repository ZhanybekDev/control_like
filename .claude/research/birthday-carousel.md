# Research — birthday-carousel

**Timestamp:** 2026-08-24
**Task classification:** new-feature (UI)
**Research triggered:** yes

## Summary

Карусель дней рождения делается **без новой зависимости**: горизонтальная лента с
`scroll-snap` плюс CSS scroll-driven анимация (`animation-timeline: view(inline)`) для
подсветки центральной карточки. Библиотека каруселей (Embla/Swiper) дала бы drag-инерцию,
но эффект «центральная крупнее» в них всё равно обходной, а в jsdom они не тестируются.

## Current best practices (2026)

- Scroll-driven animations поддержаны во всех основных движках: Chrome/Edge 115+, Firefox 132+,
  **Safari 26** (сентябрь 2025, доработки в 26.4/26.5) — ~84% глобально к середине 2026.
  Рекомендуемый способ подключения — `@supports (animation-timeline: view())`.
- Нативный скролл со `scroll-snap-align: center` даёт свайп, трекпад, колесо и клавиатуру
  бесплатно — то, ради чего обычно и тянут библиотеку.
- Coverflow-эффекты (scale/opacity по расстоянию от центра) в 2026 делают именно на
  view-timeline, а не на JS-математике по scroll-событиям.

## Ready-made solutions

### Embla Carousel (`embla-carousel-react`)
- **Плюсы:** drag с инерцией, loop, плагины, база для shadcn/ui carousel.
- **Минусы:** сам ставит inline-`transform` на контейнер и слайды — свои трансформы
  конфликтуют, scale приходится вешать на обёртки внутри слайда или считать `tweenFactor`
  вручную (официальный ответ мейнтейнера в discussion #978). В jsdom не измеряет размеры,
  поэтому тесты карусели вырождаются в проверку разметки.
- **Fit:** medium.

### Swiper (`swiper/react`, effect-coverflow)
- **Плюсы:** готовый coverflow из коробки.
- **Минусы:** крупная зависимость ради одного экрана, свой CSS-мир поверх Tailwind.
- **Fit:** low.

### Нативный scroll-snap + view-timeline
- **Плюсы:** ноль зависимостей, вся нативная механика скролла, деградирует в обычную
  прокручиваемую ленту там, где timeline не поддержан; тестируемо (разметка + вызовы
  scrollBy/scrollIntoView).
- **Минусы:** нет drag мышью на десктопе (трекпад и колесо работают), нет инерции.
  Закрывается стрелками «влево/вправо».
- **Fit:** high.

## Common pitfalls

- Крайние карточки не встают в центр без `padding-inline: calc(50% - <ширина карточки>/2)`.
- `new Date('1990-06-15')` — UTC-полночь, западнее UTC даёт предыдущий день. В проекте уже
  решено разбором через `split` в `entities/account/lib/birthdays.ts` — переиспользуем.
- 29 февраля в невисокосный год — в проекте уже сдвигается на 28-е.
- Декабрьский край: январские дни рождения без годового цикла показались бы как «330 дней
  назад» вместо «через 20 дней».
- Анимацию нужно глушить под `prefers-reduced-motion`.

## Existing code in project

- `entities/account/lib/birthdays.ts` — `usableBirthDate` (скоуп ПССИ + активность + валидность),
  `todayInAppZone`, `displayDay` (29 февраля), `compareAccounts`, `toUtcDays`. Нужна одна новая
  функция поверх них — лента вокруг сегодняшнего дня.
- `features/account-details` — `AccountDetailsDialog`, уже открывается кликом из календаря.
- `shared/ui/user-avatar.tsx`, `entities/account` `AccountAvatar` — аватары готовы.

## Recommendation

**Подход:** свой виджет `widgets/birthday-carousel` на нативном scroll-snap + `view(inline)`;
данные — новая чистая функция `birthdayTimeline` в существующем `birthdays.ts`.

**Почему:** вся механика скролла нативная, ноль новых зависимостей, эффект «центральная
крупнее» — три строки CSS вместо обходных путей вокруг чужого движка анимации.

**Не делаем:** Embla/Swiper — их главная ценность (drag-инерция) не окупает конфликта с
собственными трансформами и потери тестируемости.

## Sources

- https://webkit.org/blog/17101/a-guide-to-scroll-driven-animations-with-just-css/
- https://addyosmani.com/blog/coverflow/
- https://github.com/davidjerleke/embla-carousel/discussions/978
- https://www.embla-carousel.com/docs/guides/how-embla-carousel-works
