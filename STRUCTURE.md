## Карточка человека из оргструктуры — 2026-11-18

- `backend/src/org/org.controller.ts` — `GET /org/people/:accountId` (публичный набор полей, `PERSON_CARD_SQL` в `org-units.sql.ts`, сборка в `OrgUnitsService.personCard`); `org.controller.spec.ts` — права маршрутов.
- `backend/src/accounts` — `GET /accounts/:id` отдаёт `hasAvatar` (`findOneWithAvatarFlag`).
- `frontend/src/pages/org/ui/org-person-dialog.tsx` — карточка по клику на человека в окне блока; публичная форма (`useOrgPersonCard`, `entities/org`) или полная по `accounts.view` (`useAccount`, `entities/account`).
- `features/account-details/AccountDetailsDialog` — проп `source: 'directory' | 'org'` (по умолчанию directory; `orgUnits` только с `'org'`), пропсы `loading`, `error` (текст через `requestFailureText`).
- `OrgPersonDialog` принимает `open`; `useOrgPersonCard(accountId, enabled)` — запрос только пока окно открыто.

---

## Видеоотчёты о выездах (video-reports) — 2026-11-18

```
backend/src/video-reports/
├── bailiff.ts                       BAILIFF_POSITIONS, isBailiff — кто сдаёт КПД видео
├── case-number.ts                   normalizeCaseNumber (сессия, загрузка, фильтр списка)
├── recording-session.ts             подписанная HMAC сессия записи: время старта и номер дела
├── video-transcode.ts               ffmpeg: MP4 720p + надпись (textfile, expansion=none, overlayLayout/MAX_OVERLAY_LINES) + постер; очередь 2; сбой файла → 422 TRANSCODE_FAILED, сбой сервера → 500
├── account-removal.subscriber.ts    удаление сотрудника: каскад строк видео + удаление файлов MinIO после коммита
├── video-summary(.texts).ts         текст сводки дня для daily_report
├── video-reports.service.ts         startSession / submit (транзакция + очистка MinIO) / свои / список / дело / удаление
├── my-video-reports.controller.ts   /api/video-reports/me/** — свой аккаунт из сессии
├── video-reports-admin.controller.ts /api/video-reports, /api/video-cases (videoReports.view|manage|delete)
└── entities/ video-case, video-report;  dto/
backend/src/storage/send-object.ts   общая отдача объекта MinIO с Range (чат и видеоотчёты)
backend/src/migrations/1795100000000-VideoReports.ts
backend/src/migrations/1795100000001-VideoReportPositionRequired.ts, 1795100000002-VideoReportDayIndex.ts
                                     GET /api/video-reports/map — карта выездов дня (videoReports.view)

frontend/src/entities/video-report/         типы по контракту, API, запросы/мутации, клип с ленивым плеером
frontend/src/features/record-video-report/  диалог записи: форма → камера (useCameraRecorder) → просмотр; без input[type=file]
frontend/src/features/record-video-report/lib/region-choices.ts  области формы: справочник областей + области подразделений («Бишкек» не входит в /subdivision-regions)
frontend/src/widgets/video-report-card/     «Выезды сегодня: N из 5» на Главной (HomePage ветвится по MyDay.mode)
frontend/src/pages/video-reports/           страница руководства /video-reports (videoReports.view)
frontend/src/shared/ui/video-player/        общий плеер Media Chrome (чатовый — обёртка над ним)
frontend/src/features/filter-video-reports/ фильтры день/ПССИ/дело (страница «Видеоотчёты» и карта), videoReportsToday()
frontend/src/widgets/video-report-item/     карточка выезда для руководства (страница и панель карты)
frontend/src/widgets/video-visits-map/      ЛЕНИВЫЙ виджет карты: Leaflet + supercluster + GeoJSON областей (geoBoundaries,
                                            происхождение и команда упрощения — model/regions.ts); страница берёт только типы
frontend/src/pages/activity/ui/visits-map-tab.tsx  вкладка «Карта выездов» (?tab=map, videoReports.view), MapLoadBoundary
frontend/src/entities/video-report/lib/region-counts.ts  countByRegion;  shared/api/conflict-code.ts — rejectionCode
frontend/e2e/visits-map.spec.ts             e2e карты (тайлы OSM перехватываются)
frontend/src/shared/lib/retryable-import.ts ленивая загрузка с общим обещанием и явным сбросом после провала
frontend/src/pages/activity/lib/visits-map-module.ts  загрузчик чанка карты (retryableImport)
```

---

## Справочник пользователей и подразделений — production 2026-10-27

- AccountsTable: область → ПССИ, общий вид, WindowVirtualizer, сквозной номер
  в порядке показа, inert для свёрнутых групп; фильтры сверху и поиск.
- ConfigOption: postalIndex/email/address; текущий руководитель вычисляется
  по активной корневой оргдолжности. Публичный /config-options без currentHead,
  защищённый /config-options/details (configuration.view/manage) — с ним.
- Миграции AddSubdivisionDetails и FixKyrgyzstanRegions: реквизиты и 7 областей;
  областной справочник только для чтения, ПССИ сохраняют собственные ID/названия.
- PATCH /users/account/:id/password под accounts.manage; ResetAccountPasswordButton
  с RU/KY и очисткой ранее показанного пароля в AccountDetailsDialog.
- config-options.controller.spec.ts — HTTP-проверка разделения публичных и
  защищённых данных; subdivision-hierarchy.sql.spec.ts — реальные SQL-регрессии.

---

## Дочерние кабинеты — 2026-10-24

- `frontend/nginx.conf` — upload prefix без завершающего слеша: POST начала
  загрузки не получает301/смену метода/HTTP URL за TLS-прокси.
- `backend/src/cabinets/cabinets.controller.ts` — Mini App scope только на GET
  списка кабинетов; журнал и CRUD остаются вне scope. Реальные HTTP regression tests.
- `backend/src/cabinets/cabinet-access-audit.ts` — общий exclusive/shared advisory
  lock и транзакционный журнал parent/membership без FK; cabinets/account CRUD.
- `backend/src/migrations/1792800000000-ChildCabinets.ts` — parentId на тех же
  cabinet, FK RESTRICT/CHECK/index и cabinet_access_audit со снимками.
- `backend/src/chat/chat-observation.policy.ts` — флаг OFF, строгая рекурсивная
  политика предков/потомков, актуальный user-room realtime без текста сообщений.
- `chat-observed.service.ts`, `chat-observed.controller.ts` — GET и явные write маршруты,
  keyset список комнат; ChatService/stream helper переиспользуются для чтения и записи.
- `backend/src/cabinets/child-cabinets.sql.spec.ts` — изолированная PostgreSQL-схема,
  настоящие миграции/конкуренция/аудит/доступ/пагинация и HTTP JWT/scope/guards.
- `frontend/src/features/manage-cabinets/ui/cabinet-audit.tsx` — журнал в прежней
  карточке кабинетов; cabinets-editor получает выбор родителя.
- `frontend/src/entities/chat/model/{observed-queries.ts,use-observed-realtime.ts,
  attachment-scope.tsx}` — отдельный cache/сигналы/контекст room-scoped файлов.
- `frontend/src/shared/config/observed-access.ts` — generation, cancel/remove,
  запрет одного треда, сообщения смены сессии между вкладками.
- `frontend/src/widgets/chat-thread/ui/observed-thread.tsx` — лента с composer и правами автора,
  поиск, info/media/files/tasks/readers, selection/ПКМ/forward; scoped файлы.
- `chat.service.ts`/access/directory принимают один EntityManager для атомарного
  inherited send/edit/delete/forward; shared tree lock и pool1 regression test.
- `features/send-message`/chat mutations — необязательный inherited room target;
  `features/forward-message` — peer/observed цели и source scope, без коллизий.
- `frontend/src/pages/miniapp/api/session-api.ts` — обмен cookie тоже отзывает кэш;
  два router файла открывают /chats/observed/:observedRoomId, RU/KY.
- `.Codex/plans/child-cabinets.md` — согласованная спецификация со всеми ревью;
  `.Codex/reports/child-cabinets.md` — проверки, ограничения и screenshot.

---

# STRUCTURE.md — Control Like

Карта проекта. Обновляется при любом изменении структуры директорий, добавлении/удалении модулей, смене архитектурных границ.

**Последнее обновление:** 2026-10-24

---

## Фильтр области в пользователях — 2026-10-23

- `frontend/src/features/filter-accounts/model/filters.ts` — принадлежность области
  по существующим связям ПССИ, родное подразделение и активное назначение,
  нормализация названий, счётчики без дублей и общий предикат таблицы/панели
- `model/types.ts`, `storage.ts`, `use-accounts-filters.ts` — сохранённый ID области,
  совместимость прежних настроек, атомарный сброс района при смене области
- `ui/accounts-filter-panel.tsx` — область и зависимый список районов, RU/KY;
  `pages/accounts/ui/accounts-page.tsx` — согласованный счётчик;
  `widgets/accounts-table/ui/accounts-table.tsx` — поиск по названию области
- Проверки расширены в `filters.test.ts`, `accounts-filter-panel.test.tsx`,
  `accounts-page.test.tsx`; backend, права и схема БД прежние

---

## Области и ПССИ — 2026-10-23

- `backend/src/config-options/entities/subdivision-region.entity.ts` — отдельная
  таблица областей; ConfigOption.regionId — nullable FK. Прежние ID/записи ПССИ
- `dto/subdivision-region.dto.ts`, `subdivision-regions.controller.ts` — CRUD
  /subdivision-regions; configuration.manage на записи, публичные названия
- `config-options.service.ts` — оба справочника, атомарная привязка/удаление и
  прежний GET /config-options с region; `subdivision-lock.ts` — общий замок
- `backend/src/migrations/1792773182000-SubdivisionHierarchy.ts` — новая таблица
  областей + regionId/FK/index/CHECK, без переноса/переписывания старых ПССИ
- `subdivision-hierarchy.sql.spec.ts` — настоящий PostgreSQL, сохранность строк,
  picklist без областей, FK/гонки/rename/up-down; controller.spec — права маршрутов
- `frontend/src/features/manage-config-options/ui/subdivisions-editor.tsx` —
  таблица ПССИ/область; `regions-editor.tsx` — отдельные CRUD/формы областей
- `pages/configuration/ui/configuration-page.tsx` — редактор внутри существующей
  карточки DashboardTile «Подразделения», deep link ?subdivisions=1
- `pages/org/ui/subdivisions-graph.tsx` — общий граф областей и ПССИ на OrgTree,
  отрицательные ID областей только для вида; ссылка открывает карточку конфигурации
- `entities/config-option/model/` — раздельные query keys, типы/CRUD областей и
  PSSI regionId, helper группировки. ConfigOptionSelect выбирает только ПССИ
- `widgets/org-tree` — необязательный layout=canvas; прочие деревья адаптивные
- Группировка форм/фильтров/RU/KY и тесты: область не selectable option.
  Сервисы/бизнес-поля сотрудников, заявок, должностей и рассылок не меняются

---

## КПД у обоих подразделений — 2026-10-22

- `backend/src/kpd/kpd-activity.service.ts` — homePssiName и secondedTo рядом
  с прежним фактическим pssiName; дата дня/пересечение месяца без дублей
- `backend/src/kpd/kpd-admin.controller.ts` и новый `.spec.ts` — CSV с родным
  подразделением и назначением; экранирование, одна строка на сотрудника
- `frontend/src/pages/activity/ui/subdivision-filters.tsx` — общие подписанные
  фильтры района/назначения ленты и сводки; `kpd-subdivision.tsx` — явная пометка
- `pages/activity/ui/segment.ts` — принадлежность обоим районам, фильтр назначения
  и чтение родного подразделения с совместимостью прежних ответов
- `features/filter-accounts/model/` и `ui/accounts-filter-panel.tsx` — дополнительный
  сохранённый secondedTo, отбор по двум районам и согласованные счётчики
- `backend/src/org/org-secondments.sql.ts`, `dto/org-secondments.query.ts` —
  временные назначения по дню/месяцу, публичный holder и серверная проверка
  видимости роли/метрик; `OrgService.secondments`, GET `/org/secondments`
- `backend/src/org/org.sql.ts`, `org-metrics.service.ts`, `month-range.ts` —
  совместимый includeSecondments, членство обоих подразделений и DISTINCT задач;
  `org-nudge.service.ts` берёт тот же состав для счётчика оповещения
- `frontend/src/entities/org/lib/project-secondments.ts` — временные группы/люди,
  отдельные ID представления; штатная должность и её поддерево не перемещаются
- `pages/org/ui/structure-tree.tsx`, `kpd-tree.tsx` — проекция обоих видов,
  ленивая загрузка только реальных ID; `widgets/org-tree/ui/org-node-card.tsx` —
  явные отметки назначения/происхождения и временная группа без статуса вакансии
- `org-secondments.sql.spec.ts` — реальный PostgreSQL; `org-secondments.spec.ts`
  — даты/авторизация; `project-secondments.test.ts`, `structure-tree.test.tsx`,
  расширенный `kpd-tree.test.tsx` — проекция/ленивая загрузка/штатные действия
