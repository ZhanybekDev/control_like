# Plan Review — video-visits-map (iter 3)

**Timestamp:** 2026-11-18 22:45:07
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** HIGH
**Plan source:** .claude/plans/video-visits-map.md
**Probed assumptions:** 6
**Failed assumptions:** 1 (число тестов диалога — 14, не 12; ошибка итерации 1)
**Applied fixes:** 3

---

## Assumption Register

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | В `record-video-report-dialog.test.tsx` 12 тестов | `grep -c "^  it("` | ❌ 14; `beforeEach` нет, только `afterEach` |
| 2 | Проверка бандла «ровно один файл с leaflet» устойчива к раскладке чанков | Rolldown может вынести Leaflet отдельным чанком, который статически импортирует чанк виджета | ❌ формулировка дала бы ложный провал |
| 3 | Vite кладёт статические зависимости входа в `<link rel="modulepreload">` `dist/index.html` | поведение Vite | ✅ |
| 4 | SQL-спек: база общая, выезды тестов за один `DAY` | `video-reports.sql.spec.ts` (`NOW`/`DAY` константы, `submit` без `now`) | ✅ → тестам карты нужен свой `pssi` |
| 5 | Фильтр `accountId` списка покрыт существующим SQL-тестом | `should_page_and_filter_the_admin_list` | ✅ |
| 6 | GeoJSON-слой даёт один `path` на фичу (и для MultiPolygon/дыр) | Leaflet `L.GeoJSON` → `L.Polygon` с кольцами | ✅ (8 путей) |

## Findings

### C1. Тесты диалога (D11)
- 14 тестов, хука `beforeEach` нет — «каждому вызвать заглушку» хрупко.
- **Applied:** `beforeEach(() => stubGeolocation({ coords }))`, отказные тесты переопределяют.

### C2. Критерий бандла (D11)
- «ровно один файл — чанк карты, и его никто не импортирует статически» ложно падает, если Leaflet ляжет отдельным чанком, импортируемым чанком виджета.
- **Applied:** файлы с `leaflet-container` — не вход, не `modulepreload`; статически их импортируют только чанки карты, а те — только через `import(`.

### C3. Изоляция интеграционных тестов карты (D11)
- `visitMap` за `DAY` в общей базе вернёт выезды соседних тестов; «только этот день» нечем проверить — помощник `submit` зашит на `NOW`.
- **Applied:** свой `pssi` на тест; параметр `now` у помощника; выезд другого дня не попадает.

## Verdict Rationale
Остались дефекты проверок, не архитектуры; исправлено.

## Next Action
Итерация 4.

---

## Original Plan (snapshot перед итерацией 3)

