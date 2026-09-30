# Единый Mini App: КПД + задания + чаты (2026-09-29)

## Задача
Вместо двух Mini App (КПД — кнопка меню «Написать КПД», чат — команда `/chat`) — один:
кнопка меню «Открыть», главный экран из трёх пунктов, в КПД — история по месяцам, как «Мой КПД» на сайте.

## Telegram Mini Apps — что важно (core.telegram.org/bots/webapps, сверено 29.09.2026)
- `initData` пустой, если Mini App открыт **кнопкой reply-клавиатуры** (`KeyboardButton.web_app`).
  Заполнен у inline-кнопки, кнопки меню, direct link, main mini app.
  → `/day` отвечал reply-клавиатурой с `web_app`: такой запуск без подписи, и КПД открывался с ошибкой
  «откройте из бота». Все кнопки — только inline или меню.
- `start_param`/`startapp` есть только у direct link и main mini app, не у inline/меню → путь внутри
  приложения передаём query-параметром в самом URL кнопки (`?to=/tasks/12`).
- `BackButton` (show/hide/onClick/offClick) — навигация назад; `enableClosingConfirmation` — защита
  несохранённого текста от свайпа.

## Готовые решения
Новых зависимостей не нужно: SDK Telegram уже подключается скриптом, типы — `shared/lib/telegram-web-app.ts`,
роутинг — `react-router` `MemoryRouter` (как в чат-Mini App), подпись — `checkInitData` (свой, сверен с докой и aiogram).

## Что есть в проекте
- Вход по подписи с обменом на куку со scope — `chat/chat-app.*` (PR #5). Обобщается до scope `miniapp`.
- Свой КПД — `/kpd/me/*` (сайт), UI — `pages/activity/ui/my-kpd-tab.tsx`, `entities/kpd`.
- Задания — `entities/task`, `features/task-status`, `features/task-comments`.
- Публичные `/kpd/state`, `/kpd/report` + `InitDataGuard` становятся не нужны — удаляются.

## Решение
Одна точка входа `app.html` (`/app`), вход обменом `initData` на куку scope `miniapp`
(`POST /api/miniapp/session`), `@MiniAppScope()` открывает чат, свой КПД и чтение/статус/комментарии заданий.
Один `MINIAPP_URL` вместо `KPD_MINIAPP_URL` и `CHAT_MINIAPP_URL`.