- Схема БД, зависимости, права и штатное дерево должностей прежние

---

## Откомандирование — отображение (2026-10-22)

- `frontend/src/entities/account/ui/secondment-details.tsx` — место и срок
  действующей командировки; showOrigin добавляет родное подразделение и стрелку
- `widgets/accounts-table/ui/accounts-table.tsx` показывает направление целиком;
  `features/account-details/ui/account-details-dialog.tsx` и
  `pages/about-me/ui/profile-card.tsx` — только принимающее подразделение и срок,
  поскольку родное уже указано отдельным полем
- Подписи направления/срока — в `shared/i18n/locales/ru.json` и `ky.json`;
  API, схема БД и бизнес-правило командировки прежние

---

## Предварительная проверка вложений — 2026-10-22

- `backend/src/chat/chat-upload.service.ts` — совместимый start с ACL-проверкой
  source hash и повторов, блокировка готового файла, сверка/очистка при complete
- `backend/src/chat/dto/upload.inputs.ts`, `chat-upload.controller.ts` — необязательные
  sourceSha256/uploadId, ответ attached либо существующий multipart ticket
- `backend/src/chat/upload-expectations.service.ts` — ожидаемый хеш в Redis, TTL 24ч,
  явный legacy-null, 410/503, token поколения и условное удаление после COMMIT
- `backend/src/chat/upload-expectations.redis.spec.ts` — настоящий Redis: TTL, изоляция,
  истечение/повреждение/отказ и поздняя очистка; entity и миграции не меняются
- `docker-compose.yml`, `docker-compose.dev.yml`, `.github/workflows/deploy.yml` — Redis
  8.10.2-alpine; REDIS_URL в обоих env.example, @redis/client в backend package/lock
- `backend/src/chat/upload-preflight.sql.spec.ts` — PostgreSQL ACL, идемпотентность,
  блокировка файла, неизменность схемы, EXPLAIN на 50 000 строк
- `frontend/src/entities/chat/lib/hash-blob.ts`, `hash.worker.ts`, `hash-file.ts` —
  инкрементальный SHA-256 в Worker, прогресс и завершение при отмене/ошибке
- `frontend/src/entities/chat/lib/upload.ts`, `use-pending-uploads.ts`,
  `ui/pending-chip.tsx` — ожидание хеша, проверка перед отправкой, фаза/ошибка RU/KY
- `docs/CHAT_UPLOAD_PREFLIGHT.md` — протокол, права, совместимость, проверки, ограничения
- `.Codex/research/chat-upload-preflight.md` — исследование вариантов хеширования


## Telegram → Web Push (2026-10-21)

- `backend/src/notifications/notification-channel.service.ts` — общий выбор Telegram → Web Push,
  существующие шаблоны/расписания и Telegram-диалоги не перенесены
- `backend/src/notifications/web-push.service.ts` — сохранённый транспорт Web Push, проверка приоритета,
  привязка браузера, транзакционный агрегат всех подписок; GET `/api/push/state`
- `backend/src/migrations/1792440000000-AddPushAccountState.ts` — user.notifications_enabled +
  push_subscription.browserBinding, без удаления существующих подписок
- `frontend/src/features/enable-web-push/ui/web-push-prompt.tsx` — первое предложение RU/KY,
  синхронизация вне колокольчика; `frontend/public/sw.js` — проверка владельца и cookie при закрытой вкладке
- `frontend/src/shared/api/web-push.ts` — owner/epoch в Cache API, Web Locks для показа и
  мутаций подписки/сессии; регрессионные гонки в `web-push-races.test.ts`
- `backend/src/notifications/notifications.service.ts` — полный текст external_message в существующей
  таблице notification, вне колокольчика; личный GET `/api/notifications/messages/:id` в контроллере
- `frontend/src/pages/notification-message/` — `/messages/:id`, полный текст только своему получателю
- `frontend/src/pages/post-reminder/` — `/posts/:id`, пост для обычного сотрудника без прав мониторинга;
  существующий read API, без административных действий; новые ключи RU/KY notifications.message
- `WEB_PUSH.md` — эксплуатация, совместимость, проверки и ограничения; новые SQL/unit/worker-тесты рядом с кодом


## Документация проекта

| Файл | О чём | Кому |
|---|---|---|
| [`docs/ONBOARDING.md`](docs/ONBOARDING.md) | Запуск с чистой машины, грабли, переменные окружения, ветки | Новому разработчику — первым делом |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | 19 модулей бэкенда, схема данных, аутентификация, известные несоответствия | Всем |
| [`docs/ROLES.md`](docs/ROLES.md) | Права и роли, роль против должности, как добавить новое право | Всем, кто трогает доступ |
| [`docs/GITHUB-ACCESS.md`](docs/GITHUB-ACCESS.md) | Выдача и отзыв доступа к репозиторию | Владельцу |
| [`docs/DEPLOY.md`](docs/DEPLOY.md) | Автовыкатка из GitHub: конвейер, раннер на сервере, аварийный ручной путь | Всем, кто выкатывает |

---

## Обязательные уведомления (2026-11-12)

Админ создаёт уведомление для должностей; человек при входе видит модальное окно, которое закрывается только кнопкой «Сделал»; админ видит, кто сделал, а кто нет, и копирует списки.

- **Бэкенд** `backend/src/notices/`: `entities/mandatory-notice.entity.ts` (`mandatory_notice` — заголовок, текст, ссылка, `positions varchar[]` из справочника, кто создал, `archivedAt`; `mandatory_notice_ack` — отметка «Сделал» на карточку, `UNIQUE(noticeId, accountId)`), `notices.sql.ts` (получатели — действующие карточки с должностью из уведомления плюс все, кто уже отметился; что не принято — по карточке логина сессии), `notices.service.ts`, `notices.controller.ts` (`GET pending`, `POST :id/ack` — любому авторизованному; список и отчёт — `notices.view`; создать, снять — `notices.manage`). Миграция `1794200000000-MandatoryNotices`. Тесты `notices.sql.spec.ts` на настоящем PostgreSQL.
- **Права:** новый раздел каталога `notices` («Обязательные уведомления»); ни одной роли не выдан — админ-суперпользователь видит сразу.
- **Фронт:** `entities/mandatory-notice` (API, запросы — `usePendingNotices` перепроверяет при возврате на вкладку и раз в 5 минут, `recipientsText` для копирования), `features/mandatory-notice-gate` (окно без крестика/Escape/клика мимо, по одному, ждёт смены пароля по умолчанию; смонтировано в `AppLayout`), `pages/notices` (`/notices`, пункт меню «Уведомления» по `notices.view`: карточки «Сделали N из M», создание с должностями через общий `PositionsPicker`, отчёт «Не сделали / Сделали» с «Скопировать список» и «Поделиться» на телефоне, «Снять уведомление»).
- **Получатели поимённо (2026-11-12):** `mandatory_notice.accountIds int[]` (миграция `1794300000000-NoticeRecipientsByPerson`); получатели — только действующие карточки **с логином** (`HAS_LOGIN` в `notices.sql.ts`); `GET /notices/candidates` (`notices.manage`); фронт — `pages/notices/ui/people-picker.tsx`.
- **Zoom-встречи (2026-11-12):** `backend/src/zoom/` — `zoom.client.ts` (Zoom API: встреча, регистрация пачками по 30, отчёт об участниках с `include_fields=registrant_id` на каждой странице, кэш токена Server-to-Server OAuth, повтор на 401), `zoom-credentials.service.ts` (ключи в `app_setting` `zoom.*`, секрет под `CredentialCipher`), `zoom-link.ts`, `GET /zoom/status`, `PUT /zoom/credentials` (`notices.manage`). В `notices/`: `mandatory_notice.kind/zoomMeetingId/startsAt/endsAt/zoomReportAt/zoomReportError` и таблица `mandatory_notice_zoom_registrant` (миграция `1794400000000-ZoomNotices`), `zoom-notices.service.ts` (создание с регистрацией, `join` → редирект `GET /notices/:id/zoom`, `fetchReport`, `fetchDueReports`), `zoom-attendance.scheduler.ts` (каждые 10 мин), `POST /notices/:id/zoom-report`. Тесты `zoom-notices.sql.spec.ts` на PostgreSQL с подменённым Zoom. Фронт: `entities/zoom`, `pages/notices/ui/zoom-settings-dialog.tsx`, тип «Zoom-встреча» в форме, «Войти в Zoom» в окне, отчёт «Зашли / Не зашли». Инструкция — `docs/ZOOM.md`.
- **Сверка состава ПССИ (2026-11-19):** `mandatory_notice.titleKy/bodyKy/pssiRoster`, `mandatory_notice_ack.answer`, `mandatory_notice_roster_changes` (миграции `1794900000000-NoticeRosterCheck`, `1794900000001-NoticeRosterChanges`); `PSSI_ROSTER_SQL` (с командированными) в `notices.sql.ts`; `dto/ack-notice.dto.ts`, `dto/roster-changes.dto.ts`, `roster-changes.service.ts` (JSON правок в MinIO через `StorageService.putBuffer`, отдача админу). Фронт `features/mandatory-notice-gate`: `ui/mandatory-notice-gate.tsx` (окно, одна «Готово», текст со ссылками), `ui/pssi-roster.tsx` (редактор списка и окно командировки), `model/roster-draft.ts` (правки, проверки, документ, JSON), `model/use-roster-export.ts` (Word + отправка правок), `lib/roster-docx.ts` (ленивый `docx`), `lib/whatsapp.ts` (номер из `wa.me`, `[подписи]`-ссылки); `shared/ui/whatsapp-icon.tsx`; форма `pages/notices/ui/create-notice-dialog.tsx`, отчёт с JSON-правками `notice-detail-sheet.tsx`.
- `entities/config-option/ui/positions-picker.tsx` — общий выбор нескольких должностей (им же пользуется диалог блока оргструктуры).
- Mini App Telegram окна не показывает — только сайт.

## Оргструктура из блоков-подразделений (2026-11-11)

Схема — подразделения, как в приказе о структуре: «Директор» → замы → управления/отделы/сектора. Роль отвечает за доступы, должность — за штат, блок — за место на схеме; три признака независимы (разбор: роли не дают развести ветки двух замов, должность «Сот аткаруучу» — 310 человек одним блоком).

- **Схема данных:** `org_unit` (`name`, `kind` — `leadership` / `unit` / `territorial`, `positions varchar[]` — должности справочника, `parentId` self-FK `ON DELETE RESTRICT`, `sortOrder`, `staffQuota`). **Человек ЦА стоит в блоке по должности:** единственный блок с его должностью. `account.orgUnitId` (FK `ON DELETE SET NULL`) — ручное закрепление, только для исключений: должность есть у нескольких блоков (два зама с «Директордун орун басары»); закрепление сильнее должности. Должность ни у одного блока или спорная без закрепления — «без блока». Люди ПССИ в блоки не ставятся: блок `territorial` раскрывается в области (`subdivision_region`) и ПССИ (`config_option subdivision`), люди — по `pssiName`. Миграция `1794100000000-OrgUnits`: таблица, поле, начальная схема по приказу «Штат и структура 16.10.26» (12 блоков, ПССИ — под «Управлением по контролю за деятельностью ПССИ»), должности блоков — из справочника по началу названия (40 из 47 людей ЦА встают сами; без блока — «Башкы адис», IT, пресс-секретарь, завхоз), закрепление замов по имени, снятие прав `org.*`.
- **Состав блока (2026-11-13, локально, не выкачено):** `org_unit.subdivisions varchar[]` («всё подразделение» из справочника) и таблица `org_unit_member` (люди поимённо, PK `unitId+accountId`, оба FK `ON DELETE CASCADE`) вместо `account.orgUnitId` (миграция `1794500000000-OrgUnitMembers` переносит закрепления и удаляет поле). Человек в блоке, если у блока его должность (из любого подразделения), его подразделение или он добавлен поимённо; может стоять в нескольких блоках (`UNIT_MEMBERS` в `org-units.sql.ts`). «Без блока» — сотрудники ЦА ни в одном блоке. Фронт: `pages/org/ui/add-to-unit-dialog.tsx` (должность / подразделение — «всех» или «выбрать людей»; сотрудник — поиск), в панели блока — «Состав блока» и причина у каждого человека. Подчинённые одного блока — всегда в ряд (столбик для листьев на этой странице снят).
- **Бэкенд** `backend/src/org/`: `entities/org-unit.entity.ts`, `org-units.sql.ts` (CTE `members` — где стоит каждый сотрудник ЦА: закрепление → единственный блок с его должностью → без блока; блоки с числом людей и именем единственного в блоке руководства, ПССИ с числом людей, люди блока/ПССИ, кандидаты ЦА с причиной, цепочка вверх с `CYCLE`, advisory-lock правок), `org-units.service.ts` (создать/изменить — должности только из справочника, проверка круга; удалить блок без подчинённых — закрепления снимаются; закрепить/открепить — открепить можно только закреплённого), `org.controller.ts`; тесты `org-units.sql.spec.ts` на настоящем PostgreSQL.
- **Фронт:** `entities/org` (типы, API, запросы, мутации, `descendantsOf`, `totalsOf` — штат «всего» по поддереву), `pages/org/ui/unit-chart.tsx` (схема; узлы областей/ПССИ — в своих диапазонах id), `org-people-sheet.tsx` (люди блока/ПССИ; «без блока» с причиной; закрепление-исключение и открепление по `accounts.manage`), `unit-dialog.tsx` (название — свободный текст с подсказками; должности блока из справочника, спорная помечается; вид, вышестоящий, штат). В заголовке страницы — «Без блока · N» и «Добавить блок».
- **Виджет `widgets/org-tree`:** раскладка сверху вниз; `stackLeaves` — подчинённые без своих подчинённых встают столбиком посередине ряда, ветки — в ряд (`model/layout.ts`, элемент раскладки `stack`); линии связей — один SVG-путь под карточками (`layout.links` → `linkPath` в `use-tree-layout.ts`), прежние линии на псевдоэлементах для полотна сняты (на телефоне — список, его CSS-линии остались).
- **Снято:** дерево должностей (`org_position`, вид «КПД», оповещение `org.notify`, `position-resolver`, `account.positionId` в коде — таблицы и колонка остались в базе), промежуточная структура из ролей (не выкатывалась).

