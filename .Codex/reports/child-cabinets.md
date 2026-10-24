# Дочерние кабинеты: права автора — результат и релиз 2026-10-25

Актуальный результат после уточнения владельца: шеф может писать в доступные
дочерние переписки с обычными правами автора. Режим read-only отменён.
Реализация опубликована двумя PR и выложена штатным CI/CD.
По отдельному решению владельца доступ пока выключен: новый флаг
CHAT_OBSERVATION_ENABLED по умолчанию false, production .env не менялся.

## Релиз — 2026-10-25

- PR [#12](https://github.com/ZhanybekDev/control_like/pull/12): схема/CRUD/аудит,
  commit 6c12fdf, merge main 7139545; production run 40126587352 success.
- PR [#13](https://github.com/ZhanybekDev/control_like/pull/13): доступ/чат/UI,
  commit e2142f0, merge main 349f9f4; production run
  [40127125278](https://github.com/ZhanybekDev/control_like/actions/runs/40127125278)
  success (backend/frontend/deploy).
- Финальный CI: backend 118 suites / 1452 tests, frontend 159 files / 1115 tests;
  оба lint/build PASS. Штатный релиз подтвердил backend и Redis SET/GET/TTL.
- После выкладки публично: health 200; anonymous accounts/observed-rooms 401;
  POST /api/chat/uploads 401 без Location. Исправление nginx prefix опубликовано.
  JS /assets/main-C9j1W2n9.js возвращает 200 и загружен браузером; форма
  регистрации открывается, ошибок console нет. Production данные не отправлялись.
- SSH недоступен; авторизованная production-сессия не предоставлена.
  Runtime-значение флага, связи/журнал и прямой снимок строк production БД отдельно
  не прочитаны. Миграция не переносит и не удаляет прежние строки; это проверено
  кодом и SQL/HTTP-тестами. Штатный запуск с миграциями и health прошёл успешно.
  Проверка связей/журнала и включение остаются отдельным действием владельца.
- Локальная main обновлена до 349f9f4, перезапущены только nod backend/frontend,
  health 200. Личные файлы и прежние lock-файлы сохранены/исключены из публикации.

Ниже результаты реализации и локальных тестов до релиза; упоминания, что
production не затрагивался в этих проверках, относятся к тестовому этапу.

## Реализовано

- parentId на тех же cabinet, RESTRICT/index/CHECK и общий замок от циклов.
  cabinet_access_audit без FK покрывает связи и пересадки, CurrentUser/снимки
  атомарны; фоновые save не возвращают устаревший кабинет.
- Все сотрудники родителя получают всю историю всех уровней. Матрица прежняя:
  2 не видит1↔3 в4→3→2→1, 4 видит; sibling не получает посторонние треды.
- Дочерние комнаты имеют composer, reply, вложения, ПКМ/selection/copy,
  forward в обе стороны, edit/delete СВОИХ сообщений. Чужое авторство403.
  Автор и cabinetId настоящие; сотрудник видит «Шеф проверки · каб. W2».
- POST messages, PATCH/DELETE messages/:id, POST forward под явным room scope.
  Общий ChatService, shared tree lock и один EntityManager для авторизации и
  записи; повторный clientId не дублируется. Отзыв, выигравший гонку, запрещает запись.
- Все источники/назначения forward проверяются до записей, пакет атомарный,
  есть room-ID цели и прежние peer цели, дедупликация/общий лимит50.
- Уведомления идут реальным сотрудникам обеих сторон по прежней схеме,
  с реальным кабинетом автора. Шеф не наследует их unread/колокольчик/дайджест;
  просмотр и отправка шефа не сдвигают курсоры сотрудников. Права задач прежние.
- Scoped files с ACL/no-store на original/thumb/poster/download/Range;
  прежние generic/upload rights не расширены. Realtime только roomId текущим
  активным пользователям, кэш/запросы/draft/viewer/selection очищаются при отзыве,
  logout/account switch/disconnect/401/BFCache и между вкладками. Mini App cookie
  exchange покрыт той же очисткой. Ошибка записи вызывает сверку доступа.
- Конфигурация/журнал в прежней карточке, отдельный маршрут web/Mini App,
  баннер участникам, поиск/info/members/media/files/tasks/readers, RU/KY.

## Настоящий Telegram Mini App — проверено 2026-10-24

По разрешению владельца поднят временный HTTPS-туннель к production-сборке
Node/nginx. Изоляция: новая БД со свежими миграциями, 4 синтетических аккаунта,
отдельные S3 bucket и Redis DB12. Пользователь вошёл в Telegram Web; приложение
@ssi_gp_test_bot запущено реальной кнопкой /chat, подпись выдал Telegram.
Синтетический initData для этой проверки не использовался.

Проверены список дочерних чатов и скрытая переписка с вышестоящим, отправка,
правка своего сообщения, ПКМ, пересылка child→обычный чат→child. Клиент Mini App
загрузил и отправил тестовое фото через вставку; фото/видео/документ также прошли
реальный API upload/MinIO/обработку. Оригинал/превью фото открылись во фрейме,
2-секундное видео воспроизводилось (played>0, readyState4, error=null).
Документ по HTTP возвращает ровно10400 исходных байт, video Range=206/32 байта;
scoped responses private,no-store. Сохранение документа средствами интерфейса
Telegram Web подтвердить не удалось: download event автоматизации не появился.
Системный выбор файлов также не перехвачен автоматизацией; клиентский onPaste
upload проверен отдельно. Не считать эти два случая пройденными.

Повторное открытие после полного закрытия прошло. Реальный POST/miniapp/session
вернул HttpOnly+Secure+SameSite=None+Partitioned; дальнейшие запросы из Telegram
присылают cookie с Origin same-origin. Чужой Origin403, скрытая комната404,
правка чужого сообщения403. При отзыве parentId открытый viewer, история и
черновик исчезли; повторное чтение файла и отправка404. После восстановления
поле пустое. Перепривязка Telegram к другому синтетическому аккаунту с повторным
входом показала его кабинет без прежнего раздела наблюдения; сотрудник видит
реальную подпись руководителя «Шеф проверки Telegram · каб. TG2».

Найдены и исправлены два дефекта:
- frontend/nginx.conf: location /api/chat/uploads/ перенаправлял начало загрузки
  POST301 на HTTP URL со слешем. Убрана причина редиректа; nginx -t и HTTPS
  start201/part204/complete200 проверены, анонимный start401 без Location.
- CabinetsController.list: GET/cabinets не был открыт Mini App scope, что ломало
  подписи сторонних авторов и список получателей пересылки. Scope разрешён только
  для GET списка. Журнал и POST/PATCH/DELETE по-прежнему403, даже admin Mini App;
  это закреплено в реальных SQL/HTTP tests.

Повторены полные backend118/1452, frontend159/1115, оба lint/build, diff-check.
Временные туннель, контейнеры, БД, S3 bucket/5 объектов, Redis DB12 и секретные
фикстуры удалены. Меню тестового бота восстановлено, обычный nod backend запущен:
health200, анонимный accounts401, исходных аккаунтов517, V4/cab58/room27/3 сообщения
владельца сохранены. Production и Git-публикация не затронуты.

## Изменённые файлы

Схема и аудит:
- backend/src/migrations/1792800000000-ChildCabinets.ts — единственная миграция;
  локально применена, в production не применялась.
- backend/src/cabinets/cabinet.entity.ts, dto/cabinet.dto.ts,
  cabinets.controller.ts, cabinets.service.ts, cabinet-access-audit.ts.
- backend/src/accounts/accounts.controller.ts, accounts.service.ts и spec.

Доступ, файлы и realtime:
- backend/src/chat/chat-observation.policy.ts, chat-observed.controller.ts,
  chat-observed.service.ts — новые отдельные компоненты чтения.
- backend/src/chat/chat-access.service.ts, chat-directory.service.ts,
  chat.service.ts, dto/chat.views.ts, chat.module.ts.
- backend/src/chat/dto/chat.inputs.ts, chat-notify.service.ts — цели пересылки и подпись автора.
- backend/src/chat/chat-upload.controller.ts, chat-upload.service.ts,
  attachment-processing.service.ts; прежние spec обновлены под зависимости.
- backend/src/realtime/realtime.events.ts; .env.example, backend/.env.example,
  docker-compose.dev.yml. Production compose/workflow не менялись.
- backend/src/cabinets/child-cabinets.sql.spec.ts — реальный PostgreSQL/HTTP.

Интерфейс и lifecycle:
- frontend/src/entities/cabinet/{api/cabinet-api.ts,index.ts,model/queries.ts,model/types.ts}.
- frontend/src/features/manage-cabinets/ui/{cabinets-editor.tsx,cabinet-audit.tsx}.
- frontend/src/entities/chat/model/{observed-queries.ts,use-observed-realtime.ts,
  attachment-scope.tsx,attachment-scope.test.tsx,types.ts}, index.ts.
- frontend/src/entities/chat/ui/{media-lightbox.tsx,message-media.tsx,video-player.tsx}.
- frontend/src/widgets/chat-thread/ui/{observed-thread.tsx,chat-thread.tsx,
  message-bubble.tsx,message-actions-menu.tsx,task-card.tsx,transcript.tsx}, index.ts.
- frontend/src/pages/chats/ui/chats-page.tsx; app/miniapp.tsx,
  app/providers/{router-provider.tsx,realtime-bridge.tsx}.
- frontend/src/shared/config/{observed-access.ts,observed-access.test.ts,index.ts},
  shared/api/{client.ts,realtime.ts}, shared/i18n/locales/{ru.json,ky.json}.
- frontend/src/entities/session/model/mutations.ts;
  pages/miniapp/api/{session-api.ts,session-api.test.ts}.
- MEMORY.md, STRUCTURE.md, PROGRESS.md, .Codex/plans/child-cabinets.md,
  .Codex/research/child-cabinets.md и этот отчёт/скриншот.

Дополнительно для прав автора:
- frontend/src/entities/chat/{api/chat-api.ts,model/mutations.ts};
  features/send-message/ui/message-composer.tsx;
  features/forward-message/ui/{forward-dialog.tsx,forward-dialog.test.tsx};
  widgets/chat-thread/ui/message-actions-menu.test.tsx.

Исправления, найденные на настоящем Telegram/HTTPS-стенде:
- frontend/nginx.conf — загрузки без автоматического301.
- backend/src/cabinets/cabinets.controller.ts — Mini App scope только у GET списка.
- backend/src/cabinets/child-cabinets.sql.spec.ts — разрешение списка и запрет
  управления кабинетами/аудита у Mini App scope.

Новых зависимостей и package/lock изменений нет. Посторонние личные файлы не изменялись.

## Автоматические проверки

- Backend:118 suites /1452 tests PASS — полный финальный прогон.
- SQL/HTTP набор дочерних кабинетов:27 tests, настоящий PostgreSQL/guards/JWT-cookie.
  Включает новые write/identity/idempotency/reply/file binding/edit/delete/forward,
  гонку с отзывом и операции с одним соединением PG без pool starvation.
- Frontend:159 files /1115 tests PASS — полный финальный прогон.
- Backend/frontend lint и build PASS;10 прежних react-refresh warnings на frontend,
  прежние annotation warnings virtua при build. git diff --check PASS.
- Self-review: матрица прав/все маршруты/авторство/ревокация, единый transaction manager,
  порядок блокировок, atomic forward, подписи/получатели, cache lifecycle и старые
  пути участников. Новых зависимостей и миграций сверх1792800000000 нет.

## Живая проверка

- Шеф в дочерней комнате:1 composer, reply через ПКМ, отправка и правка собственного
  ответа. Чужой пузырь: Ответить/Переслать без Изменить/Удалить. У своего есть все
  действия автора. Forward из child в свой чат и обратно выполнен через UI.
- Реальная multipart загрузка документа в MinIO и обработка: parent post с attachment,
  скачано11400 исходных байт, private,no-store. Сотрудник видит файл с реальным
  authorId/authorCabinetId шефа. Own DELETE204, чужой PATCH403 проверены по HTTP.
- При снятии parentId с набранным черновиком дочерние history/composer исчезают,
  POST после отзыва404. После восстановления прав поле пустое, старый draft не вернулся.
- Вход сотрудником: обычный чат/composer сохранён, подпись шефа W2 видна,
  его сообщения приходят как новые. Console errors=[] в проверенном браузере.
- Прежняя версия проверена на RU/KY/config/audit/image/Range/Socket.IO,
  2 вкладки/logout/смену аккаунта/отзыв с viewer/flagOFF. Новые тексты RU/KY.
- Настоящий Telegram Web Mini App с реальной подписью, cookie, фото и видео
  проверен дополнительно выше. Нативные Android/iOS WebView не проверены.

## После проверки

Временные3 users/accounts,3 кабинета,2 комнаты и1 attachment/file/S3 object
этой доработки удалены. Предыдущий V4/cabinet58/room27 с3 сообщениями обычного
аккаунта владельца сохранён. Аудит локальных связей сохранён независимо от
удаления автора/кабинета. Прежних аккаунтов517, временные логины удалены.
Локальная миграция применена, свой nod stack работает. Флаг возвращён false.

## Ограничения и публикация

- Telegram Web проверен. Android/iOS WebView, системный file chooser и сохранение
  скачанного файла средствами Telegram требуют дополнительной проверки.
- У шефа обычные права АВТОРА сообщений; создание/изменение задач, typing/focus и
  наследование уведомлений не расширялись. Само чтение не аудируется.
- Скачанное содержимое нельзя отозвать; ручной SQL администратора обходит прикладной
  аудит/замок, constraint-trigger против циклов не добавлен по принятому плану.
- Production enable после проверки матрицы/журнала владельцем и отдельного разрешения.
  Выключение false + рестарт всех backend. Публикация двумя PR и деплой завершены
  2026-10-25, доступ по решению владельца пока выключен; детали в разделе релиза.

![Переписка шефа в дочернем чате](child-cabinets-writable.png)

![Подпись шефа у сотрудника в настоящем Telegram Mini App](child-cabinets-telegram.png)