```
# Plan: Карта выездов на странице КПД + обязательная геопозиция видеоотчёта

**Goal:** видеоотчёт принимается только с координатами (без геопозиции камера не открывается, сервер без координат отвечает 422), а у кого есть `videoReports.view`, на странице КПД появляется вкладка «Карта выездов»: Кыргызстан с областями, окрашенными по числу выездов за день, точки выездов с кластеризацией и карточка выезда с видео по клику.

**Context:** просьба владельца 2026-11-18 поверх пилота видеоотчётов (ветка `feature/video-reports`, только локально, не коммитить). Research — `.claude/research/video-visits-map.md`: Leaflet 1.9.4 напрямую + supercluster 9.1.0 (react-leaflet отвергнут из-за лицензии Hippocratic 2.1), тайлы OSM с атрибуцией, границы geoBoundaries gbHumanitarian KGZ ADM1 (Бишкек отдельным полигоном), упрощённые в статический GeoJSON; всё тяжёлое — ленивым чанком.

**Total estimate:** 4,5-6 часов, одна сессия Claude Code.

**Решения, общие для фаз:**
- Координаты обязательны всегда: `latitude`, `longitude`, `accuracyM` в `video_report` — `NOT NULL` (на стенде видео 0, `SELECT count(*) FROM video_report` = 0; есть строки без координат — миграция падает явно, ничем их не заполняет). Типы на бэке и фронте становятся ненулевыми, ветки «Геопозиции нет» удаляются.
- Нет координат в загрузке → **422** `POSITION_REQUIRED` из сервиса (бизнес-правило, проверка до перекодирования); кривые координаты (пусто, вне диапазона, широта без долготы) → 400 из DTO, как сейчас.
- Область на карте = поле `region` выезда (то, что выбрал судисполнитель из справочника), а не попадание GPS в полигон: так же фильтрует ПССИ и сводка КПД. Точки рисуются по GPS.
- Карта — всегда за один день (`day` обязателен), без постраничности; предел `MAP_POINTS_MAX = 10_000` (≈ 5× ожидаемых 1 900 в день): больше → 422 `MAP_TOO_MANY`, а не молча обрезанный набор.
- Работа в `feature/video-reports`, в `main` не вливается (MEMORY «Видеоотчёты…»).

**Rulings (решения за владельца, приняты по ревью):**
- **Ruling R1: карта — по праву `videoReports.view`, а не `kpd.view`** — почему: на карте GPS и видео сотрудников, это данные раздела «Видеоотчёты»; кто видит КПД, не обязательно должен видеть, где люди были. Цена ошибки: руководитель с одним `kpd.view` не увидит вкладку — правится выдачей права роли в «Ролях», без кода.
- **Ruling R2: «люди» на карте — это выезды с именем человека**: точка = видео выезда, при наведении/нажатии — подпись «ФИО, время»; в панели — ФИО у каждого выезда. Фильтра по сотруднику, «последнего местоположения» и треков нет — почему: требование «людей сделай» в пилоте закрывается тем, что по каждой точке видно, кто там был; слежка за перемещениями — другой продукт и другой разговор о приватности. Цена ошибки: если владелец имел в виду «где сейчас каждый» — это новая вкладка поверх того же `GET /video-reports/map`, текущая работа не выбрасывается.
- **Ruling R3: геопозиция берётся один раз при открытии окна записи и живёт до его закрытия** (переснять/«Назад» её не сбрасывают, срок не проверяется) — почему: требование — «разрешил геолокацию → снимает», а не антифрод; окно открывают на месте выезда, сессия записи и так живёт 10 минут. Цена ошибки: если окно держали открытым по дороге, точка встанет туда, где его открыли; видно по времени и кругу точности, правится повторным запросом позиции при «К записи» (одна строка в `goToCamera`).

---

## Phase 1: Видео выезда принимается только с геопозицией

**Estimate:** 1,5-2 часа

**What changes:**
- `backend/src/migrations/1795000000000-VideoReportPositionRequired.ts` — `ALTER COLUMN "latitude"/"longitude"/"accuracyM" SET NOT NULL`; `down()` — `DROP NOT NULL` для трёх колонок.
- `backend/src/video-reports/entities/video-report.entity.ts` — три колонки без `nullable`, типы `number`.
- `backend/src/video-reports/dto/submit-video-report.dto.ts` — без изменений правил формата; комментарий: отсутствие координат решает сервис (422).
- `backend/src/video-reports/video-reports.service.ts` — в `submit` сразу после `verifySession` и проверки `SESSION_USED`: `const position = requirePosition(dto)` — модульная функция: нет `latitude`/`longitude`/`accuracyM` → `UnprocessableEntityException({ statusCode: 422, code: POSITION_REQUIRED, message: texts.POSITION_REQUIRED })`, иначе `{ latitude, longitude, accuracyM: Math.round(accuracyM) }` с типами `number`; до проверки области и `mkdtemp`. В строку выезда — поля `position` (не `dto.latitude`: сужение типа свойства `dto` не доживает до колбэка `dataSource.transaction`, и `number | undefined` не встанет в ненулевую колонку; `!` не используем).
- `backend/src/video-reports/video-reports.constants.ts` — `POSITION_REQUIRED`; `video-reports.texts.ts` — текст; `video-reports.views.ts` — `latitude/longitude/accuracyM: number`.
- Frontend:
  - `features/record-video-report/lib/request-position.ts` — возвращает `{ status: 'ready', coordinates } | { status: 'failed', reason: 'insecure' | 'unsupported' | 'denied' | 'unavailable' | 'timeout' }` (`!window.isSecureContext` → `insecure`; нет `navigator.geolocation` → `unsupported`; коды `GeolocationPositionError` 1/2/3; свой таймер `GEO_TIMEOUT_MS` остаётся — окно разрешения может висеть сколько угодно). Permissions API не используем (в iOS `change` не срабатывает — research).
  - `features/record-video-report/ui/record-video-report-dialog.tsx` — геопозиция запрашивается при открытии окна; на шаге формы блок состояния: «Определяю геопозицию…» / «Геопозиция получена (±N м)» / отказ — текст по `reason` с инструкцией, как включить (Chrome/Android: значок слева от адреса → «Геоданные» → «Разрешить» и включённая геолокация телефона; iOS: «Службы геолокации» → Safari «При использовании», «аА» → «Настройки веб-сайта» → «Геопозиция»; `insecure` — «работает только по https»; `timeout` — «ответьте на запрос браузера о геопозиции и нажмите «Повторить»»: ответ «Разрешить», пришедший после своего таймера, `requestPosition` уже не примет — повтор мгновенный, разрешение к этому моменту выдано) и кнопка «Повторить». «К записи» неактивна, пока нет координат: `startSession` и `getUserMedia` не вызываются. «Повторить» неактивна, пока идёт запрос (второй `getCurrentPosition` поверх первого не запускается). Координаты, полученные до камеры, уходят с видео (`coordinates` в `SubmitVideoReportInput` — обязательные; `send` отправляет только при `status === 'ready'`). Переснять/«Назад» геопозицию не сбрасывают (Ruling R3).
  - Комментарии о необязательности координат переписываются: `GEO_TIMEOUT_MS` в `model/constants.ts` («не дождались — видео уходит без координат»), шапка `request-position.ts`, `VideoReportCoordinates` в `entities/video-report/model/types.ts`, ветка `if (coordinates)` в `api/video-reports-api.ts`.
  - `entities/video-report/model/types.ts` — `latitude/longitude/accuracyM: number`, `SubmitVideoReportInput.coordinates: VideoReportCoordinates`; `api/video-reports-api.ts` — координаты добавляются в форму всегда.
  - `pages/video-reports/ui/video-report-item.tsx` — ветка `noPosition` удалена, ссылка OSM всегда, подпись всегда `mapWithAccuracy`.
  - `shared/lib/test-utils.tsx` — `stubGeolocation({ coords } | { errorCode } | { insecure: true })` рядом со `stubCamera()`: тем же приёмом (`vi.stubGlobal('navigator', { ...globalThis.navigator, geolocation })`, порядок вызова со `stubCamera` не важен) **и `vi.stubGlobal('isSecureContext', true)`** (`{ insecure: true }` — `false`). В jsdom 26 нет ни `navigator.geolocation`, ни `window.isSecureContext`: без заглушки каждый тест диалога упрётся в `insecure` и «К записи» не нажмётся.
  - `shared/i18n/locales/ru.json`, `ky.json` — `videoReports.record.geo.*` (pending, ready, denied, unavailable, timeout, unsupported, insecure, retry, hint); удалены `record.positionPending`, `record.positionReady`, `record.positionMissing` (их заменяют `geo.*`), `page.noPosition` и `page.map` (без координат ссылки больше не бывает — остаётся `page.mapWithAccuracy`).
- `.claude/plans/video-reports-api-contract.md`, `.claude/plans/video-reports.md` — уже поправлены этим планом (координаты обязательны, 422 `POSITION_REQUIRED`, раздел карты).

**Acceptance criteria:**
- [ ] Без разрешения на геопозицию камера не открывается, видно объяснение, как включить, и «Повторить»; после разрешения и «Повторить» запись идёт как раньше.
- [ ] Каждое отправленное видео несёт широту, долготу и точность; в базе у `video_report` три колонки `NOT NULL`.
- [ ] Загрузка без координат → 422 `POSITION_REQUIRED`, ffmpeg не запускался, в MinIO ничего не легло; кривые координаты → 400.
- [ ] Тесты написаны и проходят; lint, tsc, build зелёные.

**Implementation outline:**
1. Миграция + сущность + сервис + константы/тексты; прогон миграции на стенде — `docker restart nod-backend-1` (контейнер стартует с `npm run migration:run`; `start:dev` в режиме слежения миграции сам не прогоняет), проверка `\d video_report` в `control_like` на 55432; в `control_like_test` (Postgres хоста, 5432) миграцию прогоняет сам `video-reports.sql.spec.ts` (`db.runMigrations()`). Перед прогоном — `SELECT count(*) FROM video_report` в обеих базах = 0 (на 2026-11-18 так и есть); не 0 — стоп и вопрос, ничем не заполнять.
2. `requestPosition` с причинами, гейт в диалоге, инструкции, переводы ru/ky.
3. Ненулевые типы на фронте, удаление веток «нет геопозиции».
4. Тесты, self-review, `MEMORY.md` (координаты обязательны).

**Test strategy:**
- Unit (Jest): `submit` без координат → 422 `POSITION_REQUIRED`, `transcoder.make` и `storage.putFile` не вызваны; широта и долгота без `accuracyM` → тоже 422 (DTO такое пропускает: `accuracyM` в нём независим); константа `DTO` в `video-reports.service.spec.ts` получает координаты, остальные тесты `submit` — на ней; DTO-спек: «без координат проходит DTO» остаётся (решает сервис), пары/диапазоны — 400.
- Integration (Jest + Postgres, `video-reports.sql.spec.ts`): помощник `submit` шлёт координаты; вставка строки без `latitude` падает на `NOT NULL`.
- Unit (Vitest): `request-position.test.ts` — каждый код ошибки → своя причина, `isSecureContext=false` → `insecure`, таймер → `timeout`; диалог — отказ показывает инструкцию и не зовёт `getUserMedia`/`startSession`, «Повторить» после разрешения ведёт к камере, «Повторить» неактивна во время запроса, координаты всегда в форме отправки. **Все 12 существующих тестов диалога** получают `stubGeolocation({ coords })` (иначе гейт их остановит); `should_send_the_recording_with_the_address_but_without_the_case_number` больше не проверяет `form.has('latitude') === false` — координаты есть всегда, а `should_attach_coordinates_when_the_position_is_allowed` переходит на `stubGeolocation`. Фикстуры карточки (`video-report-card.test.tsx`, `latitude: null`) и страницы видеоотчётов — на ненулевых координатах (иначе `tsc` красный).
- Manual: Chrome на стенде — запретить геоданные сайту → объяснение; разрешить → «Повторить» → запись.

---

## Phase 2: Вкладка «Карта выездов» на странице КПД

**Estimate:** 3-4 часа

**What changes:**
- Backend:
  - `backend/src/migrations/1795000000001-VideoReportDayIndex.ts` — `IDX_video_report_day ("workDate")` (карта и список фильтруют по дню без сотрудника; существующий `(accountId, workDate)` для этого не годится); `down()` удаляет индекс. Индекс — и в `@Index` сущности.
  - `dto/video-report.queries.ts` — общий базовый класс фильтров `pssi?`, `case?`; `ListVideoReportsQuery` его расширяет; новый `VideoVisitMapQuery` — `day` обязателен (`IsIsoDate`).
  - `video-reports.service.ts` — фильтры `list` выносятся в приватный `filtered(query)` (join дела и сотрудника, `day`/`pssi`/`case` с `normalizeCaseNumber`) — один построитель для списка и карты; фильтр `accountId` остаётся у `list` поверх `filtered` (карта его не принимает). `visitMap(query, limit = MAP_POINTS_MAX)` → `{ day, items: AdminVideoReportView[] }` по `startedAt ASC, id ASC`, `.limit(limit + 1)` — как `list` (не `take`: с join'ами TypeORM превращает `take` в два запроса с `DISTINCT`): больше `limit` → 422 `{ statusCode: 422, code: MAP_TOO_MANY, message }`. Маппинг строки — тот же, что в `list` (выносится в функцию `adminVideoReportView` в `video-reports.views.ts`).
  - `video-reports-admin.controller.ts` — `@RequirePermission('videoReports.view') @Get('video-reports/map')` (один сегмент — не пересекается с `video-reports/:id/:variant`).
  - `video-reports.constants.ts` — `MAP_POINTS_MAX`, `MAP_TOO_MANY`; `video-reports.views.ts` — `VideoVisitMap`.
  - `backend/src/auth/permissions.spec.ts` — у `video-reports-admin.controller.ts` 5 защищённых маршрутов.
  - `docs/ROLES.md` — `videoReports.view` открывает и карту выездов на странице КПД.
- Frontend:
  - `package.json` + `package-lock.json` — `leaflet@1.9.4`, `supercluster@9.1.0`; dev `@types/leaflet@1.9.22`, `@types/geojson@7946.0.16` (типы GeoJSON импортируются нашим кодом напрямую — не полагаемся на транзитивную зависимость supercluster/`@types/leaflet`). Контейнер стенда `nod-frontend-1` ставит зависимости сам (`scripts/dev-install.sh` — `npm ci` при смене lock-файла) — после установки `docker restart nod-frontend-1`.
  - `shared/api/conflict-code.ts` — общий `rejectionCode(error, status)` (тот же разбор `body.code`), `conflictCode` = `rejectionCode(error, 409)`; поведение `hasConflictCode` не меняется, тест `conflict-code.test.ts` дополняется 422.
  - `entities/video-report` — типы `VideoVisitMap`, `VideoVisitMapFilters { day, pssi, caseNumber }`; `api.visitMap`; `videoReportKeys.map(filters)` **под `admin()`** (закрытие дела и удаление видео из панели карты перечитывают и её); `useVideoVisitMap(filters)` с `keepPreviousData`; `isMapTooManyError(error)` в `lib/format.ts` — `rejectionCode(error, 422) === VIDEO_REPORT_MAP_TOO_MANY` (константа в `model/constants.ts`, та же строка, что на сервере); `lib/region-counts.ts` — `countByRegion(items)` (чистая функция над `AdminVideoReportView[]`: её зовут и панель страницы, и карта, поэтому она в entity, а не в ленивом виджете).
  - `features/filter-video-reports/` — `VideoReportFilters` (день, ПССИ через `subdivisionOptions`, номер дела с кнопкой поиска), вынесенные из `pages/video-reports/ui/video-reports-page.tsx`; проп `dayRequired` (карта — без `allowEmpty`). Страница видеоотчётов переходит на него без изменения поведения.
  - `widgets/video-report-item/` — перенос `VideoReportItem` из `pages/video-reports/ui/` (FSD: страница не импортирует другую страницу); страница видеоотчётов и панель карты пользуются им.
  - `widgets/video-visits-map/` — подгружается только через `lazy(() => import('@/widgets/video-visits-map').then(...))`; статически страница берёт из него **только `import type`** (иначе Leaflet со своим CSS-побочным эффектом уедет в чанк страницы — всё, что нужно и странице, лежит в `entities/video-report`):
    - `model/kyrgyzstan-regions.geo.json` — 8 полигонов со свойством `region` = `subdivision_region.name` («Бишкек» — свой, «Ош (город)» слит с «Ошская область»); сделан `npx mapshaper@0.8.5` (MPL-2.0 — только инструмент, в `package.json` не попадает) из `releaseData/gbHumanitarian/KGZ/ADM1/geoBoundaries-KGZ-ADM1_simplified.geojson` коммита `9469f09` (`-each region=… -dissolve region -simplify 15% keep-shapes -filter-fields region -o precision=0.0001`), ≤ 100 КБ; таблица `shapeName → region` (9 строк, два «Ош» → «Ошская область») — в комментарии `regions.ts`; несопоставленное имя даёт лишний полигон без `region`, и его ловит `regions.test.ts`;
    - `model/regions.ts` — типизированный импорт (`FeatureCollection<Polygon | MultiPolygon, { region: string }>` из `geojson`), комментарий-происхождение (источник, коммит, команда, таблица имён, лицензия CC BY 3.0 IGO и что изменено: упрощено, слиты Ош-город и Ошская область);
    - `model/constants.ts` — `https://tile.openstreetmap.org/{z}/{x}/{y}.png`, границы КР (`maxBounds`), `MAP_MIN_ZOOM = 5` (КР шириной ≈ 900 км на 6-м зуме — ≈ 495 px и в телефон 375 px не влезает), `MAP_MAX_ZOOM = 18`, радиус кластера, палитра заливки (последовательная, 5 ступеней + нейтральный 0); начальный вид — `fitBounds` по границам КР;
    - `lib/fill-step.ts` — `fillStep(count, max)`; `lib/visit-clusters.ts` — индекс supercluster по выездам **с `maxZoom: MAP_MAX_ZOOM`** (у supercluster по умолчанию 16: выше него он отдаёт сырые точки, и выезды с одинаковыми координатами легли бы друг на друга без кластера); точки — GeoJSON `[longitude, latitude]` (Leaflet — `[lat, lng]`, перепутать легко); `clustersInView(bbox, zoom)`, `expansionZoom`, `leavesOf`;
    - `ui/visits-map.tsx` — `import 'leaflet/dist/leaflet.css'` здесь (CSS уходит в ленивый чанк); Leaflet: карта создаётся в `useEffect`, `map.remove()` в cleanup (StrictMode); слой областей (`setStyle` по счётчикам, `className: 'visits-map-region'`, выбранная — обводкой, клик → `onSelectRegion`, подпись области и число — `bindTooltip`); точки — `circleMarker` (видео удалено — серая) с подписью «ФИО, время» (Ruling R2), клик → `onSelectReport(id)`; кластеры — `divIcon` с числом, перерисовка по `moveend`; клик по кластеру → приблизить до `expansionZoom`, а если `expansionZoom > MAP_MAX_ZOOM` (одинаковые координаты) → `onSelectGroup(ids)`; выбранный выезд — круг точности `accuracyM` и `flyTo`; выбранная область — `fitBounds`. **Всё содержимое подписей Leaflet — DOM-узлы с `textContent`, никогда строка**: `bindTooltip(string)` и `divIcon({ html })` пишут в `innerHTML`, а ФИО и названия областей — данные из базы (сохранённый XSS); в `divIcon` — только число. Контейнер `isolate` и явная высота; подписи зума — из i18n; атрибуция — «© участники OpenStreetMap» со ссылкой на `https://www.openstreetmap.org/copyright` и «Границы: geoBoundaries, МЧС КР / HDX — CC BY 3.0 IGO (ссылка на лицензию), упрощено» (CC BY требует ссылку на лицензию и пометку об изменениях); тексты из i18n, ссылки — константы; префикс Leaflet не убирается; легенда — разметкой поверх карты.
  - `pages/activity/ui/visits-map-tab.tsx` — фильтры (день по умолчанию — сегодня по Бишкеку), запрос, `Suspense` с ленивой картой, панель справа (на телефоне — под картой): без выбора — области со счётчиками из `countByRegion` по **всем** выездам дня (клик = выбор области) и «Выездов за день: N»; область выезда, для которой нет полигона (новое значение справочника), в списке остаётся с пометкой «нет границ на карте» — не пропадает из счёта молча; выбрана область — её выезды по времени с ФИО (клик → выбор точки) и «Все области»; выбран выезд — `VideoReportItem` (сотрудник, ПССИ, дело, время, адрес, видео; кнопки закрыть/удалить по правам), выбрана группа (кластер одинаковых координат) — `VideoReportItem` на каждый её выезд по времени; в обоих случаях «К списку». Смена дня или фильтра сбрасывает выбор; выбранный выезд, которого нет в перечитанных данных, — тоже сброс (не карточка-призрак). Пока грузится другой день/фильтр (`isPlaceholderData`), панель и карта помечены `aria-busy` и приглушены, а заголовок дня берётся из ответа (`data.day`), не из фильтра — прошлый день не выдаётся за новый. Пустой день, ошибка запроса и `MAP_TOO_MANY` — своими текстами.
  - `pages/activity/ui/activity-page.tsx` — вкладки, если есть `kpd.view` **или** `videoReports.view`: «По дням»/«Сводка» — по `kpd.view`, «Карта выездов» (`?tab=map`) — по `videoReports.view`, «Мой КПД» — всем; вкладка из адреса без права → первая доступная; `MonthPicker` в шапке скрыт на вкладке карты (у неё свой день); подзаголовок `activity.subtitle` («…кто не написал») — только при `kpd.view`, у кого одно `videoReports.view` — `activity.subtitleMine` (чужих отчётов он не видит, и шапка не должна обещать их).
  - `shared/i18n/locales/ru.json`, `ky.json` — `activity.tabs.map`, `visitsMap.*`.
  - `frontend/e2e/visits-map.spec.ts` — как `accounts-filters.spec.ts`: заглушка-основание `/api/*` → `[]` первой, затем `/api/auth/me` (с `videoReports.view`) и `/api/video-reports/map` — **предикатами по `url.pathname`, не glob'ом**; **запросы к хосту `tile.openstreetmap.org` перехватываются и отдаются PNG 1×1** (политика OSM запрещает гонять настоящие тайлы ботом). То же правило — для любой автоматической проверки в браузере (verify-ui, Playwright MCP): карту бот открывает только с перехваченными тайлами, руками — человек.