## Продление контрактов (2026-08-26)

Продление меняет срок существующего контракта и пишет строку в историю, а не заводит второй контракт. Прежний порядок оставлял старую запись навсегда «просроченной».

- `backend/src/contracts/entities/contract-extension.entity.ts` — история продлений (`contract_extension`)
- `backend/src/contracts/contracts.service.ts` — `extend()`; `findAll`/`viewOf` грузят связь явно
- `backend/src/contracts/dto/extend-contract.dto.ts` — только срок, номер допсоглашения и примечание
- `POST /api/contracts/:id/extend` под `contracts.manage`
- `backend/src/migrations/1785600000000-CreateContractExtension.ts`
- `frontend/src/features/manage-contracts/ui/extend-contract-dialog.tsx` — диалог с историей

---

## Доступ: роли и права (2026-08-25)

Роль перестала быть union-типом в коде и стала строкой таблицы `role`; доступ — набором прав в `role_permission`. Каталог прав живёт в коде (`backend/src/auth/permissions.ts`), распределение прав по ролям — в базе, редактируется на странице «Роли и доступы».

- `backend/src/roles/` — сущности `role` и `role_permission`, сервис с кэшем и инвариантами, контроллер, DTO
- `backend/src/auth/permissions.ts` — каталог: 9 разделов × 2 операции + `contracts.notify`, плюс восемь подписок `mail.*`
- `backend/src/auth/guards/permissions.guard.ts` — глобальный `APP_GUARD`, заменил ручной `RolesGuard`
- `frontend/src/entities/role/`, `frontend/src/features/manage-roles/`, `frontend/src/pages/roles/`

`user.role` осталась `varchar` и получила внешний ключ на `role.code` — поэтому таблицу `user` мигрировать не пришлось.

---

## Рассылки (2026-08-27)

Два разных вопроса в одном модуле `backend/src/mailings/`: **кому** уходят письма и **что** в них написано.

- `mailing-recipients.service.ts` — получатели. `recipientsFor(код)` и `subscribedIds(код, кандидаты)` для восьми встроенных рассылок (подписка роли из `role_permission`), `audienceFor({roleCodes, subdivisions})` для своих. Аудитория своей рассылки подписки **не** спрашивает: список собрал человек.
- `custom-mailing.service.ts` + `entities/custom-mailing.entity.ts` — своя рассылка: текст, аудитория, статус (`draft → scheduled → sending → sent`), счётчики.
- `custom-mailing.scheduler.ts` — минутный крон: берёт всё, чьё время наступило и что всё ещё ждёт. Не «минута в минуту» — иначе тик, пришедшийся на перезапуск контейнера, потерял бы рассылку.
- `custom-mailing.controller.ts` — под правами `mailings.view` / `mailings.manage`.
- `mailing-templates.catalog.ts` + `mailing-templates.service.ts` + `template.ts` — **что написано** во встроенных письмах. Девять редактируемых текстов (у договоров два), подстановки `{имя}`, `{ссылка}`, `{сумма}`; свой текст хранится в `mailing_template`, пустая таблица означает «всё как заводилось».
- `mailing-schedules.catalog.ts` + `mailing-schedules.service.ts` — **когда уходят** четыре встроенных письма (КПД, дни рождения, сбор, договоры). `timePassed(код, now)` отвечает только на «время наступило»; отметку «сегодня уже слали» каждый сервис проверяет свою — у сбора она месячная. Своё время хранится в `mailing_schedule`, пустая таблица означает «как заводилось».
- Время напоминаний о приходе и завершении дня здесь **не** живёт: оно своё у каждого подразделения и настраивается в «Графиках смен» на странице «Конфигурация».
- `mailings-overview.service.ts` + `mailings-overview.controller.ts` — **единый список** (`GET /mailings`): и встроенные письма, и созданные администратором, одной строкой на рассылку. Только чтение; пишут по-прежнему специализированные маршруты текстов, расписаний и своих рассылок.
- `frontend/src/entities/mailing/`, `frontend/src/features/compose-mailing/`, `frontend/src/pages/mailings/` — страница «Рассылки»: **один список без вкладок**, строка раскрывается в правку текста и времени.

Время отправки — `timestamptz`, и момент из введённых даты и времени собирает **бэкенд** по `APP_TIME_ZONE` (`instantFromZoned` в `common/time.constants.ts`): «19:00» значит 19:00 в Бишкеке, откуда бы администратор ни зашёл.

---

## Деплой (Docker) — корень проекта

Контейнеризация для запуска на одном хосте (домашний сервер / VPS). Все образы собраны и проверены.

```
control_like/
├── .github/
│   ├── workflows/deploy.yml    # CI/CD: push → backend (lint, миграции на чистом PG 17, jest, build) + frontend (lint, vitest, build); main → deploy на self-hosted раннере прода
│   └── actionlint.yaml         # метка раннера control-like-prod для actionlint
├── scripts/
│   ├── rsync-excludes.txt      # что не заливается на сервер (.env, .whatsapp-auth, …) — общий для deploy.sh и CI
│   └── server-release.sh       # на сервере: docker compose up --build → ждёт /api/health 200, иначе лог backend и exit 1
├── deploy.sh                   # аварийная ручная выкатка рабочего дерева мака (rsync + server-release.sh)
├── .env.example                # все переменные прод-стека: [обязательно]/[необязательно], что делает, как получить; секреты пустые. Сверку с кодом держит backend/src/config/env-example.spec.ts
├── docker-compose.yml          # 3 сервиса: postgres:17 + backend + frontend(nginx). Читает корневой .env
├── backend/
│   ├── Dockerfile              # multi-stage: deps(+python3/make/g++ для bcrypt/baileys) → builder(nest build) → runtime(node:24-slim)
│   ├── docker-entrypoint.sh    # прогон миграций (typeorm CLI против dist/config/typeorm.config.js) → node dist/main
│   └── .dockerignore
└── frontend/
    ├── Dockerfile              # builder(vite build) → nginx:1.27-alpine со статикой
    ├── nginx.conf              # SPA-fallback + proxy /api/ → backend:3000; /app → app.html (Mini App; прежний /kpd — туда же); HTML — Cache-Control no-cache, /assets/ — immutable на год, отсутствующий ассет — 404 (не index.html)
    └── .dockerignore
```

**Выкатка:** `git push origin main` — GitHub Actions проверяет и выкатывает сам (docs/DEPLOY.md). **Первый запуск на сервере:** `cp .env.example .env` → заполнить секреты → `docker compose up -d --build`. Веб на `:80`, миграции применяются автоматически при старте backend. Бот Telegram и Instagram — исходящие соединения, портов не требуют.

---

## Дерево проекта

> Scaffold выполнен (Vue + NestJS), фронт↔бэк соединены. Первый доменный модуль — `accounts` (CRUD инстаграм-логинов). Модули кладём как `backend/src/<feature>/` (entity + dto + service + controller + module).

