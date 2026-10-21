# Telegram → Web Push
Дата проверки: 2026-10-20

Используем существующие web-push 3.6.7, PushSubscription, Service Worker, VAPID, cookie JWT.
Новых библиотек, таблиц доставки и Redis не требуется.
Exa/Context7 в сессии недоступны; проверена первичная документация MDN/W3C/Telegram и npm registry.

- Cookie HttpOnly нельзя читать из SW, но same-origin fetch отправляет её и без открытой страницы
- JWT проверяется сервером; при 401/смене владельца/сетевом отказе личное содержимое не показывать
- Старый worker должен получать нейтральный верхний уровень payload, новый — проверять личную вложенную часть
- Сохранить endpoint, ключи и VAPID при миграции; notifications_enabled backfill через EXISTS
- Telegram 400/403/429 — определённый отказ, сетевой сбой/5xx — неопределённый; без автоматического дубля
- Прямой Web Push в NotificationsService должен учитывать Telegram и отдельную доставку назначенного задания

Источники:
- https://developer.mozilla.org/en-US/docs/Web/API/Request/credentials
- https://developer.mozilla.org/en-US/docs/Web/API/Push_API
- https://developer.mozilla.org/en-US/docs/Web/API/Notification/requestPermission_static
- https://www.w3.org/TR/service-workers/
- https://core.telegram.org/bots/api#responseparameters
- https://github.com/web-push-libs/web-push
