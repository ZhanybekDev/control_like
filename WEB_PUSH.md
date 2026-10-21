# Telegram → Web Push

Браузерный Push дополняет Telegram. Если Telegram подключён, отправка идёт в него; браузер получает событие только при отсутствии Telegram или определённом отказе доставки. При неизвестном исходе запроса второй канал не запускается.

## Релиз 2026-10-21

Выпущен `v0.1.0`: [PR #6](https://github.com/ZhanybekDev/control_like/pull/6), merge `0324aad`.
[Штатный deploy](https://github.com/ZhanybekDev/control_like/actions/runs/39540123318) и CI тега завершились успешно.
Production Chrome: health=200, ПИН/пароль без pageerror, новые личные API=401 без сессии,
bundle содержит /messages/:id и /posts/:id; SHA worker совпадает с релизом, новый worker установлен
и содержит проверки аккаунта. Cloudflare отдаёт max-age=14400; обновление worker проверено фактически.
Авторизованные cookie/закрытая вкладка/доставка через провайдера проверены на локальном HTTPS,
в production выполнен smoke без входа в реальный аккаунт сотрудника.

## Настройка и обновление

Используются существующие `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `TELEGRAM_BOT_TOKEN`, `CHAT_TG_DIGEST_DELAY_MIN`. Новых переменных, зависимостей и таблиц нет.

1. Сохранить текущие VAPID-ключи. Их замена не требуется и нарушила бы существующие подписки.
2. При обычном разрешённом обновлении backend применить `1792440000000-AddPushAccountState`. В проекте миграции выполняются при старте контейнера.
3. Обновить frontend вместе с `/sw.js`; существующий nginx уже отдаёт worker с `Cache-Control: no-cache`.
4. Проверять сайт по HTTPS на его фактическом origin. API доступен через тот же origin по `/api`; `FRONTEND_ORIGIN` не используется для определения владельца Push.

Миграция сохраняет endpoint, ключи, id и владельцев всех подписок. `user.notifications_enabled` заполняется через EXISTS по существующим строкам. Поле `push_subscription.browserBinding` сначала NULL; оно заполняется при авторизованной синхронизации без unsubscribe/subscribe у провайдера.

Для отката миграции `down` удаляет только новые поля и индекс, сохраняя подписки. Старый worker понимает только нейтральные верхние поля нового payload. Откат frontend/backend надо выполнять согласованно, чтобы старый backend не возобновил отправку личного текста без проверки worker. До возврата старого backend необходимо учесть строки `notification.kind = 'external_message'`: старый код не исключает их из колокольчика. Откат схемы сам эти сообщения не удаляет.

## Состояние и безопасность

- `notifications_enabled` — агрегат всех зарегистрированных подписок аккаунта, не состояние открытого браузера. Одна оставшаяся подписка сохраняет true.
- Регистрация, перенос, отписка, выход и удаление 404/410 пересчитывают флаг одной транзакцией. Короткий advisory lock сериализует изменения подписок.
- Идентификатор браузера — HttpOnly-cookie `push_browser`; в БД хранится её SHA-256. При первой регистрации HMAC от endpoint с существующим JWT_SECRET обеспечивает одинаковую cookie для параллельных запросов одного endpoint при любом порядке ответов. Уже установленная cookie сохраняется. Она разрешает отзыв своей привязки даже после истечения JWT, но не даёт доступа к уведомлениям.
- Авторизованные POST subscriptions и unsubscribe принимают optional `expectedUserId`: устаревшая вкладка не может изменить подписку от лица прежнего аккаунта. Старые клиенты продолжают работать без этого поля.
- GET `/api/push/state` возвращает агрегат и состояние текущего браузера. Существующие три Push-маршрута сохранены.
- Выход отзывает привязку на сервере и очищает cookie. Ошибка БД логируется, но не удерживает пользователя в сессии.
- В Cache API хранятся только локальный владелец, epoch операций и предпочтение отключения, не JWT или содержимое сообщений. Web Locks синхронизируют показ с блокировкой/закрытием уведомлений, а мутации подписки — со сменой сессии. Критичная очистка не использует localStorage; показанные уведомления закрываются также при ошибке Cache API. Epoch, AbortSignal и userId проверяются после асинхронных операций.
- Личный текст показывается после same-origin GET `/api/auth/me` с действующей cookie и совпадения владельца до и после запроса. При 401, другом аккаунте, отсутствии локальной привязки, Web Locks или сети показывается только нейтральное «ССИ». По клику владелец проверяется снова; внешние ссылки запрещены.
- Совместимый payload содержит нейтральные верхние поля и вложенный персональный объект: старый worker продолжает показывать безопасное уведомление без потери подписки. Уже отправленные до обновления payload отозвать у провайдера невозможно.
- При 401 worker закрывает ранее показанные личные уведомления. Старый Push A при активном владельце B закрывает только уведомления A. Без выполняющегося кода браузера истечение cookie само по себе не может удалить ранее показанный баннер: очистка выполняется при следующей проверке worker/приложения, а также при явном logout/смене аккаунта.

## Поведение приложения

Колокольчик, группировка, счётчики, прочтение и события сокета сохранены. Рассылки не начинают создавать дополнительные строки колокольчика. У чатов сохранены задержка Telegram-дайджеста и отмена по существующим правилам присутствия. Ожидание/отмена дайджеста не считаются отказом Telegram.

Для одного события решение Telegram/Push принимается один раз. Подключение Telegram после выбора Push не добавляет это событие в дайджест. Ссылка Telegram и Push в дайджесте берётся из одной строки с максимальным id независимо от порядка выборки.

При тексте длиннее 400 символов полный текст сохраняется в существующей `notification` как `external_message`, без groupKey и без участия в колокольчике, его счётчиках и прочтении. Push ведёт на `/messages/:id`; GET `/api/notifications/messages/:id` читает только получатель по userId сессии (`Cache-Control: no-store`), без права `mailings.view`. Напоминания о лайках и комментариях ведут на `/posts/:id`: экран поста через существующий API чтения, без расширения `monitoring.view/manage`.

Ошибка Push одного адресата учитывается в failed и не прерывает остальных. CustomMailing сохраняет частичный итог со статусом sent и не повторяет доставленное на следующем тике. Ошибки до начала отправки по-прежнему видны вызывающему коду; сбой процесса или записи финального статуса не получил новой очереди или автоматического повтора.

Назначенное задание доставляется одним внешним маршрутом; общий центр не отправляет второй Push. У сбора на подарок текст и QR образуют одну попытку выбора канала: частичный успех Telegram не порождает браузерный дубль.

Сохранены расписания, шаблоны, подписки ролей mail.*, права, подразделения и Telegram-диалоги регистрации/паролей/КПД. Из выборок убирается только предварительное требование иметь Telegram там, где возможен Push.

Синхронизация выполняется после входа, возвращения во вкладку и восстановления сети. Запрет браузера повторно не запрашивается. Ручное выключение запоминается на уровне пользователя и браузера. Ожидание нативной регистрации ограничено 20 секундами, нативной отписки при logout — 5 секундами; отсутствие подписки не включает агрегат. Ошибки хранения предпочтений не прерывают logout и закрытие предложения.

## Проверка и ограничения

Автоматически проверяются выбор канала, подтверждённый/неопределённый отказ Telegram, текст+QR, прямой вызов Push, миграция заполненной БД, несколько устройств, перенос endpoint и конкурентные операции. Frontend проверяет предложение, отказ, запрет, таймаут, запрет автовосстановления выключенной подписки и приватность Service Worker.

Локально проверены установленный Chrome и HTTPS-стенд с NODE_ENV=production, Secure/HttpOnly/SameSite=Lax и отличающимся FRONTEND_ORIGIN: реальный вход, API двух устройств, cookie авторизации worker при закрытой вкладке, выход/смена аккаунта/401, защита origin и колокольчик. Входящие Push для worker подавались через Chrome DevTools Protocol; это не проверка доставки через FCM.

В постоянном профиле установленного Chrome подтверждены настоящая регистрация Push и доставка через реального провайдера: Telegram тестового бота отклонил фиктивный чат с 400, NotificationChannelService выбрал резерв, Push пришёл при закрытых вкладках сайта, worker выполнил same-origin /auth/me с cookie (200) и показал ожидаемый личный текст. Первоначальный incognito-отказ и медленная регистрация обработаны без ложного включения флага.

Визуальный системный баннер ОС/звук, Safari/Firefox и реальные мобильные устройства этим прогоном не подтверждены. Авторизованные сценарии проверены на локальной production-конфигурации cookie/origin/HTTPS; результаты выкатки — в разделе релиза выше. Личные тексты Push — краткое превью (до 400 символов, заголовок до 160), полный длинный текст доступен получателю по ссылке; Telegram-текст не сокращается. Длинный tag хэшируется, чтобы большой дайджест не увеличивал payload сверх лимита.

Долговечной очереди и автоматического повтора с неопределённым исходом нет. Offline-отзыв разрешения становится известен серверу при следующей синхронизации либо 404/410. Разрешение браузера и принятый провайдером запрос не гарантируют показ пользователю.

## Исправления Code Review — 2026-10-21

| № | Приоритет | Дефект | Исправление и проверка |
|---|---|---|---|
| 1 | P1 | QuotaExceededError прерывал очистку Push | Epoch в Cache API; закрытие независимо от storage; unit-тесты quota/Cache/401 и реальный Chrome с заполненным localStorage |
| 2 | P2 | Устаревшая A отписывала B | Epoch + signal + userId после await, общий lock сессии/мутаций, expectedUserId на unsubscribe; тесты позднего getSubscription и уже отправленного POST |
| 3 | P2 | Cookie/hash зависели от порядка первых ответов | Идемпотентный HMAC endpoint; unit-тест и HTTPS Chrome с параллельными запросами и обратной выдачей ответов, затем state/logout/revoke |
| 4 | P2 | Подключение Telegram давало два канала события | Один выбор канала; тест подключения между проверками, прежние тесты задержки/отмены дайджеста |
| 5 | P2 | Ошибка Push прерывала частичную рассылку | Ошибка учитывается адресно, batch продолжается; тесты 3 получателей и окончательного sent с запретом повторной отправки |
| 6 | P2 | Полный длинный текст был недоступен | Личный external_message в существующей таблице; SQL owner/foreign/bell, тест размера payload, UI и Chrome без mailings.view |
| 7 | P2 | Лайки/комментарии вели в закрытый раздел | Оба вида ведут на /posts/:id; backend/UI тесты и Chrome user без monitoring.view, мутация остаётся 403 |
| 8 | P3 | Push-ссылка зависела от порядка строк дайджеста | Одна newest-строка для обоих каналов; тест неотсортированных событий |

## Результат текущей проверки

- Backend: 107 наборов, 1335 тестов; PostgreSQL SQL-спеки включены; lint/build проходят.
- Frontend: 148 файлов, 1054 теста; lint без ошибок (10 предупреждений в неизменённых компонентах), build проходит. Сборщик сообщает прежние предупреждения аннотаций зависимости virtua.
- Проверены migration up/down на заполненной схеме, конкурентные подписки, приоритет каналов и определённые/неопределённые отказы.
- Реальные HTTPS API/Chrome: два устройства, отзыв только своего, истёкшая JWT при logout, запрет stale expectedUserId и чужого origin.
- Колокольчик: бейдж 1, список, переход на календарь, прочтение и серверный счётчик 0.
- Chrome после исправлений: при полном localStorage logout закрывает ранее показанный личный Push; закрытая вкладка, смена аккаунта, 401 и два устройства повторно проверены. Полный текст виден своему обычному user, чужому — 404; экран поста открыт без административных действий.
- Повторена настоящая доставка через Push-провайдера при закрытых вкладках: существующая нативная подписка переиспользована, Telegram отказал фиктивному чату, резерв доставлен, cookie worker → /auth/me 200 same-origin.
- Повторный review: отдельный проход исходников каналов, дайджеста, cookie/worker, гонок, миграции и SQL-аудитории; подтверждённых блокирующих замечаний не осталось.
- Временный HTTPS-стенд остановлен, собственные тестовые сотрудники/подписки удалены.
- Feature-ветка feature/web-push-telegram-priority слита в main; тег v0.1.0 опубликован, штатный деплой завершён успешно.

## Изменённые файлы

Одна новая миграция: `backend/src/migrations/1792440000000-AddPushAccountState.ts`. Новых таблиц и зависимостей нет. Локальные пользовательские файлы вне задачи сохранены.

<details>
<summary>Полный список файлов реализации, тестов и документации</summary>

- `.claude/research/web-push-telegram-priority.md`
- `MEMORY.md`
- `PROGRESS.md`
- `STRUCTURE.md`
- `WEB_PUSH.md`
- `backend/src/auth/auth.controller.spec.ts`
- `backend/src/auth/auth.controller.ts`
- `backend/src/auth/auth.module.spec.ts`
- `backend/src/auth/auth.module.ts`
- `backend/src/birthdays/birthday-notifications.service.spec.ts`
- `backend/src/birthdays/birthday-notifications.service.ts`
- `backend/src/birthdays/birthdays.module.ts`
- `backend/src/chat/chat-digest.service.spec.ts`
- `backend/src/chat/chat-digest.service.ts`
- `backend/src/chat/chat-tasks.service.spec.ts`
- `backend/src/chat/chat-tasks.service.ts`
- `backend/src/chat/chat.module.ts`
- `backend/src/contracts/contract-notifications.service.spec.ts`
- `backend/src/contracts/contract-notifications.service.ts`
- `backend/src/contracts/contracts.module.ts`
- `backend/src/fund/fund-collection.service.spec.ts`
- `backend/src/fund/fund-collection.service.ts`
- `backend/src/fund/fund.module.ts`
- `backend/src/kpd/kpd-schedule.service.spec.ts`
- `backend/src/kpd/kpd-schedule.service.ts`
- `backend/src/kpd/kpd.module.ts`
- `backend/src/kpd/kpd.service.ts`
- `backend/src/mailings/custom-mailing.service.spec.ts`
- `backend/src/mailings/custom-mailing.service.ts`
- `backend/src/mailings/mailing-recipients.service.spec.ts`
- `backend/src/mailings/mailing-recipients.service.ts`
- `backend/src/mailings/mailings.module.ts`
- `backend/src/migrations/1792440000000-AddPushAccountState.ts`
- `backend/src/monitoring/monitoring.module.ts`
- `backend/src/monitoring/monitoring.service.spec.ts`
- `backend/src/monitoring/monitoring.service.ts`
- `backend/src/notifications/dto/push-subscription.dto.ts`
- `backend/src/notifications/dto/notification.view.ts`
- `backend/src/notifications/notification.entity.ts`
- `backend/src/notifications/notification-channel.service.spec.ts`
- `backend/src/notifications/notification-channel.service.ts`
- `backend/src/notifications/notifications.config.ts`
- `backend/src/notifications/notifications.module.ts`
- `backend/src/notifications/notifications.service.spec.ts`
- `backend/src/notifications/notifications.service.ts`
- `backend/src/notifications/push-subscription.entity.ts`
- `backend/src/notifications/push-subscriptions.sql.spec.ts`
- `backend/src/notifications/push.controller.ts`
- `backend/src/notifications/push.controller.spec.ts`
- `backend/src/notifications/web-push.service.spec.ts`
- `backend/src/notifications/web-push.service.ts`
- `backend/src/org/org-nudge.service.spec.ts`
- `backend/src/org/org-nudge.service.ts`
- `backend/src/org/org.module.ts`
- `backend/src/telegram/telegram-bot.service.ts`
- `backend/src/telegram/telegram-commands.service.spec.ts`
- `backend/src/telegram/telegram-commands.service.ts`
- `backend/src/telegram/telegram-sender.service.spec.ts`
- `backend/src/telegram/telegram-sender.service.ts`
- `backend/src/telegram/telegram-sender.ts`
- `backend/src/telegram/telegram.module.ts`
- `backend/src/users/entities/user.entity.ts`
- `frontend/public/sw.js`
- `frontend/src/app/providers/router-provider.tsx`
- `frontend/src/app/providers/query-provider.tsx`
- `frontend/src/entities/session/model/mutations.ts`
- `frontend/src/features/account-setup/ui/account-setup-dialog.tsx`
- `frontend/src/features/enable-web-push/index.ts`
- `frontend/src/features/enable-web-push/model/use-web-push.ts`
- `frontend/src/features/enable-web-push/ui/web-push-prompt.test.tsx`
- `frontend/src/features/enable-web-push/ui/web-push-prompt.tsx`
- `frontend/src/features/enable-web-push/ui/web-push-toggle.tsx`
- `frontend/src/shared/api/index.ts`
- `frontend/src/shared/api/web-push-worker.test.ts`
- `frontend/src/shared/api/web-push-races.test.ts`
- `frontend/src/shared/api/web-push.test.ts`
- `frontend/src/shared/api/web-push.ts`
- `frontend/src/shared/i18n/locales/ky.json`
- `frontend/src/shared/i18n/locales/ru.json`
- `frontend/src/pages/notification-message/index.ts`
- `frontend/src/pages/notification-message/ui/notification-message-page.tsx`
- `frontend/src/pages/notification-message/ui/notification-message-page.test.tsx`
- `frontend/src/pages/post-reminder/index.ts`
- `frontend/src/pages/post-reminder/ui/post-reminder-page.tsx`
- `frontend/src/pages/post-reminder/ui/post-reminder-page.test.tsx`

</details>