```
control_like/
├── frontend/                   # React 19 + TS (Vite) — Feature-Sliced Design
│   ├── src/
│   │   ├── app/                # композиция: providers (query, router), styles, entry; miniapp.tsx — корень Telegram Mini App (вход по initData, MemoryRouter, кнопка «Назад» Telegram)
│   │   ├── pages/              # login (публичная), register (публичная саморегистрация), not-found (любой неизвестный адрес, `path="*"` вне оболочки и без входа: «Такой страницы нет» + «Перейти на главную»), home (главная "/" — лента дней рождения `widgets/birthday-carousel`; карточка «Обо мне» уехала на /profile), about-me (Обо мне — отдельная страница `/profile`, открывается из меню профиля в шапке: показывает свой Account-профиль (useMyAccount → GET /accounts/me) с фото read-only (AccountAvatar) + view↔edit для 6 безопасных полей (MyProfileEdit → PATCH /accounts/me); Instagram/Telegram/роль/статус read-only; если аккаунт не привязан (напр. admin) — карточка логина + «Профиль не привязан»), accounts (в UI называется «Пользователи» — код/роут /accounts не переименованы), monitoring (страница в виде профиля Instagram: под заголовком `widgets/instagram-profile` — аватар, @никнейм, имя и счётчики публикаций/подписчиков/подписок аккаунта компании из `GET /instagram/graph/profile`, без токена — «API не подключён»; под никнеймом админу — ЕДИНСТВЕННАЯ кнопка подключения («Подключить», пока API не подключён, затем «Подключение»; точка — статус cookie-сессии) → общий `InstagramConnectionDialog` сразу на нужной вкладке: «Официальный API», а при протухшей cookie и живом API — «Автовход»; кнопки в заголовке страницы нет; справа в шапке — «Подписки сотрудников» (диалог `SubscriptionCheck`); ниже прямо на странице, без модалки, — `MonitoredPosts` сеткой на всю ширину. Виральных видео и сбора на дни рождения здесь больше нет: видео удалены целиком 2026-11-10, сбор переехал в «Календарь»), monitoring-post (только комментарии, прямо на странице без модалки (с 2026-11-10): «кто оставил комментарий N из M», список комментариев, копирование не прокомментировавших из `nonCommenters`, подсказка при `checked: 0`; «Обновить данные» — официальный API, ошибка текстом, без диалога cookie), tasks (Задания — доска: две вкладки «Мои задания»/«Выданные мной» с бейджами непринятых, фильтр-чипы по статусу, карточки; два диалога создания — «Создать задание» и «Мне выдали задание»), task (карточка задания /tasks/:id — участники, кнопки статуса исполнителю, «Принять» выдавшему, изменение/удаление владельцам, плоская лента комментариев с опросом 15с), calendar (Календарь дней рождения /calendar — доступен ЛЮБОМУ авторизованному, не admin-only; в заголовке с правом `fund.view` — кнопка «Сбор на дни рождения» (диалог `FundPanel`, переехал с «Мониторинга» 2026-11-10; показывается во всех состояниях страницы, в т.ч. служебному логину без ПССИ): вкладки «Месяц»/«Год» через shadcn Tabs (сетки внутри TabsContent), панель месяца («В этом месяце») видна в обоих режимах и следует за выбранным месяцем; клик по человеку открывает существующий AccountDetailsDialog. **Только своё ПССИ**: каждый видит дни рождения только коллег по своему подразделению — ПССИ смотрящего берётся из `useMyAccount()`, чужие ПССИ не видны ни в какую сторону (центральный аппарат не видит регионы, регион не видит ЦА). Фильтр стоит в `usableBirthDate` и ходит через `CalendarScope {today, pssiName}`, поэтому его наследуют все функции модуля. Логин без привязанного профиля (служебный `admin`) не относится ни к одному ПССИ — вместо календаря показывается объяснение, а не чужие дни рождения. Люди без даты рождения просто не показываются — никаких напоминаний и счётчиков незаполненных дат на странице нет (решение пользователя 2026-07-31). Данные из общего useAccounts(), бэкенд не менялся), about. Виральных видео (scraper) в проекте больше нет — удалены 2026-11-10 вместе с бэкенд-модулем и таблицами.
│   │   ├── widgets/            # app-sidebar (лого + навигация Главная/Мой профиль/Пользователи/Мониторинг/О программе; фикс-рейл на lg+, drawer на мобиле), birthday-carousel (лента дней рождения на главной: прошедшие слева, сегодняшний по центру (а если никто не празднует — карточка-заглушка «Сегодня»), предстоящие справа; карточка = дата сверху + большое квадратное фото + ФИО/должность/срок; scroll-snap + CSS scroll-driven анимация подсветки центра, клик открывает AccountDetailsDialog), app-header (закреплённая сверху шапка на всех страницах: бургер и лого только на мобиле, справа «Оставить предложение» и меню профиля — «Мой профиль» и «Выйти»), accounts-table (таблица аккаунтов «Пользователи»: поиск + фильтры из `features/filter-accounts` пропсом + client-side пагинация через общий shared/ui Pagination — выбор 25/50/75/100 на страницу, диапазон и номер страницы; смена фильтра, как и поиска, возвращает на первую страницу), subscription-check / submissions-review (та же Pagination) / monitored-posts (прямо на странице «Мониторинг», сетка до 4 колонок на широком экране: форма добавления + кнопка «Обновить из Instagram» (POST /monitoring/sync — официальный API; итог ключами i18n с плюрализацией, `failed` > 0 — предупреждением) + одна общая лента постов и Reels от новых к старым, без вкладок; посты и Reels различаются цветом карточки: пост — светлая нейтральная, Reels — оранжевая со значком; превью качаются только у экрана — `MonitoredThumbnail` на `useNearViewport`) )
│   │   ├── features/           # login, switch-language (переключатель RU/KY в шапке: меняет язык i18next, пишет выбор в localStorage и в карточку сотрудника — по `account.language` бот решает, на каком языке писать), filter-accounts (панель фильтров слева на «Пользователи», закреплена при прокрутке на lg+ (`lg:sticky lg:top-[4.5rem]` — под sticky-шапкой h-14): район — `SearchableSelect` (= `pssiName`, умолчание «Центральный аппарат»), должность — открытый список строк с `input[type=radio]` внутри (умолчание «Все должности», прокрутка при переполнении, `fieldset` обязан быть `min-w-0`); у каждого варианта счётчик по выбранному району, выбор в обоих одиночный; переживает перезаход через localStorage `control-like:accounts-filters`; чистые функции подсчёта и отбора в model/filters.ts, состояние — model/use-accounts-filters.ts), add/edit/delete/toggle-account, account-subscription (бейдж статуса подписки на @ssi.gp.kg + кнопка «Обновить», компактно в ячейке таблицы), edit-account (EditAccountRow + EditAccountDialog; блок «Откомандирование» — район из справочника `subdivision` и даты, кнопка «Вернуть в своё»; тот же блок есть в edit-my-profile: командировку оформляет и кадровик, и сам сотрудник; секция «Фото» — загрузка/замена/удаление аватара, admin, мгновенный локальный превью; iPhone HEIC/HEIF конвертируется в JPEG в браузере через lazy-loaded heic2any, любое изображение даунскейлится до ≤1024px JPEG перед отправкой), account entity: AccountAvatar (фото из GET /accounts/:id/avatar через authed-fetch blob, иначе инициалы; форма — квадрат со скруглением `rounded-lg`, задана один раз в shared/ui UserAvatar и перебивается через className там, где нужно иначе — например `rounded-none` в ленте дней рождения; проп `zoomable` открывает фото крупно по нажатию через shared/ui ImageZoom — включён там, где нажимать больше не на что: карточка сотрудника, «Обо мне», список подписок, редакторы аватара. В строках-кнопках и ссылках (таблица «Пользователи», лента дней рождения, меню профиля, превью постов и reels) НЕ включается: вложенная кнопка сломала бы разметку и отобрала у строки её собственное действие), account-details (read-only диалог полной инфы по клику на строку), submit-account (публичная форма /register: «Дата рождения» — DatePicker, обязательна, будущая и до 1900 запрещены (isAcceptableBirthDate); WhatsApp — PhoneInput; черновик читается поле за полем, лишнее из старых черновиков выпадает; последнее поле — пароль для входа (PasswordInput, от 6 символов), он в localStorage-черновик НЕ пишется; регистрация заканчивается в одну сессию — заданный здесь пароль снимает мастер первого входа. Отправка сама открывает бота: вкладка создаётся синхронно в обработчике клика (открытая после ответа сервера, она уже не связана с жестом и гибнет в блокировщике), адрес подставляется ответом; TelegramStep только ждёт подтверждения (polling через useSubmissionStatus), кнопка «Открыть Telegram» остаётся ровно на случай, когда вкладку не дали открыть или её успели закрыть → бот ловит identity → «Заявка отправлена»), instagram-connection (модалка подключения Instagram: вкладки «Автовход» / «Вручную» / «Официальный API» (instagram-graph-form — статус токена + вставка нового), вкладка управляемая — `tab` в shared/store; `setOpen(true)` без вкладки открывает «Автовход», закрытие вкладку не трогает; промежуточного тела плитки (instagram-connection-body) больше нет — диалог открывает кнопка в шапке профиля на «Мониторинге»; диалог монтируется в AppLayout и авто-открывается при 401 от Instagram; ручной карточки-входа больше нет — home стал «Обо мне»), change-password (форс-диалог смены пароля: монтируется в AppLayout, показывается пока `session.mustChangePassword`, нельзя закрыть), account-setup (мастер первого входа: открывается при mustChangePassword или непустом missingProfile; закрыть нельзя только при временном пароле, профиль можно отложить; дата рождения спрашивается DatePicker, когда её нет; model/setup-draft хранит поля профиля в sessionStorage — пароли туда НЕ попадают), manage-users (AccountRoleSelect — дропдаун роли в столбце «Роль» таблицы «Пользователи»; каждый человек по умолчанию «Пользователь», повышение до «Администратор» создаёт логин на бэке через PATCH /accounts/:id/role; свою роль менять нельзя; роль переименовывается карандашом в списке ролей (RenameRoleDialog — меняется только название, код показан отключённым полем: на него ссылается user.role); у роли есть переключатель «Сдают КПД» (`role.writesKpd`, по умолчанию включён) — выключенная роль не получает утренний вопрос бота, а в ленте КПД её людям пишется «КПД по должности не требуется»; роль владельца системы (`user.isOwner`) не меняет никто, включая других администраторов — селект и кнопка удаления у него заблокированы, кнопка через `aria-disabled` ради подсказки). theme-toggle УДАЛЁН (приложение dark-only, `<html class="dark">` в index.html, переключателя нет)
│   │   ├── entities/           # session (auth), account, health, monitoring (posts: api/queries/mutations + карточка (число комментариев, «Комментарии обновлены» по `commentsCheckedAt`, одна кнопка — «Напомнить о комментарии») + MonitoredThumbnail (превью качается один раз, пропа version нет); detail отдаёт `checked`, `comments`, `nonCommenters` — список не прокомментировавших считает сервер; `SyncResult.failed`; refresh/add/sync перечитывают кеш в onSettled — бэкенд пишет данные и при ответе-ошибке (sync — ещё и статус официального API); при commentsCheckedAt === null — «комментарии ещё не проверялись»; лайков нет нигде), submission (заявки на регистрацию + submissionConflictCode — читает код из тела 409, чтобы форма показала «вы уже подали заявку» вместо ошибки), instagram (status/cookies/credentials + graphStatus/updateGraphToken официального API + profile/useInstagramProfile и InstagramProfileAvatar — аватар компании authed-blob через бэкенд, CDN Instagram чужим страницам картинки не отдаёт), task (Task/TaskStatus/TaskBox: api/queries/mutations + TaskCard + StatusBadge + isOverdue + permissions.ts — зеркало серверных прав). Фичи: create-task (один диалог на оба направления через prop mode), edit-task, delete-task, task-status, task-comments; виджет instagram-profile (шапка «Мониторинга» в виде профиля Instagram; кнопки справа приходят пропом `actions` от страницы)
│   │   │                         # Nav: sidebar-content NAV_ITEMS +«Задания» (/tasks, ClipboardList), +«Календарь» (/calendar, CalendarDays — без adminOnly). Отдельной страницы /fund НЕТ: сбор живёт плиткой на admin-only дашборде /monitoring
│   │   │                         # entities/account/lib/birthdays.ts — вся календарная логика чистыми функциями (React внутри нет, «сегодня» приходит аргументом): birthdaysByDay / monthBirthdays / turningAge / todayInAppZone / birthdayCountsByMonth / birthdayDaysByMonth. Контекст смотрящего передаётся объектом `CalendarScope {today, pssiName}` (пара всегда ходит вместе — code-quality: >4 параметров → объект). Правила: разбор ISO только через split (new Date('YYYY-MM-DD') = UTC-полночь → сдвиг на день западнее UTC), «сегодня» в APP_TIME_ZONE, 29 февраля → 28-е в невисокосный год, исключаются чужие ПССИ, isActive:false и непригодные даты (битые + год из будущего)
│   │   │                         # entities/account/lib/taken-errors.ts — isPhoneTakenError / isLoginTakenError: однострочные обёртки над shared/api `hasConflictCode(error, code)` (409 + `body.code` PHONE_TAKEN / LOGIN_TAKEN), формы добавления, правки и одобрения заявки показывают fields.phoneTaken / fields.loginTaken раньше общего «дубликата»
│   │   │                         # features/add-account/model/create-error.ts — createAccountErrorText: отказ заведения карточки → ключ i18n (PHONE_TAKEN → fields.phoneTaken, LOGIN_TAKEN → fields.loginTaken, прочий 409 → accounts.add.duplicate) или текст ошибки как есть
│   │   │                         # widgets/birthday-calendar — MonthGrid (недели с Пн, чипы «аватар + фамилия»), YearGrid (12 мини-месяцев со счётчиками и точками, БЕЗ аватаров — иначе тянулись бы фото всех сотрудников), MonthPanel («В этом месяце» — дни рождения выбранного месяца по возрастанию числа; относительная подпись «сегодня»/«завтра»/«через N …» только для ближайших дат, для прошедших чисел и далёких месяцев молчит), ViewSwitch (только TabsList; Tabs.Root и TabsContent — на странице)
│   │   ├── shared/             # api (fetch client), config (env+queryClient), store (zustand: instagram-modal — open + tab 'auto'|'manual'|'graph'), lib (image.ts — HEIC→JPEG + даунскейл ≤1024px, для аватаров; cn, phone +996, instagram/telegram username + latin-фильтры ввода, phone (formatKgPhoneInput(value, 'end'|'middle') → «+996 (XXX) XX-XX-XX» или null = отклонить правку: при дописывании в конец срезаются «00» перед 996, «996» при >9 цифрах (номер, набранный с кодом страны), ведущие нули; в середине ничего не срезается; больше 9 цифр — отказ, не обрезка; kgPhoneFormValue — сохранённый номер только если канонический, иначе null; formatKgPhoneNational — то же без кода для поля с аддоном), masked-input (caretAfterDigits/digitsBeforeCaret — каретка по числу цифр), birth-date + formatBirthDate + isAcceptableBirthDate (зеркало @IsBirthDate), plural → pluralDays на Intl.PluralRules('ru') — возвращает ТОЛЬКО форму слова, «сегодня»/«завтра» собирает вызывающий), ui (shadcn + PrefixedInput — визуальный @-префикс + PhoneInput — InputGroup с неизменяемым аддоном «+996», маска «(XXX) XX-XX-XX», каретка на той же цифре, атрибуты (id/aria-*/autoComplete) уходят во внутренний input; во всех полях телефона + WhatsappLink — номер телефона ссылкой на чат wa.me: цифры без плюса, без номера тире вместо пустой ссылки, клик не всплывает в строку таблицы; helper whatsappChatUrl в lib/phone.ts)  — i18n убран, текст русскими литералами прямо в компонентах
│   │   ├── main.tsx            # вход приложения (index.html)
│   │   └── miniapp-main.tsx    # вход Telegram Mini App (app.html): своя сборка — КПД, задания, чаты без админки
│   ├── e2e/                    # Playwright (smoke; miniapp — Mini App открывается своей точкой входа и не тянет чужих страниц)
│   ├── index.html              # страница приложения
│   ├── app.html                # страница Telegram Mini App: SDK telegram-web-app.js синхронно в <head>, только здесь
│   ├── components.json         # shadcn (radix-nova, → @/shared/ui)
│   ├── vite.config.ts          # react + tailwind v4 + alias @ + dev-proxy /api; два входа сборки — index.html и app.html (dev сам отдаёт /app → app.html)
│   ├── vitest.config.ts
│   └── package.json
│   # FSD import rule: слои импортируют только вниз
│   # (app → pages → widgets → features → entities → shared)
├── backend/                    # NestJS 11 + TypeORM 1.0 + pg
│   ├── src/
│   │   ├── fund/              # Сбор на дни рождения. fund_setting (СИНГЛТОН id=1: одна сумма и один QR на всю организацию — раньше было по ПССИ, заменено) + fund_contribution (period 'YYYY-MM' + чек, @Unique(period, accountId), FK на account с CASCADE)
│   │   │   ├── fund-settings.service.ts     # get/setAmount/setQr/configured(); наружу флаг hasQr, а не qrMime. configured() = null, пока не заданы И сумма, И QR
│   │   │   ├── fund-collection.service.ts   # @Cron('30 9 * * *') — ЕЖЕДНЕВНО, а не 1-го числа: месячный крон при рестарте в ту минуту отменил бы сбор на месяц; отметка периода в app_setting (fund_collection_last_notified_period) держит идемпотентность и догоняет пропуск. 09:30, а не 09:00 — поздравления там же, а троттлинг пер-сервисный (~20 msg/s каждый), вместе пробили бы лимит Telegram ~30. periodOf() считает 'YYYY-MM' в APP_TIME_ZONE: через UTC первые 6 часов месяца ушли бы в предыдущий период. **Получатели — только НЕ заплатившие** (активные + telegramChatId минус те, чей взнос за период уже записан): фильтр общий и для крона, и для ручной кнопки. Отметку периода проверяет ТОЛЬКО runDaily(); notifyForPeriod() её не смотрит — ручная рассылка повторяема (POST /fund/notify), и дважды за один взнос человека всё равно не потревожит. Исход разобран на варианты NotifyOutcome (sent/nobody-to-notify/not-configured/telegram-disabled) вместо трёх неразличимых нулей {sent:0,failed:0}
│   │   │   ├── fund-receipts.service.ts     # приём чека: chatId → аккаунт (fail-closed), сбор не настроен → отказ, повторный чек за период ЗАМЕНЯЕТ прежний
│   │   │   ├── fund-contributions.service.ts # список взносов за период и отдача чека. Весь контроллер под @Roles('admin') на КЛАССЕ — сбор администрируется с admin-only дашборда
│   │   │   └── fund.module.ts               # импортирует TelegramSenderModule (лист), НЕ TelegramModule — обратный импорт дал бы цикл
│   │   ├── birthdays/         # Ежедневная Telegram-рассылка поздравлений (@nestjs/schedule, ScheduleModule.forRoot() в app.module)
│   │   │   ├── birthday-date.util.ts             # APP_TIME_ZONE='Asia/Bishkek', todayInZone (день считается по Бишкеку, не по UTC), birthdayFallsOn (29 февраля → 28-е в невисокосный год), разбор ISO только через split
│   │   │   ├── birthday-notifications.service.ts # @Cron('0 9 * * *', {timeZone}); отбор в памяти: активные → у кого сегодня ДР → коллеги ТОГО ЖЕ ПССИ, кроме самого именинника, только с telegramChatId. Отметка «за какой день разослано» в app_setting (birthday_notifications_last_sent_on) — защита от повторной отправки после рестарта; ставится и в дни без именинников. notifyForToday(now) принимает момент аргументом → тестируется без подмены таймеров
│   │   │   └── birthdays.module.ts               # Account repo + SettingsModule + TelegramSenderModule
│   │   ├── auth/              # JWT-аутентификация (httpOnly cookie), без регистрации
│   │   │   ├── dto/login.dto.ts          # phone (маска «+996 (XXX) XX-XX-XX» → +996XXXXXXXXX, KYRGYZSTAN_PHONE_REGEX) + password
│   │   │   ├── dto/complete-setup.dto.ts # мастер первого входа: newPassword? + fullName?/position?/birthDate? (@IsBirthDate) — независимы, показываются по разным условиям
│   │   │   ├── decorators/               # @Public(), @CurrentUser()
│   │   │   ├── guards/jwt-auth.guard.ts  # глобальный APP_GUARD (всё защищено)
│   │   │   ├── strategies/jwt.strategy.ts # токен из cookie access_token; на КАЖДОМ запросе проверяет, что логин жив И не отключён (disabledAt) — так удаление сотрудника обрывает уже открытую сессию
│   │   │   ├── auth.controller.ts        # POST /api/auth/login|logout|setup, GET /api/auth/me. login и me отдают SessionUser (= AuthenticatedUser + missingProfile)
│   │   │   ├── auth.service.ts           # Вход по номеру телефона: первым шагом синхронный LoginAttemptLimiter.consume (до первого await — иначе параллельные запросы проскакивали лимит, а разница 401/429 выдала бы, чей номер заведён), затем accounts.findLoginUsernameByPhone (только isActive, ровно одно совпадение, иначе null → users.spendPasswordCheck), users.verifyLoginPassword. Каждый отказ — один и тот же 401 «Неверный номер или пароль» ровно с одной проверкой bcrypt; успех сбрасывает счётчик. toSessionUser() добавляет missingProfile отдельным запросом — НЕ в AuthenticatedUser. completeSetup() меняет пароль и пишет недостающие поля профиля через updateMyProfile
│   │   │   ├── auth.service.spec.ts
│   │   │   ├── login-attempt-limiter.ts  # лимит попыток входа по номеру в памяти процесса: consume засчитывает попытку сразу, 11-я за 15 минут без успеха → 429 {code: LOGIN_RATE_LIMITED} до конца окна, recordSuccess обнуляет; время — параметром методов; истёкшие окна вычищаются на каждой попытке (перебор чужих номеров не растит Map)
│   │   │   └── auth.module.ts            # JwtModule + PassportModule + AccountsModule (резолв номера) + LoginAttemptLimiter
│   │   ├── users/             # User entity + UsersService (lookup для auth + CRUD) + UsersController (/users/me любому; /users list/create/delete — @Roles('admin'))
│   │   │   ├── entities/user.entity.ts   # username unique, passwordHash (select:false), disabledAt (аккаунт удалён — вход и сессия закрыты; строку не удаляем: на неё каскадом завязаны task/task_comment/proposal)
│   │   │   ├── users.service.ts          # disableLogin (зовёт accounts.remove), ensureLoginUser перевыдаёт отключённый логин с нуля (новый временный пароль + роль user), verifyLoginPassword — одна проверка bcrypt на любой исход, незаведённый/отключённый логин заводится только после верного временного пароля, spendPasswordCheck — проверка той же стоимости для отказа без логина (хеш временного пароля в памяти, прогрев в onModuleInit), findAssignable не предлагает отключённых
│   │   │   └── users.module.ts
│   │   ├── accounts/          # CRUD инстаграм-логинов
│   │   │   ├── dto/           # create/update DTO (class-validator + @Transform)
│   │   │   ├── entities/      # account.entity.ts (username unique, fullName, pssiName (Название ПССИ, NOT NULL default 'Центральный аппарат'), birthDate (дата рождения ISO YYYY-MM-DD, null), telegramUsername (тег в TG-группе), telegramChatId (ЛС-рассылка, ставится на /start), phone +996 NOT NULL — ключ входа, частичный индекс IDX_account_phone_active WHERE "isActive", без уникальности, isSubscribed/subscriptionCheckedAt — подписка на @ssi.gp.kg)
│   │   │   ├── accounts.controller.ts   # /api/accounts (список отдаёт role + hasAvatar каждого; + GET/PATCH /me — self-service профиль (любой авторизованный, БЕЗ @Roles; объявлены ВЫШЕ /:id, иначе ParseIntPipe 400 на "me"): GET /me → свой аккаунт+hasAvatar или null(200); PATCH /me → правка своих безопасных полей через UpdateMyProfileDto; + PATCH /:id/role назначает роль, создаёт логин при первом повышении; + POST/DELETE /:id/avatar — загрузка/удаление фото аватара (admin, multipart, ≤3МБ, image/*), GET /:id/avatar — отдаёт байты; + POST /:id/subscription/refresh). account.entity: avatar bytea (select:false) + avatarMime
│   │   │   ├── dto/update-my-profile.dto.ts   # self-service: ТОЛЬКО fullName/pssiName/position/birthDate/phone (без username/telegram/isActive/role). forbidNonWhitelisted → 400 на любое чужое поле = граница безопасности
│   │   │   ├── accounts.service.ts   # CRUD + refreshSubscription (точечная проверка подписки) + findByLoginUsername (обратный loginUsernameFor: telegram===login, иначе username===login && telegram IS NULL) + getMyProfile (аккаунт+hasAvatar|null) + updateMyProfile (правит 6 безопасных полей, 404 если не привязан) + findSingleActiveByPhone (одно правило поиска по номеру: только isActive, ровно одна; им пользуются findLoginUsernameByPhone и linkTelegramChatByPhone → linked|not_found|ambiguous) + linkTelegramChatToAccount (привязка к уже известной карточке — одобрение заявки; переносит только chat id, хэндл проверен в create; привязки по Instagram-логину нет) + assertLoginKeyFree (ключ логина `telegramUsername ?? username` не занят ни логином, ни другой карточкой, `lower(btrim(col, LOGIN_TRIM_CHARACTERS))` через Raw — тот же набор, что JS trim; зовут create (`CreateAccountOptions.allowDisabledLogin`: по умолчанию true — админ перевыдаёт отключённый логин вернувшемуся; одобрение заявки передаёт false — иначе заявитель унаследовал бы задачи/чаты/push удалённого), update и linkTelegramChat при смене ключа — ДО записи)
│   │   │   ├── login-taken.exception.ts # LoginTakenException — 409 {code: 'LOGIN_TAKEN'}: ключ логина у другого человека (бот отвечает своим текстом, фронт — fields.loginTaken)
│   │   │   ├── accounts.service.spec.ts # unit (mock repo)
│   │   │   ├── login-key.sql.spec.ts    # assertLoginKeyFree на настоящем PostgreSQL: ненормализованные ключи, ветка «Instagram только без Telegram», привязка на занятый ключ не пишет строку
│   │   │   └── accounts.module.ts
│   │   ├── settings/          # generic key/value runtime-конфиг (БД), кэш в памяти
│   │   │   ├── entities/app-setting.entity.ts  # app_setting (key PK, value)
│   │   │   ├── settings.service.ts             # get/getMany/set/setMany + onModuleInit-кэш
│   │   │   ├── settings.service.spec.ts
│   │   │   └── settings.module.ts
│   │   ├── instagram/        # +credential-cipher (AES-256-GCM, ленивый ключ), instagram-credentials.service, instagram-password (enc_password через libsodium crypto_box_seal), instagram-login.service (7 шагов + SSE + гвард автовхода), device.constants (общий отпечаток устройства)         # клиент приватного IG API (cookie-auth, куки в settings)
│   │   │   ├── dto/update-cookies.dto.ts # обновление кук (sessionid/csrftoken обязательны)
│   │   │   ├── instagram.cookies.ts     # канон полей кук (сервис/миграция/DTO)
│   │   │   ├── instagram.util.ts        # extractShortcode
│   │   │   ├── instagram.util.spec.ts
│   │   │   ├── instagram.service.ts     # isFollowerOf (поиск по followers цели — статус подписки) + checkConnection + downloadImage (превью, им же качает MonitoringGraphService) + fetchWebProfile→resolveUserId/getProfileBiography. Поиск Reels по хештегу (searchHashtagReels, мобильные заголовки) удалён вместе с «Виральными видео». Посты/метаданные/комментарии через закрытое API УДАЛЕНЫ — они идут через instagram-graph/
│   │   │   ├── instagram.service.spec.ts
│   │   │   ├── instagram.controller.ts  # GET /status, GET/PATCH /cookies
│   │   │   └── instagram.module.ts      # exports InstagramService, InstagramCredentialsService, CredentialCipher (для токена Graph)
│   │   ├── instagram-graph/   # официальный Instagram API (Instagram API with Instagram Login, graph.instagram.com/v27.0) — посты и комментарии аккаунта компании; см. docs/INSTAGRAM_GRAPH.md
│   │   │   ├── instagram-graph.client.ts        # тонкий клиент на fetch: getMe/getProfile (никнейм, имя, аватар, followers/follows/media_count; пустой счётчик — null, не 0)/listMedia/getMedia/listComments (все страницы + replies, догрузка /{comment-id}/replies, предохранитель 200 страниц; комментарий без автора пропускается с warn по id)/refreshToken; таймаут 20 с; токен только в query, нигде не логируется (redact в текстах ошибок, paging.next не используется)
│   │   │   ├── instagram-graph.errors.ts        # code 190 → InstagramGraphTokenInvalidException (503 INSTAGRAM_GRAPH_TOKEN_INVALID), 4/17/32/613 → InstagramGraphRateLimitException (503 INSTAGRAM_GRAPH_RATE_LIMIT), прочее → InstagramGraphRequestError (502); InstagramGraphNotConfiguredException (503 INSTAGRAM_GRAPH_NOT_CONFIGURED). 401 наружу не отдаётся никогда
│   │   │   ├── instagram-graph.types.ts         # сырые ответы Graph + нормализованные GraphMedia/GraphComment
│   │   │   ├── instagram-graph-token.service.ts # app_setting instagram.graph.{token(шифр CredentialCipher),user_id,username,token_refreshed_at,token_expires_at,last_sync_at,last_error,refresh_error}; getStatus (токен НЕ расшифровывает), requireToken, save (проверка /me, сверка с subscription.target_username, 400 на недействительный токен, refresh не зовёт — Meta отказывает токенам <24 ч), refreshIfDue (первое продление — токен старше суток, далее — старше 7 дней; ошибка продления пишется здесь же в отдельный refresh_error, стирают её только успешное продление и save); save и refreshIfDue идут строго по очереди (in-process очередь промисов — продление старого токена не перетрёт ни новый токен, ни его статус); recordSync(ok|partial|failed) → last_sync_at/last_error; ошибки шифра → 503
│   │   │   ├── instagram-graph-token.scheduler.ts # @Cron 04:00 Asia/Bishkek → refreshIfDue; ошибку в refresh_error пишет сам сервис, тут только лог; тик не падает
│   │   │   ├── instagram-graph-profile.service.ts # профиль аккаунта компании для шапки «Мониторинга»: getProfile/getPicture, кэш в памяти 15 мин (PROFILE_TTL_MS) + сброс при смене аккаунта токена, один запрос в Graph на параллельных вызывающих; аватар качается через InstagramService.downloadImage (не скачался — hasPicture:false, счётчики всё равно отдаются); ошибки Graph уходят как есть, без подмены устаревшим профилем
│   │   │   ├── instagram-graph.controller.ts    # GET /api/instagram/graph/status, PUT /api/instagram/graph/token (оба monitoring.manage); GET /api/instagram/graph/profile и /profile/picture (monitoring.view — профиль публичен в самом Instagram)
│   │   │   ├── dto/update-graph-token.dto.ts    # token: trim, 20–1000 символов
│   │   │   └── instagram-graph.module.ts        # imports Settings + Instagram (CredentialCipher); exports клиент и token-сервис
│   │   ├── monitoring/        # посты аккаунта компании и комментарии сотрудников под ними — только официальный API (MonitoringGraphService); лайков нет
│   │   │   ├── dto/add-post.dto.ts      # postUrl (IG url regex)
│   │   │   ├── entities/monitored-post.entity.ts  # shortcode unique, igMediaId unique (ID публикации в Graph; null — не сопоставлен), thumbnail bytea, comments jsonb (снимок комментов наших аккаунтов, commentedAt — unix-секунды), commentCount int, commentsCheckedAt (null — комментарии не проверялись). mediaId/likers/likersFetched/totalLikes/lastCheckedAt удалены миграцией 1793500000000
│   │   │   ├── monitored-post.util.ts             # buildPostUrl + mediaTypeFromUrl — общие для MonitoringService и MonitoringGraphService (отдельный файл, иначе цикл импортов)
│   │   │   ├── monitoring-graph.service.ts        # единственное место работы мониторинга с Graph: pollRecent (общий прогон крона и кнопки, in-process флаг → 409, listMedia(25) + upsert по shortcode, затем комментарии постов igMediaId IS NOT NULL AND (takenAt ≥ now−14д OR commentsCheckedAt IS NULL); изоляция ошибок по посту, прерывание на лимите/токене, итог в recordSync), refreshPost (Graph-шаг ручных create/refresh), resolveOwnMedia (до 10×50 публикаций, иначе 422), upsertMedia (insert + перечитать победителя гонки). Единственный писатель строки: вставка без mediaId + repo.update только с явным набором Graph-колонок (поле, не пришедшее из Graph — caption/takenAt/comments_count — не перезаписывается)
│   │   │   ├── monitoring-graph.scheduler.ts      # @Cron */15 Asia/Bishkek → pollRecent; без токена — debug и выход; 409 — debug; прочее — error-лог, тик не падает
│   │   │   ├── monitoring.service.ts    # create (существующий → refresh; новый → resolveOwnMedia (422 до записи) → upsertMedia → Graph-шаг)/refresh (refreshFromGraph: graph.refreshPost → toDetail; ошибка Graph пробрасывается как есть)/sync (= MonitoringGraphService.pollRecent)/list (сводка без аккаунтов: id, shortcode, postUrl, mediaType, caption, hasThumbnail, commentCount, commentsCheckedAt)/detail (+ checked, comments, nonCommenters по username)/remove/thumbnail + getNonCommenters (для /comments; neverChecked = commentsCheckedAt === null) + remindNonCommenters (напоминание ТОЛЬКО не прокомментировавшим по mail.comments; commentsCheckedAt === null = отказ never-checked; признак именно commentsCheckedAt, а НЕ пустой снимок — снимок хранит комментарии только наших активных аккаунтов). Определение «не оставил комментарий» одно на всех — private nonCommenterAccounts(): /comments, кнопка рассылки и detail.nonCommenters
│   │   │   ├── monitoring.service.spec.ts
│   │   │   ├── monitoring.controller.ts # /api/monitoring (+ POST /sync — посты и комментарии через официальный API, тот же прогон, что крон каждые 15 минут; SyncResult {imported,skipped,seen,failed}; во время прогона крона — 409; /:id/thumbnail binary; /:id/remind-comments — только не прокомментировавшим, исход разобран на RemindCommentsOutcome (sent{recipients,failed,unreachable}/everyone-commented/never-checked/nobody-reachable), считается по сохранённому снимку БЕЗ похода в Instagram). monitored_post.mediaType 'post'|'reel'
│   │   │   └── monitoring.module.ts     # forFeature([MonitoredPost]); imports InstagramModule (downloadImage превью), InstagramGraphModule, Notifications/Mailings (напоминание о комментарии); providers MonitoringService/MonitoringGraphService/MonitoringGraphScheduler; exports MonitoringService (для TelegramModule)
│   │   ├── submissions/      # публичная саморегистрация → подтверждение через Telegram-бот (deep-link) → модерация (bio-code flow dormant)
│   │   │   ├── dto/create-submission.dto.ts       # fullName/whatsapp(+996)/pssiName/position/birthDate(@IsBirthDate, обязательна)/password/instagramUsername (Telegram НЕ вводится — ловится ботом)
│   │   │   ├── dto/verify-submission.dto.ts       # только instagramUsername (код — в био, не вводится) [dormant bio-code]
│   │   │   ├── entities/account-submission.entity.ts  # status awaiting_code|awaiting_telegram|pending|approved|rejected + verificationCode/... + telegramChatId(bigint)/telegramUsername/telegramDeepLinkToken (ловятся при /start)
│   │   │   ├── submissions.service.ts             # createAndAwaitTelegram(паркует + deep-link + bcrypt-хэш выбранного пароля)/linkTelegram(бот ловит identity→pending, токен НЕ обнуляется)/getStatusByToken(polling)/approve(→Account + переносит chatId + переносит пароль на логин через UsersService.applyChosenPassword, снимая mustChangePassword; временный 123456 уходит в письмо только заявкам без своего пароля)/reject(затирает хэш)/remove; requestCode/verify (dormant bio-code). assertNotAlreadyApplied — повтор ловится по номеру (accounts.hasActiveWithPhone → ALREADY_REGISTERED; незавершённая заявка awaiting_telegram|pending с тем же whatsapp или instagramUsername → ALREADY_SUBMITTED — linkTelegram подменяет номер); linkTelegram принимает только +996-номер из контакта (иначе foreign_phone), не номер действующего (phone_taken) и не номер другой незавершённой заявки (already_submitted) — заявка ждёт, 409 с кодом ALREADY_SUBMITTED|ALREADY_REGISTERED|INSTAGRAM_TAKEN; findAll отдаёт и awaiting_telegram (модератор их видит и может принять)
│   │   │   ├── submissions.service.spec.ts
│   │   │   ├── submissions.controller.ts # POST / (@Public, вернуть {token,telegramLink}), GET status/:token (@Public polling), request-code|verify (dormant), list/approve/reject/delete под auth
│   │   │   └── submissions.module.ts     # imports InstagramModule + AccountsModule; exports SubmissionsService (для TelegramModule)
│   │   │   ├── ig-reels.types.ts                  # узкие типы для парсинга динамичного IG sections-ответа (без any)
│   │   │   # instagram.service.ts +searchHashtagReels (POST tags/<tag>/sections/, webXhrHeaders+mobile fallback, reuse cookies/wwwClaim)
│   │   ├── telegram/         # Telegram-бот (grammY, long-polling)
│   │   │   ├── bot-commands.ts               # команды сотрудника в меню бота (/chat, /day, /newpassword, /link; ru + ky) — setMyCommands на старте
│   │   │   ├── telegram-bot.service.ts       # grammY Bot: lifecycle + guard'ы команд (управление — личка+ALLOWED_IDS, /comments — ALLOWED_GROUP_IDS), /start: с payload-токеном → deep-link handshake заявки, иначе регистрация сотрудников, syncMenuButtons (кнопка меню «Открыть» живёт на стороне Telegram и кнопка чата перекрывает дефолтную — при старте раскатывается по всем привязанным чатам, иначе смена адреса Mini App доходит только до тех, кто напишет /start; пустой MINIAPP_URL ставит commands, а не оставляет прошлый адрес); /day и /chat — inline-кнопки web_app (с кнопки клавиатуры Mini App не получает initData)
│   │   │   ├── telegram-commands.service.ts  # чистая логика команд: /add[@tg]/list/remove/comments (на LoginTakenException — «логин занят», не «уже в списке») + linkByPhone({linked, message}: при not_found/ambiguous/LOGIN_TAKEN бот (linkBySharedPhone) только объясняет, что делать — привязки по Instagram-логину нет)/linkByToken ({ok, message} | null; LOGIN_TAKEN → ok:false, не null — иначе бот принял бы токен за заявку)/completeTelegramHandshake(deep-link заявки, reuse SubmissionsService) (reuse Accounts/Monitoring/Submissions). /check и /notify удалены вместе с лайками
│   │   │   ├── password-command.ts           # `/newpassword` (+ кириллический алиас `/новый-пароль` через bot.hears — Telegram считает командой только латиницу): разбор пароля, тексты ответов, PasswordAttemptLimiter (5 за 10 мин на чат — против прогона bcrypt). Сам хендлер — handlePasswordCommand в telegram-bot.service: только личка (в группе пароль увидели все, бот там удалить его не может), сообщение с паролем удаляется ДО обращения к базе; не удалилось — пароль всё равно меняется, но ответ просит удалить вручную
│   │   │   ├── telegram.formatter.ts         # форматирование ответов (список аккаунтов, не оставившие комментарий)
│   │   │   ├── telegram-reminder.util.ts     # reminderValues — подстановки (обращение/имя/ссылка) для шаблона mail.comments
│   │   │   ├── telegram-sender.ts            # интерфейс TelegramSender + токен TELEGRAM_SENDER (для DI без цикла)
│   │   │   ├── telegram-sender.service.ts    # отправка ЛС через grammY Api (без поллинга); used by MonitoringService.remindNonCommenters
│   │   │   ├── telegram-sender.module.ts     # bind TELEGRAM_SENDER, exports (imported by MonitoringModule)
│   │   │   └── telegram.module.ts            # imports Accounts/Kpd/Fund/MiniApp/Monitoring/Submissions/Users (Likes/Mailings/Notifications убраны вместе с /check и /notify)
│   │   ├── whatsapp/         # WhatsApp-шлюз (Baileys, неофициальный WhatsApp Web) для рассылки напоминаний
│   │   │   ├── whatsapp.gateway.ts      # интерфейс WhatsappGateway + токен WHATSAPP_GATEWAY (без импорта baileys — для DI/тестов)
│   │   │   ├── whatsapp.util.ts         # phoneToJid/randomDelayMs/capRecipients (чистые, тестируемые)
│   │   │   ├── whatsapp.util.spec.ts
│   │   │   ├── whatsapp.service.ts      # Baileys lifecycle (opt-in WHATSAPP_ENABLED, QR-пейринг, реконнект, анти-бан очередь sendText)
│   │   │   ├── whatsapp.controller.ts   # GET /api/whatsapp/status
│   │   │   └── whatsapp.module.ts       # bind WHATSAPP_GATEWAY → WhatsappService, exports токен
│   │   ├── common/           # +cross-origin-protection.ts (изменяющий запрос или рукопожатие сокета с чужого сайта → 403/отказ: Sec-Fetch-Site, иначе Origin против Host — кука Mini App межсайтовая, решать по ней нельзя; подключено в main.ts и realtime/io-adapter.ts). +validation-pipe.options.ts (VALIDATION_PIPE_OPTIONS — общий контракт валидации для main.ts и спеков, которые собирают тот же pipe; два литерала разъехались бы). shared константы: instagram regex (username + post URL), phone regex (+996 KG), telegram.constants (username regex 5–32 + normalizeTelegramUsername), phone.constants (+formatKgPhone — «+996 (509) 31-13-22» для текстов бота), birth-date.constants (дата рождения — ISO YYYY-MM-DD + normalizeBirthDate) и birth-date.validator (@IsBirthDate: настоящая дата, не раньше 1900-01-01, не позже сегодня по APP_TIME_ZONE)
│   │   ├── config/
│   │   │   ├── typeorm.config.ts  # DataSource + опции (для Nest и CLI миграций)
│   │   ├── migrations/        # TypeORM миграции (CreateAccount, CreateUser+seed admin, AddAccountPhone, SeedInstagramSettings, CreateMonitoredPost, AddMonitoredPostCommentCount, CreateAccountSubmission, AddSubmissionVerification, RenameSubmissionCodeColumn, CreateMonitoredPostSnapshot, AddMonitoredPostComments, AddAccountSubscription+seed subscription.target_username, AddAccountTelegramUsername, AddAccountTelegramChatId, AddAccountPssiPinBirthDate, RenameSubmissionDepartmentAddPssiFields, CreateCvApplication, AddCvPersonalAndServiceRecord, …, AddMonitoredPostGraphFields (igMediaId unique + commentsCheckedAt, backfill из lastCheckedAt), DropMonitoredPostLikes 1793500000000 (DROP monitored_post_snapshot + likers/likersFetched/totalLikes/lastCheckedAt/mediaId; down — структура и mediaId из shortcode, без данных), DropLikesMailing 1793500000100 (mail.likes из role_permission и mailing_template; down — снова выдаёт подписку всем ролям))
│   │   ├── app.module.ts      # ConfigModule + TypeOrm + Throttler + Users/Auth/Accounts/Submissions/Telegram/Whatsapp/... + APP_GUARD(JwtAuthGuard, ThrottlerGuard)
│   │   ├── app.controller.ts  # GET /api (под auth), GET /api/health (@Public — для liveness-проб)
│   │   ├── app.service.ts
│   │   └── main.ts            # cookie-parser, /api prefix, CORS(credentials), ValidationPipe
│   ├── test/                  # e2e (Supertest)
│   ├── .env / .env.example    # PORT, FRONTEND_ORIGIN, NODE_ENV, JWT_SECRET, JWT_EXPIRES_IN, DB_*
│   └── package.json
├── CLAUDE.md
├── STRUCTURE.md
├── MEMORY.md
├── TESTING-SKILL.md
└── .claude/
    ├── rules/
    ├── research/
    └── skills/
        └── run-app/SKILL.md   # рецепт локального запуска: env-правки, старт, kill по PID, smoke-проверки
```