- `STRUCTURE.md` (виджеты `video-visits-map`, `video-report-item`, фича `filter-video-reports`), `MEMORY.md` (источник границ и лицензия, тайлы OSM, предел карты, область = поле `region`).

**Acceptance criteria:**
- [ ] С `videoReports.view` на `/activity` есть вкладка «Карта выездов»; без права её нет, `GET /video-reports/map` → 403.
- [ ] Области окрашены по числу выездов дня с учётом фильтров ПССИ и дела; легенда и подписи на ru/ky.
- [ ] Точки по GPS, при отдалении собираются в кластеры с числом; клик по кластеру приближает, кластер одинаковых координат открывает список.
- [ ] Клик по точке — сотрудник, ПССИ, дело, время, адрес и видео (плеер `shared/ui/video-player`); клик по области — её выезды списком и только её точки.
- [ ] Leaflet, supercluster и GeoJSON — в отдельном чанке: `grep -l 'leaflet-container' dist/assets/*.js` находит ровно один файл — чанк карты; его нет ни во входе (`main-*.js`, имя — из `<script src>` в `dist/index.html`; файлов `index-*.js` сборка не выпускает, проверка по ним прошла бы впустую), ни в статических импортах других чанков (`grep -l 'from"./<чанк карты>'` пусто — только `import("./<чанк карты>")`); `leaflet.css` — отдельным CSS-файлом этого чанка, не в `main-*.css`.
- [ ] День без выездов, ошибка, превышение предела — понятным текстом; атрибуция OSM (со ссылкой на copyright) и geoBoundaries (с лицензией и пометкой «упрощено») видна.
- [ ] ФИО с `<img src=x onerror=…>` в подписи точки и в панели показывается текстом, скрипт не выполняется.
- [ ] Страница «Видеоотчёты» после выноса фильтров и карточки работает как раньше (её тесты зелёные).
- [ ] Тесты написаны и проходят; lint, tsc, build зелёные.

