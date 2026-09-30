# Лента чата: виртуализация и подгрузка прошлого (2026-09-29)

## Задача

Тред в тысячи сообщений: грузить страницами, держать в DOM только видимое, подгрузка прошлого сверху
не должна сдвигать экран. Владелец предложил shadcn `message` / `message-scroller` / `input-group`.

## Замер до правок

Тред каб. 1 ↔ каб. 3, 3000 сообщений разной длины. `@tanstack/react-virtual` 3.14:
DOM 13–27 строк, прод-сборка 60 fps. Дефект: каждая подгрузка — сдвиг 32 px (спиннер в потоке ленты)
и 1 кадр без строки под глазами (поправка `scrollTop` в layout-эффекте раньше, чем виртуализатор
перерисовал диапазон; `useFlushSync: false`).

## Кандидаты

| Решение | Версия | Плюсы | Минусы |
|---|---|---|---|
| shadcn `message-scroller` (`@shadcn/react` 0.3.1, 08.2026) | 0.3.x | прилипание к низу, `preserveScrollOnPrepend`, кнопка «вниз», видимость | **не виртуализирует**: все узлы в DOM, только `content-visibility: auto`; заточен под AI-чат; 0.x |
| `virtua` | 0.52.8 (28.09.2026) | `shift` для подгрузки сверху, iOS WebKit учтён, меряет сама, ~3 КБ | 0.x API; прилипание к низу — своими руками (пример чата в репо) |
| `react-virtuoso` | 4.18.15 | `firstItemIndex`, `followOutput` | готовый чат (`VirtuosoMessageList`) платный; тяжелее |
| починить `@tanstack/react-virtual` | 3.14.13 | уже в проекте | подгрузку сверху библиотека не держит — это и был бы свой велосипед |

shadcn `message` / `bubble` — только разметка со стилями; пользы для ленты нет, пузыри оставлены.
`input-group` — взят для поля ввода.

## Решение

`virtua` `Virtualizer` в своём контейнере прокрутки (`scrollRef`), по примеру
`stories/react/advanced/Chat.stories.tsx`: `shift` на рендер подгрузки прошлого, `overflow-anchor: none`,
распорка `flex-grow` прижимает короткий тред к низу. Своё: «у низа» по DOM, скрытый первый показ до
устойчивой высоты, `ResizeObserver` держит низ, центровка перехода к сообщению до устойчивого места.

## После

Тот же тред: подгрузка 0 px / 0 кадров (встроенный браузер и headless Chromium), DOM 11–16 строк,
открытие ровно внизу, переход к #2150 через 17 страниц — по центру ±1 px.

## Ловушки

- Встроенный браузер в фоне: 0 кадров, `ResizeObserver` молчит — `virtua` держит строки
  `visibility: hidden`. Проверять в видимой вкладке или headless.
- TanStack Query не отменяет первую загрузку без данных (`cancelRefetch` только при данных) —
  сообщение сокета во время неё дописывается после загрузки через `QueryCache.subscribe`.
- CLI shadcn 4.21 в этом репо кладёт файлы в `frontend/@/…` и ставит npm-пакет `cn` из
  `dependencies` реестра — переносить руками, `cn` удалять.

## Источники

- https://github.com/inokawa/virtua (README: сравнение, reverse scroll, iOS)
- https://raw.githubusercontent.com/inokawa/virtua/main/stories/react/advanced/Chat.stories.tsx
- https://ui.shadcn.com/r/styles/radix-nova/message-scroller.json, `@shadcn/react/message-scroller` 0.3.1 (исходник)
- https://ui.shadcn.com/r/styles/radix-nova/input-group.json

# Плеер видео: раскладка панели (2026-09-29)

Своя панель на `media-chrome/react` ломалась в узком вертикальном видео (кнопки друг на друге):
прятала элементы по ширине окна, а не плеера. Кандидаты:

| Решение | Версия | Вывод |
|---|---|---|
| player.style `@player.style/minimal` | 0.2.1 (12.2025), media-chrome ~4.19 | **взят**: официальная тема Mux, панель по брейкпоинтам самого плеера, компактная раскладка < 384 px |
| player.style microvideo / instaplay | 0.x | microvideo ставит все кнопки в центр — хуже в узком пузыре; instaplay — под соцсети, без перемотки |
| Video.js 10 (`@videojs/react`) | 10.0.0-rc.4 | только RC — не для прода |
| свои брейкпоинты media-chrome (`media-controller[breakpointsm]`) | 4.19.3 | тот же механизм, что в теме, но раскладку пришлось бы рисовать самим |

Источник: https://github.com/muxinc/player.style (themes/minimal/template.html).