---

## Компоненты верхнего уровня

| Директория | Назначение | Владелец (слой) |
|---|---|---|
| `frontend/` | SPA на React 19 (FSD: app/pages/widgets/features/entities/shared), TanStack Query + Zustand, только русский (i18n удалён, текст в коде), общается с backend по REST | Presentation / Client |
| `backend/` | NestJS API, бизнес-логика, доступ к БД через TypeORM | API / Domain / Data |

---

## Граф зависимостей

```
frontend/  →  backend/ (REST API)  →  backend/modules (services)  →  backend/entities (TypeORM)  →  PostgreSQL
```

Правило: `frontend` зависит только от публичного HTTP-контракта `backend`. Прямого импорта кода между пакетами нет — это два независимых деплоя.

---

## Критичные файлы (нельзя трогать без причины)

- `backend/src/main.ts` — entry point API, bootstrap NestJS.
- `backend/src/config/` — конфигурация БД и env; ошибка здесь ломает запуск.
- `backend/src/migrations/` — миграции схемы; нельзя редактировать применённые, только добавлять новые.
- `frontend/src/main.ts` — entry point SPA.

---

## Entry points

| Что запускается | Где | Как |
|---|---|---|
| Dev server (frontend) | `frontend/src/main.ts` | `cd frontend && npm run dev` |
| Dev server (backend) | `backend/src/main.ts` | `cd backend && npm run start:dev` |
| Tests (frontend) | `frontend/` | `cd frontend && npm run test` |
| Tests (backend) | `backend/` | `cd backend && npm run test` |
| Build (frontend) | `frontend/` | `cd frontend && npm run build` |
| Build (backend) | `backend/` | `cd backend && npm run build` |