**Implementation outline:**
1. Бэкенд: индекс, DTO, общий построитель фильтров, `visitMap`, маршрут, спеки.
2. Вынос `VideoReportFilters` и `VideoReportItem`; страница видеоотчётов на них, её тесты зелёные.
3. GeoJSON (mapshaper, проверка 8 регионов и размера), `region-counts` (entity), `fill-step`, `visit-clusters` с тестами; `rejectionCode` в `shared/api`.
4. `visits-map.tsx`, вкладка, панель, вкладки по правам, переводы.
5. e2e, проверка бандла, проверка на стенде (несколько выездов с разными координатами), self-review, `STRUCTURE.md`, `MEMORY.md`, `docs/ROLES.md`.

**Test strategy:**
- Unit (Jest): DTO `VideoVisitMapQuery` — без `day` и с несуществующей датой → 400; `video-reports-admin.controller.spec.ts` — `visitMap` под `videoReports.view`; `permissions.spec.ts` — 5 маршрутов.
- Integration (Jest + Postgres): `visitMap` — только этот день, фильтры ПССИ и дела (номер в любом написании), порядок по времени, `fullName/pssiName` в ответе, `limit` 2 при трёх выездах → 422 `MAP_TOO_MANY`; `list` после выноса фильтров отдаёт то же, что раньше.
- Unit (Vitest): `regions.test.ts` — у каждой из 7 областей и «Бишкек» ровно один полигон, других нет (список — литералом в тесте с комментарием «зеркало `KYRGYZSTAN_REGIONS` из `backend/src/config-options/entities/subdivision-region.entity.ts` + «Бишкек» из справочника стенда»: фронтенд бэкенд не импортирует; тестовые файлы `no-hardcoded-text` пропускает); `region-counts.test.ts` (entity) — подсчёт по всем областям, включая область без полигона; `fill-step.test.ts` — ступени (0 — нейтральная, максимум — верхняя); `visit-clusters.test.ts` — на зуме 6 точки Бишкека в одном кластере, на 18 — раздельно; две точки с одинаковыми координатами на зуме 18 — один кластер, `expansionZoom > MAP_MAX_ZOOM`, `leavesOf` отдаёт обе; рамка вокруг Бишкека (42.87, 74.59) возвращает его точку, рамка вокруг Оша — нет (ловит перестановку широты и долготы); `conflict-code.test.ts` — `rejectionCode` для 422; `visits-map-tab.test.tsx` (ленивый виджет подменён `vi.mock`, его колбэки вызываются из теста) — фильтры уходят в запрос (без `limit`/`offset` — `forbidNonWhitelisted` отбил бы их 400), выбор области сужает список, выбор точки показывает карточку с кнопкой видео, область без полигона видна в списке с пометкой, во время `isPlaceholderData` панель `aria-busy`, а заголовок дня — из ответа, тексты пустого дня и `MAP_TOO_MANY`; группа из двух выездов — две карточки; смена дня сбрасывает выбор (статический импорт виджета ловит не этот тест, а проверка бандла из критериев приёмки); `activity-page.test.tsx` — вкладки по `kpd.view`/`videoReports.view`, `?tab=map` без права → первая доступная, `MonthPicker` скрыт на карте.
- E2E (Playwright, сеть подменена, тайлы локальные): видно 8 путей `.visits-map-region`, кластер с числом, клик по точке → имя сотрудника в панели, клик по области → её список; выезд с ФИО-разметкой (`<img src=x onerror=…>`) показан текстом, `page.on('dialog')`/обработчик не сработал.
- Manual: стенд, Chrome — три видео из разных мест (геопозиция через DevTools Sensors), карта показывает их и цвет областей.

