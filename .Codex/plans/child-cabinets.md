# Дочерние кабинеты: обычные права автора — 2026-10-24

Актуальная редакция после прямого указания владельца: read-only отменён.
Шеф может писать/отвечать/отправлять файлы/пересылать/менять и удалять СВОИ
сообщения в доступных дочерних переписках. Это подтверждено отдельным ответом.
Реализовано локально, feature/child-cabinets от origin/main5885ee4.
Commit/push/PR/merge/deploy не разрешены. Итог: ../reports/child-cabinets.md.

## Матрица доступа

- Один nullable parentId у существующей cabinet, много детей, вся глубина;
  ID/номера/сотрудники/история не переносятся. Связи автоматически не назначаются.
- По прежнему подтверждению доступны все сотрудники родительского кабинета,
  отдельной роли «шеф»/настройки не вводим. Доступ ретроактивный ко всей истории.
- Для V и комнаты A↔B: хотя бы один endpoint — строгий потомок V, ни один —
  строгий предок V. Прямое участие имеет приоритет. В4→3→2→1 кабинет2 не видит
  весь тред1↔3 в обоих направлениях, кабинет4 видит. Соседняя ветка через своего
  потомка доступна, остальные треды соседа не открываются.
- disabledAt закрывает сессию; без кабинета нет доступа. Tenant/company сущности
  нет, новую организацию не добавляем. configuration.manage и accounts.manage
  остаются доверенными правами выдачи доступа через структуру и пересадку.

## Данные и аудит — публикационная часть PR1

- Одна миграция1792800000000: parentId/FK RESTRICT/index/CHECK; старая строка
  получает NULL и остаётся той же записью. Никакого переноса данных.
- Общий pg_advisory_xact_lock(778120002) у POST/PATCH/DELETE cabinet и смены
  account.cabinetId. Старое членство читается после замка/блокировки строки.
  Проверки родителя/циклов/конкурирующих A→B/B→A, удаление с детьми409;
  старые запреты удаления с людьми/историей и ссылки при rename сохраняются.
- cabinet_access_audit объединяет parent/membership: CurrentUser actor,
  changedAt, old/new, операция и JSON-снимки в той же транзакции. Нет FK вообще
  на cabinet/account/user, удаление сущности не стирает журнал. No-op не логируется.
- Self-profile не принимает cabinetId; фоновые avatar/Telegram/profile/save
  не перетирают свежий кабинет. Конфигурация родителя и журнал в прежней карточке,
  доступ журнала configuration.manage, курсор по ID, RU/KY.
- DB constraint-trigger от циклов при ручном SQL опционален, не добавлен.
  CYCLE защищает рекурсивное чтение; сам административный SQL обходит аудит приложения.

## Доступ и переписка — публикационная часть PR2

- CHAT_OBSERVATION_ENABLED=false по умолчанию и в текущем локальном окружении.
  Строгие true/false. Production включается только после проверки владельцем
  журнала/матрицы и отдельного разрешения. Выключение — false с рестартом всех
  backend; env не является live-toggle. Новых account settings/зависимостей нет.
- Общая рекурсивная политика без кэша прав для HTTP/realtime. Список уникален
  по roomId, фильтрация ACL до LIMIT25, keyset lastMessageAt DESC NULLS LAST,
  roomId DESC, точные микросекунды в курсоре. Прямые комнаты не дублируются.
- Прежний GET allowlist /chat/observed-rooms: /, /:id, /:id/messages,
  /:id/search, /:id/media, /:id/tasks, /:id/members,
  /:id/messages/:messageId/readers; файлы /:roomId/attachments/:id/:variant.
  canWrite:true возвращается только после серверной проверки доступа.
- Mini App scope разрешает GET /cabinets для подписей авторов и адресатов
  пересылки. Аудит и все мутации справочника этим scope не разрешаются.
- Новые разрешённые мутации: POST /:id/messages, PATCH/DELETE /:id/messages/:messageId,
  POST /:id/forward. У edit/delete проверяется настоящий authorId, а не кабинет:
  чужое сообщение не меняет даже руководитель. 404 у закрытой комнаты/чужого
  room-scoped messageId, 403 у чужого авторства. Старый generic write guard остаётся
  участническим, frontend наследования использует явные room-scoped маршруты.
- Отправка/reply/вложения/idempotency, правка, удаление и пересылка используют
  существующий ChatService. Автор и его реальный cabinetId берутся из свежей
  сессии/карточки, не из body и не подменяются кабинетом подчинённого.
- Унаследованная мутация берёт shared advisory lock, затем читает текущие ACL
  и записывает в той же транзакции/EntityManager. Пересадка или снятие связи
  сериализуются с записью. Если отзыв выиграл, сообщение не создаётся. Проверено
  и с пулом из одного соединения: внутри транзакции нет запросов в другой connection.