---

## External dependencies (runtime)

- **Database:** PostgreSQL
- **External APIs:** Instagram API with Instagram Login (официальный, graph.instagram.com — посты и комментарии аккаунта компании), Instagram private API (cookie-auth — подписки, хэштеги), Telegram Bot API (grammY), WhatsApp (Baileys — неофициальный WhatsApp Web, опционален)
- **Auth:** JWT в httpOnly cookie (`access_token`), bcrypt-хэши паролей, единственный seed-юзер `admin/admin`

---

## Conventions

### Naming
- Vue-компоненты — PascalCase (`HomeView.vue`). Nest-провайдеры — PascalCase + суффикс роли (`AppService`, `AppController`). Файлы конфигов/утилит — kebab-case.

### File organization
- Frontend: компоненты в `src/components`, страницы в `src/views`, состояние в `src/stores` (Pinia), сетевой слой в `src/api`.
- Backend: фича-модули в `src/modules` (controller + service + dto), сущности в `src/entities`, конфиг в `src/config`.

### Import aliases
- Frontend: `@/` → `frontend/src/` (vite.config.ts + tsconfig). Backend — без алиасов (относительные импорты).

---

## How to navigate (быстрый гайд для новой сессии Claude)

Начиная работу над задачей — читай в таком порядке:

1. `CLAUDE.md` — правила и Golden Rule.
2. `MEMORY.md` — свежий контекст (что уже сделано, что в планах).
3. Эту карту (STRUCTURE.md) — где что лежит.
4. Релевантные файлы исходников по задаче.

Не пытайся угадать где что — смотри в STRUCTURE.md.

## Ежедневный КПД (kpd)

```
backend/src/kpd/
├── entities/daily-report.entity.ts  запись дня: accountId + workDate + report; отсутствие строки = КПД нет
├── kpd.constants.ts                 минимум отчёта
├── kpd.texts.ts                     русские тексты сотруднику и в бот (кыргызские — common/i18n/kpd.ky.ts)
├── report-doc.ts                    белый список узлов документа редактора; зеркало на фронте
├── work-date.ts                     календарный день в зоне приложения; выходные
├── kpd.service.ts                   запись/правка/удаление КПД, адресаты напоминания, linkedTelegramChats (все привязки — для кнопки меню)
├── kpd-receipt.service.ts           расписка в чат после КПД за сегодня из Mini App (ошибок не бросает —
                                     КПД уже в базе)
├── kpd-followup.service.ts          КПД, присланный сообщением боту (без перехвата чужих сценариев); chatsForMenuButton — чаты с подписью кнопки на языке карточки
├── kpd-schedule.service.ts          @Cron в APP_TIME_ZONE: одно вечернее напоминание
├── kpd-activity.service.ts          лента дня, дни месяца, сводка, карточка сотрудника
├── my-kpd.controller.ts             свой КПД под сессией — сайт и Mini App (@MiniAppScope): /api/kpd/me/**;
                                     из Mini App за сегодня — расписка в чат
└── kpd-admin.controller.ts          панель: /api/kpd/activity/**
                                     (@RequirePermission('kpd.view'|'kpd.manage'))

backend/src/migrations/1787100000000-DailyReportInsteadOfShift.ts
                                     смены → daily_report: времена, координаты и кадры удалены
```

**Один КПД в день** держит уникальный индекс `one_report_per_day` по `(accountId, workDate)`, а не проверка в коде: между SELECT и INSERT успевает вклиниться второй запрос от того же двойного нажатия. Запись идёт `INSERT ... ON CONFLICT DO UPDATE`.

**День — колонка `date`, а не вычисление из времени записи.** Дописать КПД можно за любой прошедший день, и тогда день отчёта не совпадает с днём, когда его написали. За будущий день писать нельзя — описывать нечего.

**Напоминание одно, вечернее.** Время лежит в расписании рассылок (`mail.kpd`, по умолчанию 17:30) и правится в интерфейсе. Уходит тем, кто сегодня не написал, чья роль сдаёт КПД (`role.writesKpd`) и кто подписан на рассылку. В выходные не уходит.

```
frontend/src/entities/kpd/       свой КПД под сессией: типы, запросы (сегодня, дни месяца, день),
                                 мутация, DaySlotLabel — строка дня (сайт и Mini App)
frontend/src/widgets/kpd-card/   карточка «Мой КПД за сегодня» на Главной: пишут прямо отсюда,
                                 кнопка открывает features/write-kpd, а не ведёт в раздел
frontend/src/features/write-kpd/ KpdDayForm — одна форма КПД за день (Главная, «Мой КПД», Mini App);
                                 WriteKpdDialog — диалог на Главной: форма живёт только пока он открыт
frontend/src/pages/activity/     раздел «КПД» (маршрут /activity, под kpd.view):
  ui/activity-page.tsx           оболочка: заголовок, MonthPicker, вкладки
  ui/day-tab.tsx                 «По дням»: слева дни месяца, справа лента
  ui/day-feed.tsx                карточки КПД + блок «КПД за этот день нет»
  ui/month-summary-tab.tsx       сводка: дни с КПД, фильтры, поиск, пагинация
  ui/my-kpd-tab.tsx              «Мой КПД»: свои дни месяца и редактор за любой день
  ui/employee-card-panel.tsx     карточка сотрудника: его КПД, задачи, предложения
  ui/report-edit-form.tsx        правка чужого КПД администратором (текст без разметки)
```

Границы: `kpd` не импортирует `telegram/telegram-bot.service`; наоборот — да (`TelegramModule` берёт `KpdFollowupService`). Рассылки идут через `TelegramSenderModule`.

## Telegram Mini App (КПД, задания, чаты)

```
backend/src/auth/miniapp-session.*   вход: initData → кука сессии scope 'miniapp' на 12 ч (POST /api/miniapp/session);
                                     карточка — действующая по чату Telegram, кабинет не нужен
backend/src/auth/init-data.util.ts   проверка подписи Telegram (только `hash` вне check-string)
backend/src/auth/guards/token-scope.guard.ts  токен Mini App — только на @MiniAppScope()
                                     (decorators/miniapp-scope.decorator.ts): /kpd/me/**, задания (без создания
                                     и удаления), чат, загрузки, аватары
backend/src/miniapp/                 MiniAppConfig: MINIAPP_URL и link(path) → `?to=/tasks/12`; экраны, которых
                                     в Mini App нет, — null, вызывающий ведёт на сайт

frontend/app.html → src/miniapp-main.tsx → src/app/miniapp.tsx
                                     корень: обмен подписи, язык карточки, тема Telegram, MemoryRouter,
                                     кнопка «Назад» Telegram (переходом — назад по истории, открыт ботом — на уровень выше)
frontend/src/pages/miniapp/          экраны: home (КПД / задания / чаты со статусом каждого), kpd (дни месяца),
                                     kpd-day (/kpd/today и /kpd/:day — KpdDayForm, вопрос при закрытии с
                                     несохранённым текстом), tasks (мои / выданные мной), task (статус, комментарии);
                                     model/paths.ts — startPath (`?to=`, зеркало MINIAPP_PATH) и parentPath
```

## Срочные контракты (contracts)

```
backend/src/contracts/
├── entities/employment-contract.entity.ts  ФИО/должность/район + срок + расторжение
│                                           + hrNotifiedDaysLeft (связи с account НЕТ)
├── contracts.constants.ts                  пороги напоминаний, EXPIRING_SOON_DAYS, лимиты длин
├── contract-status.ts                      чистые функции: статус, daysLeft, effectiveEndOf,
│                                           todayIsoInZone, thresholdFor/shouldNotify
├── contracts.texts.ts                      русские тексты сотруднику и сводки кадровику
├── dto/                                    create / update / terminate + emptyToNull
├── contracts.service.ts                    CRUD + продление; пересечение сроков НЕ проверяется (надёжного ключа человека нет)
├── contract-notifications.service.ts       @Cron 10:00 в APP_TIME_ZONE: личные пороги сотруднику,
│                                           адресное предупреждение кадровику за 5 дней, сводка
├── contracts.controller.ts                 @Roles('admin','hr') на КЛАССЕ + POST /notify (admin)

backend/src/common/iso-date.constants.ts    ISO_DATE_REGEX + isRealIsoDate (round-trip через UTC)
backend/src/common/iso-date.validator.ts    @IsIsoDate() — форма И существование даты
backend/src/common/password-hash.constants.ts  BCRYPT_ROUNDS — одна стоимость bcrypt на все пароли (вход выравнивает по ней время отказов; миграции держат свою копию)
backend/src/migrations/1785000000000-CreateEmploymentContract.ts
backend/src/migrations/1793700000000-ContractFieldsFromConfig.ts  старые тексты должности/района → значения конфигурации

frontend/src/entities/employment-contract/  типы/api/queries/mutations + lib/contract-status
                                            (ТОЛЬКО подписи и цвета — даты считает сервер)
frontend/src/features/manage-contracts/     форма (оформить/изменить; должность и район — ConfigOptionSelect
                                            из «Конфигурации», ФИО руками), продление, расторжение,
                                            удаление, бейдж, lib/contract-dates (addMonths с
                                            зажимом по последнему числу месяца)
frontend/src/widgets/contracts-table/       таблица: поиск, фильтр по статусу, Pagination
frontend/src/pages/contracts/               страница «Контракты» + плитки-счётчики
```

**Роль `hr` («Кадровик»).** `UserRole = 'admin' | 'hr' | 'user'` — по обе стороны
(`users/entities/user.entity.ts`, `entities/session|account|user` на фронте). Существующие
`@Roles('admin')` не менялись: `hr` попадает только туда, где назван явно. Роли в JWT нет —
`JwtStrategy` читает её из БД на каждый запрос, поэтому повышение действует без перелогина.