---

## Assumptions (проверено)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | Видео на стенде нет — `NOT NULL` встанет без потерь | `SELECT count(*), count(latitude) FROM video_report` | ✅ 0 / 0 |
| 2 | Справочник областей стенда: 7 областей + «Бишкек», города Ош нет; «Ош шардык САКБ» → «Ошская область» | SQL по `subdivision_region`, `config_option` | ✅ |
| 3 | gbHumanitarian KGZ ADM1 — 9 единиц, есть Бишкек и Ош-город, CC BY 3.0 IGO; gbOpen — 7 единиц без городов, ODbL | geoBoundaries API, разбор файла | ✅ |
| 4 | react-leaflet 5.0.0 совместим с React 19, но лицензия Hippocratic-2.1 | `npm view`, LICENSE.md | ✅ (отвергнут) |
| 5 | Leaflet стабильный — 1.9.4, 2.0 — бета 4 (2026-11-12) | `npm view leaflet dist-tags` | ✅ |
| 6 | supercluster 9.1.0 — ESM со своими типами | `npm view supercluster types` | ✅ |
| 7 | Страница не задаёт `Referrer-Policy`/CSP — тайлы OSM получат Referer | `frontend/nginx.conf`, `index.html`, `main.ts` | ✅ |
| 8 | Фильтры списка руководства (`day`, `pssi`, `case`) уже есть в сервисе | `video-reports.service.ts#list` | ✅ |
| 9 | `video-reports/map` не перехватывается `video-reports/:id/:variant` и `video-reports/me` | маршруты контроллеров | ✅ |
| 10 | Вкладки КПД сейчас только при `kpd.view` | `activity-page.tsx` | ✅ (меняется в фазе 2) |
| 11 | Тест `no-hardcoded-text` смотрит только `.ts/.tsx` — названия областей в `.json` его не касаются | `no-hardcoded-text.test.ts` (glob) | ✅ |
| 12 | Плеер уже ленивый, `VideoReportClip` переиспользуется | `entities/video-report/ui/video-report-clip.tsx` | ✅ |
| 13 | e2e подменяют сеть `page.route` | `frontend/e2e/accounts-filters.spec.ts` | ✅ |
| 14 | `video_report` пуст и в `control_like_test` (Postgres хоста) | `SELECT count(*), count(latitude)` | ✅ 0 / 0 (ревью 2026-11-18) |
| 15 | В jsdom 26 нет `navigator.geolocation` и `window.isSecureContext` | `grep -r isSecureContext node_modules/jsdom/lib` — пусто | ✅ → нужна заглушка |
| 16 | Вход сборки — `main-*.js`, файлов `index-*.js` нет | `dist/index.html`, `ls dist/assets` | ✅ |
| 17 | Стенд: бэкенд гоняет миграции при старте контейнера, фронтенд ставит зависимости при смене lock | `docker inspect nod-backend-1/nod-frontend-1`, `scripts/dev-install.sh` | ✅ |
| 18 | Лицензии: leaflet BSD-2-Clause, supercluster ISC (зависимости kdbush ISC, `@types/geojson` MIT), `@types/leaflet` MIT, mapshaper MPL-2.0 (только инструмент) | `npm view … license dependencies` | ✅ |