- Forward проверяет КАЖДЫЙ source ID в выбранной комнате и ВСЕ назначения до
  вставок. Поддержаны обычные peerCabinetIds и observedRoomIds, суммарно до50;
  пустой список400, комнаты дедуплицируются. Пакет атомарен по всем назначениям.
  Порядок блокировок сообщений/комнат стабилен. Чужие upload drafts недоступны.
- Реальные сотрудники обеих сторон получают прежние события/уведомления,
  исключается автор; подпись уведомления учитывает настоящий кабинет шефа.
  Уведомления, unread/колокольчик и Telegram-дайджест не наследуются шефом.
  Чтение/отправка через наследование не двигают курсоры реальных участников,
  не посылают за них read/focus/typing. Права задач/создания задач не расширены.
- Все старые11 мутаций остаются защищёнными прежней моделью: messages/send,
  tasks/task-cards/read, messages edit/delete/forward, uploads start/parts/complete/cancel.
  В общий GET/поиск/generic attachments наследование не подмешивается.

## Файлы, realtime и кэш

- Room-scoped proxy через старый stream helper/StorageService; каждый original/
  thumb/poster/download/Range проверяет свежий ACL и связь с живым сообщением.
  Cache-Control private,no-store; presigned/public URL нет. Generic ACL прежние.
  SW не имеет fetch/respondWith и не кеширует сообщения/файлы. Скачанное не отозвать.
- Наблюдатели не присоединяются к комнатам кабинетов детей. Realtime по одному
  запросу выбирает действующих пользователей с канонической карточкой
  ChatDirectory и отправляет только roomId в user-room под shared tree lock.
  Новый/изменённый/удалённый текст, карточка задачи и готовность вложения
  инвалидируют данные. Сбой инвалидации логируется и не срывает прежнюю доставку.
- Раздельные query keys user/revision/roomId; cancel/remove при CABINETS_CHANGED,
  AccessChanged, disconnect,401,logout/account switch, Mini App cookie exchange,
  pagehide/BFCache. Поздние ответы не возвращают данные, viewer/composer/draft/
  selection/forward unmount при отзыве. Ошибка мутации сверяет комнату заново.
  BroadcastChannel между вкладками. Нет persister/localStorage/IndexedDB для чатов.

## UI

- Web/Mini App /chats/observed/:observedRoomId, прежние /chats/:cabinet не меняются.
  Общие Transcript/MessageBubble/MessageComposer/upload и обычное меню ПКМ,
  reply/edit/delete/selection/copy/forward, собственные файлы и скачивание.
- Подпись «Дочерняя переписка» вместо «Только чтение», настоящий кабинет автора
  виден сотруднику и в пересылке. Родители обоих endpoint показаны явно в заголовке.
- ForwardDialog предлагает обычные кабинеты и доступные пары дочерних чатов,
  список пагинирован; можно пересылать в обоих направлениях.
- Поиск/info/members/media/files/tasks/readers переиспользуются. Проверка
  прочитавших использует scope комнаты, старые права задач независимы.
- Баннер участникам о вышестоящих кабинетах, все новые подписи RU/KY.

## Проверки и ограничения

- Реальные PG migration/циклы/гонки/аудит/матрица4 уровней/neighbor branch/
  disabled/cabless/duplicate alias/keyset/flag, HTTP JWT-cookie и Mini App scope.
- Новые сценарии: send/reply/idempotency/edit/delete own/403foreign, file binding,
  cross-room404, forward туда/обратно/плохие source и targets без side effects,
  гонка с отзывом и пул1 connection. Read marks сотрудников не меняются.
- UI unit tests menu own/foreign, scoped forwarding; весь старый набор tests/lint/build.
- Live browser: composer/reply/edit/ПКМ/forward в обе стороны, реальная загрузка
  документа/скачивание, подпись шефа у сотрудника, revoke с черновиком и восстановление
  без старого черновика. Прежние проверки multi-tab/logout/медиа/файлов сохраняются.
- Настоящий Telegram Web Mini App проверен с реальной подписью и Secure/HttpOnly/
  SameSite=None/Partitioned cookie, медиа/видео, пересылками, отзывом и сменой
  тестового аккаунта. Нативные Android/iOS, системный file chooser и сохранение
  документа через Telegram остаются отдельной проверкой. HTTP download/Range
  проверены. Чтение само не аудируется — принятое ограничение.

Публикация по отдельному разрешению в2 PR: schema/CRUD/audit, затем access/realtime/UI
с выключенным флагом. Без нового запроса не выполнять Git публикацию или деплой.