**Почему два контроллера на один префикс.** `RolesGuard` берёт метаданные через
`getAllAndOverride([handler, class])`: у метода без своих `@Roles` применяется классовое правило.
Положи `GET /contracts/my` в `ContractsController` — сотрудник получил бы 403 на собственный
контракт. `MyContractController` объявлен в модуле первым, чтобы будущий `GET /contracts/:id` не
перехватил `/my`.

## Даты — только выбором

`frontend/src/shared/ui/date-picker.tsx`: поле доступно **только для чтения**, клик по нему и
Enter/Space/↓ открывают календарь. Набрать дату с клавиатуры нельзя — разбор чужого формата и
догадки о неполном вводе давали значения, которых человек не имел в виду. Год и месяц
переключаются нажатием на заголовок, поэтому до 1990 года четыре нажатия, а не четыреста
прокруток; без этого запрет сделал бы поле даты рождения непригодным. Очистка необязательной
даты (`allowEmpty`) — крестиком в календаре, другого пути больше нет.

`formatDateInput` / `parseDateInput` из `shared/lib/dates.ts` **удалены** вместе с ручным вводом.

В тестах: `pickDate(user, field, 'ГГГГ-ММ-ДД')` и `clearDate(user, field)` из
`shared/lib/test-utils` — `type` и `fireEvent.change` по такому полю не работают.

## Нумерация строк в таблицах

Все таблицы-реестры показывают номер строки первой колонкой: «Пользователи», «Контракты»,
«Активность», список участников поста. Нумерация **сквозная по выборке**, а не по
странице (`start + index + 1`, в «Активности» — `view.from + index`): «1, 2, 3» на каждой странице
не дают ни сослаться на строку, ни понять, сколько уже просмотрено.

Вид колонки задают `TableRowNumberHead` и `TableRowNumberCell` из `shared/ui/table` — номер по
центру и отделён от данных правой границей. Отдельные компоненты, а не набор классов в каждой
таблице: иначе правка вида означала бы пять одинаковых изменений.

**Чередование фона строк** живёт на `TableRow` (`even:bg-muted/25`), а не селектором из `tbody`:
там его специфичность оказалась бы выше `hover`, и подсветка на чётных строках перестала бы
срабатывать. «Активность» дублирует эти классы вручную — таблица там нативная, общий `TableRow`
до неё не достаёт.

При добавлении колонки не забыть `colSpan` у пустых состояний: он считает и её.

## Выпадающие списки с поиском

`frontend/src/shared/ui/searchable-select.tsx` — комбобокс: кнопка-триггер, поле поиска и
`role=listbox`. Строка поиска появляется только начиная с 8 вариантов (`SEARCH_MIN_OPTIONS`):
над списком из трёх пунктов это лишний элемент управления. Ищет по подписи **и** по подсказке
(`hint`), поэтому сотрудника находят по телефону или должности, а не только по имени. Значение, которого больше нет
в списке, показывается как есть — правка старой записи не стирает её молча.

Где стоит: `ConfigOptionSelect` (ПССИ и должности — в карточках сотрудников и в форме контракта), подбор человека в «Создать задание» и в форме контракта, фильтр по ПССИ на
странице «Активность».

Размер страницы в `Pagination` — тоже этот компонент (`size="sm"`, поиска нет — вариантов меньше
порога): нативный `<select>` рисуется средствами операционной системы и в тёмной теме выглядит
чужим светлым окном.

Где НЕ стоит и почему: роль (3 варианта), статусы предложений — короткие фиксированные списки, поиск в них только мешает. Остались нативными
`<select>`.

Панель списка рисуется **в портале** (`document.body`, `position: fixed` по координатам поля) —
кроме случая, когда поле стоит внутри диалога. Снаружи иначе нельзя: `Card` в проекте имеет
`overflow-hidden`, и список обрезался по нижней границе карточки. Внутри диалога наоборот,
портал недопустим — Radix держит там ловушку фокуса и гасит указатель на `body`, и в поле поиска
нельзя было бы ни попасть фокусом, ни кликнуть по варианту; обрезать же внутри диалога некому.
Если снизу меньше ~280px, панель открывается вверх; высота ограничивается краем экрана.

В тестах выбор делается хелпером `pickOption` из `shared/lib/test-utils` — `selectOptions` тут
не работает, это не `<select>`. `vitest.setup.ts` подменяет `Element.prototype.scrollIntoView`:
jsdom его не реализует.

**Видимость пунктов меню** в `sidebar-content.tsx` описывается полем `roles?: readonly UserRole[]`
(раньше был булев `adminOnly`): пункт «виден администратору И кадровику» в булев флаг не ложится.

## Чат кабинетов (cabinets, chat, notifications, realtime, storage)

Переписка идёт между парами кабинетов: у пары один тред (`chat_room`, low/high по id кабинета).
Человек садится в кабинет в карточке сотрудника (`account.cabinetId`); без кабинета чата нет.
Голосовых в этой ветке нет — они в `feature/cabinet-chat-voice` (миграция `AllowChatVoice`).

```
backend/src/cabinets/
├── cabinet.entity.ts / cabinets.service.ts   справочник; удаление только пустого кабинета без переписки (под замками)
├── cabinets.controller.ts                    /api/cabinets (вкладка «Кабинеты» в конфигурации)
└── chat-link.ts                              chatLink(номер) → /chats/<номер>; при смене номера ссылки уведомлений переписываются
backend/src/chat/
├── chat-access.service.ts     seated() — кабинет человека на каждый запрос; roomWith() — тред (SELECT, потом INSERT orIgnore)
├── chat-directory.service.ts  логин ↔ карточка (ACCOUNT_OF_USER), люди кабинетов
├── chat.service.ts            отправка/правка/удаление/пересылка/прочтение/поиск/медиа; post() — общий конвейер записи
├── chat-tasks.service.ts      задача в тред (задача + карточка одной транзакцией), карточка существующей задачи,
│                              слушатели task.status_changed / task.updated / task.removed; исполнителю — колокольчик + Telegram
├── chat-views.service.ts      сборка MessageView (авторы, вложения, цитаты, живые карточки задач) пачкой
├── chat-notify.service.ts     уведомления о сообщении всем в обоих кабинетах, кроме автора
├── chat-upload.*              загрузка частями в S3 (MinIO на стенде) в chat/uploads/<id>; отдача с Range, документ — с Content-Encoding: br
├── chat-upload-sweeper.service.ts  почасовая уборка: брошенные черновики → загрузки без сообщений → черновые объекты → файлы без ссылок
├── chat-files.service.ts      хранилище готовых файлов, один на содержимое (kind + sha256): linkExisting/linkSameSource/linkNew, collectGarbage
├── attachment-processing.service.ts  черновик → хранимый файл, очередь на вид; одинаковое сводится к одному chat_file
├── media/                     image.ts (WebP ≤ 2560, без EXIF), video.ts (H.264 ≤ 1080p30, fitsAsIs), pack.ts (Brotli),
│                              hash.ts (sha256 потоком), ffmpeg.ts (run/probe), formats.ts, work-queue.ts
├── entities/                  chat-file (готовый файл), chat-attachment (загрузка), chat-message-attachment (вложение в сообщении)
├── chat-digest.service.ts     Telegram-дайджест непрочитанного раз в минуту (одно сообщение на человека)
├── chat.gateway.ts            socket.io: «печатает», фокус треда, видимость вкладки
└── chat.config.ts             лимиты из env; кнопка «Открыть» в Telegram — Mini App (MiniAppConfig.link), иначе сайт по https
backend/src/notifications/     колокольчик: одна таблица на все контуры, groupKey склеивает непрочитанное;
                               правило доставки (тост / Web Push / Telegram-дайджест) — NotificationsService.push;
                               web-push.service.ts + push.controller.ts (/api/push/*), notifications.config.ts (VAPID, задержка)
backend/src/realtime/          socket.io-адаптер, присутствие (кто в сети, кто смотрит тред)
backend/src/storage/           S3-клиент
backend/src/auth/session-cookie.ts            опции куки сессии (сайт — Lax; Mini App на https — SameSite=None; Partitioned)

frontend/src/
├── entities/cabinet/          справочник кабинетов, CabinetSelect (карточка сотрудника, форма добавления);
│                              lib/label.ts — cabinetLabel «Каб. N · Название» (одна подпись на весь интерфейс);
│                              lib/search.ts — byCabinetNumber (по номеру: 3, 7а, 7б, 10) и searchCabinets (запрос + порядок)
├── entities/chat/             api, кэш истории, realtime-сторы, content.ts (превью, chatPath, whenLabel), PendingChip, медиа;
│                              lib/use-pending-uploads.ts — черновик вложений: грузится сразу, убранный/брошенный удаляется
│                              с сервера сразу (крестик, уход из треда, pagehide + keepalive), hold/release на время отправки;
│                              lib/navigation.ts — «назад» из треда шагом по истории (useBackToChatList, threadEntryState);
│                              lib/copy-image.ts — фото в буфер обмена (PNG); selectionText — копия выбранных сообщений;
│                              VideoPlayer (Media Chrome в теме Minimal — @player.style/minimal, подписи — lib/player-i18n.ts), MediaViewer (yet-another-react-lightbox),
│                              MessageText + lib/split-links.ts (ссылки на linkifyjs)
├── entities/notification/     колокольчик; переход по нажатию на уведомление браузера (сообщение от service worker)
├── features/enable-web-push/  WebPushToggle в подвале колокольчика, useWebPush
├── shared/api/web-push.ts     подписка браузера: разрешение, sw.js, pushManager; releasePushOnLogout — выход от отказа браузера не зависит (подписку тогда снимает сервер)
├── shared/api/conflict-code.ts conflictCode(error) — `body.code` отказа 409 или null; hasConflictCode(error, code) поверх него (isPhoneTakenError / isLoginTakenError, submissionConflictCode)
├── shared/api/failure-text.ts requestFailureText — отказ запроса словами интерфейса (обрыв/5xx/текст сервера), общий для формы КПД и экранов Mini App
├── features/send-message/     composer (текст, ответ, правка, фото/файлы, пункт «Задача»)
├── features/send-task-to-cabinet/  SendTaskDialog (из треда и с доски задач), SendTaskCardButton (страница задачи)
├── features/forward-message/, manage-cabinets/
├── features/message-readers/  ReadersList (общий список) + ReadersPopover у галочек; подменю «Кто прочитал» в меню сообщения
├── widgets/chat-room-list/    RoomList (треды с перепиской + открытый; поиск — по всем), NewChatButton
├── widgets/chat-thread/       тред, пузыри, TaskCard, поиск, переход к сообщению; message-actions-menu.tsx — меню «⋯» и правой кнопки
│                              (подменю «Кто прочитал», «Выбрать», «Копировать фото», «Переслать это фото»); selection-bar.tsx — выбор;
│                              transcript.tsx — лента на virtua (shift при подгрузке прошлого, низ держит ResizeObserver);
│                              видимый seq рассчитывается после измерений и resize; transcript.test.tsx — регрессии прочтения;
│                              строка — серия одного автора (lib/series.ts), аватар серии липнет к низу ленты;
│                              lib/drag-select.ts — протяжка мышью через сообщения включает выбор;
│                              lib/selection.ts — выбор: сообщение целиком или отдельные фото альбома
├── widgets/chat-room-info/    «Сведения»: участники, задачи (карточку рисует тред через renderTask), медиа, файлы
├── widgets/notification-bell/
├── pages/chats/               /chats и /chats/:cabinet — в адресе НОМЕР кабинета, не id
├── entities/chat/model/surface.ts   ChatSurfaceContext: сайт или Telegram (чат на весь экран); Mini App — раздел «Telegram Mini App»
├── shared/lib/telegram-web-app.ts   типы и доступ к Telegram WebApp; hapticSuccess, confirmClosing
├── shared/ui/context-menu.tsx Radix ContextMenu в стиле dropdown-menu
├── shared/ui/check-mark.tsx   CheckMark (кружок/квадрат; отмечено, нет, частично; onMedia — поверх фото) и
│                              CheckOverlay (кнопка-отметка на всю карточку) — выбор сообщений, фото альбома, пересылка
├── shared/ui/use-copy-text.ts копирование текста в буфер: ошибка — тостом, успех — тостом по желанию
├── entities/chat/lib/test-fixtures.ts  chatMessage / chatAttachment — сообщение и вложение для тестов
├── shared/ui/input-group.tsx  shadcn InputGroup — поле ввода чата
├── shared/lib/attention.ts    useAttention/isAttentive: видна + фокус + активность за 15 с — условие прочтения
├── shared/lib/person-name.ts  shortPersonName: «Осмонова Айгуль Мелисовна» → «А. М. Осмонова» (шапка треда)
├── public/sw.js               service worker: только push → уведомление и нажатие → вкладка сайта
└── shared/lib/name-color.ts   nameColor(id): цвет имени/кабинета из палитры --name-1…8 (+inverse для своего пузыря)
```

Локальный стенд — `docker-compose.dev.yml` (проект `nod`: postgres, minio, backend watch, frontend vite).
Демо-вход и рассадка — `scripts/dev-seed-cabinets.sql`.