---

## Out of scope (явно не делаем)

- Геокодирование адресов и проверка, что GPS попадает в выбранную область или в границы КР.
- Порог точности геопозиции (видео с точностью в километры принимается, точность видна кругом на карте).
- Карта за период, треки перемещений, обновление в реальном времени.
- Свой тайл-сервер или кэширующий прокси тайлов.
- Карта в Telegram Mini App.
- Выкатка на прод.

---

## Risks / Unknowns

- Публичные тайлы OSM — без SLA, при злоупотреблении блокируют; для десятков руководителей нагрузка ничтожна. Если владелец запретит внешние запросы — тот же Leaflet без тайлового слоя (области + точки), правка одного слоя.
- Запросы тайлов раскрывают OSM IP руководителя и просматриваемые районы — для внутреннего пилота принято.
- Ответ карты ~1 900 × ~450 Б ≈ 0,9 МБ JSON; nginx стенда не сжимает, на проде сжимает Cloudflare. Для пилота принято; `gzip` в nginx — отдельная задача.
- Компьютер без GPS отдаёт позицию по Wi-Fi/IP с точностью в километры — точка встанет не на улицу выезда.
- iOS Safari: после отказа разрешение сайту возвращается только через настройки — инструкция говорит, где.
- Leaflet в jsdom не проверяем (нулевой размер контейнера) — карта проверяется e2e на подменённых данных; вся логика, которую можно вынести из Leaflet (кластеры, ступени, подсчёт), — чистыми функциями с unit-тестами.
- Ruling R3: позиция не обновляется, пока окно записи открыто — см. «Rulings».
- Лицензионные комментарии сборка вырезает у всех зависимостей (в `dist` нет ни одного `@license` — и у React/MIT тоже); BSD-2 Leaflet и ISC supercluster формально просят сохранять уведомление в копиях. Для внутреннего приложения это принятая практика проекта, не новая; Leaflet к тому же виден ссылкой в префиксе атрибуции. Если приложение когда-нибудь пойдёт наружу — отдельная задача на сводку лицензий сборки для всех зависимостей сразу.

---

## Golden Rule compliance

- ✅ Каждая фаза production-ready
- ✅ Нет stub/MVP/placeholder паттернов
- ✅ Vertical slices, не горизонтальные слои
- ✅ Тесты внутри каждой фазы, не отдельной фазой
- ✅ Claude-scale эстимация
```
