# Research: чат кабинетов (2026-09-28)

## Задача
Чат между парами кабинетов с медиа до 200 МБ, задачи карточкой в треде, центр
уведомлений, Web Push, Telegram-дайджест, отдельный Mini App. Фронт — перенос из
`PetProjects/axon/ui/web` (Next 16 + Base UI) на FSD + radix/shadcn этого проекта.

## Решения и версии (проверено `npm view`, 2026-09-28)
| Что | Выбор | Почему |
|---|---|---|
| Realtime | `socket.io` 4.8.4 + `@nestjs/websockets` / `@nestjs/platform-socket.io` **11.1.24** (ровно версия `@nestjs/core` в проекте) | Проект на Nest 11 (`@nestjs/core ^11`); ветка 12.x уже вышла, но требует Nest 12 — мажорное обновление фреймворка не входит в задачу. |
| Адаптер | in-memory (`IoAdapter`), обёртка `ChatIoAdapter` | Один инстанс, масштабирования нет. Redis-адаптер подключается в одном месте. |
| Клиент | `socket.io-client` 4.8.4 | Переподключение, ack, fallback на polling за Cloudflare. |
| Хранилище | MinIO + `@aws-sdk/client-s3` 3.x (`forcePathStyle: true`) | S3 multipart: части ≥ 5 МБ (кроме последней), до 10 000 частей. ETag частей не храним — `ListParts` при `complete`. |
| Загрузка | чанки по 10 МБ через бэкенд | Cloudflare Tunnel режет тело запроса на ~100 МБ; MinIO не публикуется наружу. |
| Картинки | `sharp` 0.35 (prebuilt libvips, Node ≥ 20.9) | Превью 480px webp, EXIF-rotate. HEIC prebuilt не декодирует — конвертируем на клиенте уже подключённым `heic2any`. |
| Видео/голос | системный `ffmpeg`/`ffprobe` через `child_process.spawn` | `fluent-ffmpeg` помечен deprecated в npm (2025) — обёртка не нужна. H.264 + AAC + `+faststart`; уже совместимые mp4/mov только ремуксятся. |
| Web Push | `web-push` 3.6.7 | Де-факто стандарт (RFC 8030/8291/8292), протокол стабилен; альтернативы (`@mmmike/web-push`) моложе и без выигрыша для Node. |
| События домена | `@nestjs/event-emitter` 3.x (peer Nest 10/11) | Развязывает tasks/accounts ↔ chat без циклических импортов модулей. |
| Виртуализация | `@tanstack/react-virtual` 3.14 | Та же, что в axon. |

## Подводные камни
- Inline-кнопка `web_app` работает только в личном чате с ботом и только с HTTPS-адресом; с июля 2026 методы Mini App разрешены лишь с исходного домена.
- Кнопка меню у бота одна на чат (занята КПД) — Mini App чата открывается inline-кнопками и командой `/chat`.
- Раздача пользовательских файлов с того же origin: SVG/HTML — только `attachment` + `nosniff`, иначе XSS.
- Web Push требует показывать уведомление на каждый push (userVisibleOnly) — решение «тост или push» принимает сервер по присутствию, а не service worker.
- socket.io за nginx: `Upgrade`/`Connection` заголовки и длинный `proxy_read_timeout`.

## Существующий код
- Авторизация сокета — тот же JWT из cookie `access_token`, что и `JwtStrategy` (`auth/strategies/jwt.strategy.ts`).
- Связь логин ↔ карточка — `common/login-username.ts`.
- ЛС в Telegram — `TELEGRAM_SENDER` (`telegram/telegram-sender.*`), initData — `kpd/init-data.util.ts`.
- Тосты — `shared/ui/toast`, sheet/dialog/tabs/popover — `shared/ui`.

## Источники
- https://docs.nestjs.com/websockets/adapter
- https://core.telegram.org/bots/api (InlineKeyboardButton.web_app), https://core.telegram.org/bots/webapps
- https://github.com/web-push-libs/web-push
