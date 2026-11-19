# Code Review — video-visits-map (iteration 1)

**Timestamp:** 2026-11-18 23:59:43
**Verdict:** `NEEDS_FIX`
**Iteration:** 1 of max 2
**Files reviewed:** ~45 (бэкенд модуля video-reports, 2 миграции, фронт: widgets/video-visits-map, widgets/video-report-item, features/filter-video-reports, features/record-video-report, entities/video-report, pages/activity, pages/video-reports, shared/api, shared/lib/test-utils, i18n, e2e)
**Lines changed:** модуль video-reports и все виджеты/фичи задачи — неотслеживаемые файлы (`??`), построчного diff нет; отслеживаемые файлы задачи (permissions.spec, package.json, activity-page, shared, i18n и соседние задачи) — +588 / −119
**Blocking findings:** 0
**Critical findings:** 1
**Minor findings:** 7
**Hard Rules violations:** 0

Контекст: ветка `feature/video-reports`, всё не закоммичено, в рабочей копии смешаны три задачи. Ревьюилась только «карта выездов + обязательная геопозиция» (план `.claude/plans/video-visits-map.md`, контракт `.claude/plans/video-reports-api-contract.md`, research `.claude/research/video-visits-map.md`). Отклонение руководителя от Ruling R3 — позиция берётся заново на каждое «К записи» — принято как решение, не находка.

---

## Проверки (запускались по прямому разрешению вызывающего)

| Проверка | Результат |
|---|---|
| backend `npx tsc --noEmit -p tsconfig.build.json` | ✅ 0 |
| backend `jest src/video-reports src/auth` | 197/203; 6 падений — только `video-transcode.spec.ts`: в локальном Homebrew ffmpeg 8.0.1 нет фильтра `drawtext` (`No such filter: 'drawtext'`). Окружение, к задаче не относится. `video-reports.sql.spec.ts` — 14/14 на Postgres хоста |
| frontend `npx tsc --noEmit -p tsconfig.app.json` | ✅ 0 |
| frontend vitest (8 путей из задания) | ✅ 52 файла, 384 теста |
| eslint (изменённые пути, фронт и бэк) | ✅ 0 ошибок (1 старое предупреждение в month-summary-tab.tsx) |
| `vite build` → scratchpad/dist-review | ✅ |
| Бандл | `leaflet-container` только в `assets/video-visits-map-D9PijKd4.js` (192 КБ); `leaflet.css` → `video-visits-map-CvkAOcNH.css`, в `main-*.css` 0 вхождений; чанк не в `<link rel=modulepreload>` в index.html; `main-*.js` берёт его только через `import("./video-visits-map-….js")`; supercluster и GeoJSON — в том же ленивом чанке |
| `playwright test e2e/visits-map.spec.ts` | ✅ 3/3 (тайлы перехвачены по `hostname === tile.openstreetmap.org`) |
| Стенд `\d video_report` | latitude/longitude/accuracyM `not null`, `IDX_video_report_day` есть |
| lock-файл | добавлены только leaflet (BSD-2), supercluster (ISC), kdbush (ISC), @types/leaflet, @types/geojson (MIT) |

---

## Files Reviewed

| File | Read imports? |
|---|---|
| `backend/src/migrations/1795000000000-VideoReportPositionRequired.ts`, `1795000000001-VideoReportDayIndex.ts` | ✅ сверено с сущностью и миграцией `VideoReports` |
| `backend/src/video-reports/{entities/video-report.entity.ts, video-reports.service.ts, views.ts, constants.ts, texts.ts, dto/*.ts, video-reports-admin.controller.ts}` | ✅ маршруты `my-video-reports.controller` на пересечение с `/video-reports/map` |
| спеки: `video-reports.service.spec.ts`, `video-reports.sql.spec.ts`, `submit-video-report.dto.spec.ts`, `video-reports-admin.controller.spec.ts`, `auth/permissions.spec.ts` | ✅ |
| `frontend/src/widgets/video-visits-map/**` | ✅ |
| `frontend/src/pages/activity/ui/{visits-map-tab, activity-page}.tsx` + тесты | ✅ роутер `/activity`, сайдбар |
| `frontend/src/entities/video-report/**`, `shared/api/conflict-code.ts`, `shared/lib/test-utils.tsx` | ✅ queryClient (`retry: 1`), i18n (`escapeValue: false`) |
| `frontend/src/features/{record-video-report, filter-video-reports}/**`, `widgets/video-report-item/**`, `pages/video-reports/**` | ✅ |
| `frontend/src/shared/i18n/locales/{ru,ky}.json` (ключи задачи) | ✅ паритет, удалённые ключи нигде не используются |
| `frontend/e2e/visits-map.spec.ts`, `playwright.config.ts`, `.gitignore` (`e2e/screenshots/` игнорируется) | ✅ |
| `docs/ROLES.md`, `STRUCTURE.md`, `MEMORY.md` | ✅ |

---

## Что проверено и чисто (по запросу вызывающего)

- **XSS.** Подписи точек и областей — `span.textContent` → `bindTooltip/setTooltipContent(HTMLElement)` (Leaflet 1.9 кладёт узел через `appendChild`); значок кластера — `divIcon({ html: HTMLElement })` с одним числом; `title` маркера — свойство, не разметка. Единственная HTML-строка — атрибуция: собрана из статичных i18n-текстов и констант-ссылок через DOM и `innerHTML`-сериализацию. Данных из базы в `innerHTML` нет. e2e подтверждает: `<img onerror>` в ФИО показан текстом в подписи, списке и карточке, `window.__xss` не определён.
- **Права.** `@RequirePermission('videoReports.view') @Get('video-reports/map')`; `permissions.spec` — 5 маршрутов у admin-контроллера; спек контроллера — `visitMap → videoReports.view`. Вкладка — только при `videoReports.view`, `?tab=map` без права → первая доступная (тест есть). Маршрут не пересекается с `video-reports/:id/:variant` (другое число сегментов) и `video-reports/me`.
- **FSD.** `pages/activity` из ленивого виджета берёт только `import type { VisitsMapProps }` и `typeof import(...)`; значение — только через `import()`. Виджеты импортируют лишь entities/shared, фича фильтров — entities/shared.
- **Утечки Leaflet.** `map.remove()` + `ResizeObserver.disconnect()` в очистке эффекта создания; остальные очистки (контрол зума, атрибуция, `off('moveend')`, круг точности) безопасны и после `remove()` (контролы снимаются по `unload`, `Layer.remove` без карты — no-op). Вкладки Radix размонтируют карту при уходе — она уничтожается.
- **MapLoadBoundary вместо `lazy`** — обоснованно: `React.lazy` навсегда кэширует отказ (повтор невозможен без пересоздания компонента), а `MAPPED_REGIONS` для панели нужен из того же чанка; общий сбрасываемый промис + `use()` закрывают оба случая. Граница нужна в любом варианте — в приложении общей нет. (Оговорки — M4.)
- **Миграция NOT NULL.** Проверяет строки без координат и падает с числом, ничем не заполняет; `down()` симметричен; на стенде применена. Индекс `IDX_video_report_day` — и в миграции, и в `@Index` сущности.
- **Обязательность координат.** Сервер: `requirePosition` после `SESSION_USED`, до проверки области и `mkdtemp` → 422 `POSITION_REQUIRED`; DTO — формат/пара/диапазон → 400; БД — `NOT NULL` (интеграционный тест на `23502`). Клиент: «К записи» не ведёт к `startSession/getUserMedia` без `status === 'ready'`, `send` — только с координатами, `coordinates` в типе обязательны, форма отправки всегда содержит три поля.
- **Контракт.** Фронт/бэк совпадают: `GET /video-reports/map?day=&pssi=&case=` → `{ day, items: AdminVideoReportView[] }`, без `limit/offset`, 422 `MAP_TOO_MANY` (строка-константа одинаковая), типы координат ненулевые на обеих сторонах и в контракте.
- **Лицензии/атрибуция.** «© участники OpenStreetMap» → `/copyright`; «Границы: geoBoundaries, МЧС КР / HDX — CC BY 3.0 IGO (ссылка на лицензию), упрощено»; префикс Leaflet сохранён; происхождение и команда mapshaper — в `regions.ts`. GeoJSON 26 КБ, 8 полигонов, у Чуйской есть дыра под Бишкек, у Баткенской — под анклавы.
- **Политика тайлов OSM.** Unit-тесты Leaflet не рендерят (виджет и вкладка подменены `vi.mock`); e2e перехватывает хост тайлов до `goto`.
- **i18n.** Все ключи `videoReports.record.geo.*`, `activity.tabs.map`, `visitsMap.*` есть в ru и ky; ky-тексты ссылаются на реальные подписи кнопок («Жаздырууга өтүү», «Кайталоо»).

---

## Critical Findings

### C1. Пути отказа вкладки карты не покрыты тестами
- **Dimension:** 11 (Test Coverage), 4 (Error Handling)
- **Severity:** Critical
- **Where:** `frontend/src/pages/activity/ui/visits-map-tab.tsx:28-36, 94-103, 337-360`; `frontend/src/pages/activity/ui/visits-map-tab.test.tsx` (нет соответствующих `it`)
- **Problem:** в `visits-map-tab.test.tsx` нет ни одного теста на (а) общий отказ запроса карты (не `MAP_TOO_MANY`) → текст `requestFailureText` + «Повторить» → `refetch`; (б) отказ загрузки ленивого чанка → `MapLoadBoundary` показывает `visitsMap.loadFailed` и «Повторить», после чего `loadMapModule()` грузит модуль заново (сброс `mapModule = null`). `MapLoadBoundary` и сбрасываемый промис в плане не было — это новая логика реализации, и её регрессия (например, кэш отказа не сброшен) делает карту недоступной до перезагрузки страницы, а без границы — роняет всё дерево. Критерий приёмки плана «…ошибка… — понятным текстом» проверен только для пустого дня и `MAP_TOO_MANY`.
- **Evidence:**
  ```tsx
  mapModule ??= import('@/widgets/video-visits-map').catch((error: unknown) => {
    mapModule = null
    throw error
  })
  ```
  `grep -n "Повторить\|500\|retry" visits-map-tab.test.tsx` — пусто.
- **Suggested fix:** два теста в `visits-map-tab.test.tsx`: 1) `stubApi({ map: [() => new Response(null, { status: 500 }), (day) => jsonResponse({ day, items })] })` → виден текст отказа, клик «Повторить» → карта с данными; 2) `vi.doMock`/фабрика `vi.mock` для `@/widgets/video-visits-map`, бросающая при первом импорте и отдающая модуль при втором (или вынести `loadMapModule` в `lib/` с инъекцией загрузчика и проверить его отдельно) → виден `visitsMap.loadFailed`, «Повторить» → `data-testid="visits-map"`. Модульный `mapModule` между тестами сбрасывать (`vi.resetModules()`), иначе тесты зависят от порядка.

---

## Minor Findings

- **M1** `frontend/src/entities/video-report/model/queries.ts:44-50` — глобальный `retry: 1` (`shared/api/query-client`) повторяет и 422 `MAP_TOO_MANY`: сервер дважды читает 10 001 строку с join'ами, а текст «сузьте выбор» появляется после паузы повтора. Фикс: `retry: (count, error) => !isMapTooManyError(error) && count < 1` в `useVideoVisitMap` (или `retry: false` для 4xx).
- **M2** `frontend/src/features/record-video-report/lib/request-position.ts:64` против `backend/src/video-reports/dto/submit-video-report.dto.ts:25,98` — DTO отвергает `accuracyM > 100 000` (400), а клиент такую позицию считает `ready`. С обязательной геопозицией человек с позицией «по IP» (компьютер без Wi-Fi/GPS) снимет ролик, отправит до 40 МБ и получит общий 400 после съёмки. Фикс: в `requestPosition` позицию с `accuracy > MAX_ACCURACY_M` (общая константа, зеркало серверной) возвращать как `{ status: 'failed', reason: 'unavailable' }` до камеры.
- **M3** `docs/ROLES.md:83` — фраза «То же `videoReports.view` открывает вкладку «Карта выездов»…» вставлена в абзац про `notices` (между уведомлениями и Zoom) и читается как часть раздела уведомлений. Фикс: перенести в абзац «Видеоотчёты — раздел `videoReports`» (строка 85), убрать «То же».
- **M4** `frontend/src/pages/activity/ui/visits-map-tab.tsx:331-360` — граница ловит любую ошибку дерева (в том числе панели и `VideoReportItem`) и показывает пользователю сырой `error.message` («Failed to fetch dynamically imported module: …») под заголовком про карту; для названного в комментарии случая «после выкатки старого чанка уже нет» «Повторить» не поможет (404 навсегда), а часть браузеров кэширует проваленный модульный импорт. Фикс: вторая кнопка/ссылка «Обновить страницу» (`window.location.reload()`), сырое сообщение — не в основной текст (или только в `console.error`).
- **M5** `frontend/src/widgets/video-visits-map/model/constants.ts:11`, `ui/visits-map.tsx:132` — `maxNativeZoom: OSM_MAX_NATIVE_ZOOM` (19) при `maxZoom: MAP_MAX_ZOOM` (18) ничего не делает: зум выше 18 недостижим. Фикс: убрать константу и опцию.
- **M6** `backend/src/video-reports/video-reports.service.ts:332-339` — при `MAP_TOO_MANY` сервер сначала читает и гидрирует до 10 001 строки с делом и сотрудником и только потом отказывает. В пилоте принято (≈1 900/день), но дешевле `getCount()` по тому же `filtered(query)` до выборки, если число может приблизиться к пределу.
- **M7** `frontend/src/widgets/video-visits-map/ui/visits-map.tsx:259-271` — точки (`circleMarker`, SVG) недоступны с клавиатуры, в отличие от кластеров (`keyboard: true`). Альтернатива есть (список выездов области в панели), поэтому Minor; при желании — пометить контейнер карты `aria-describedby` с подсказкой про список.

---

## Hard Rules Check

`CLAUDE.md` и `.claude/rules/*.md` прочитаны. Нарушений нет: нет `TODO/FIXME`, `any`, `@ts-ignore`, глушения ошибок; новые тексты — ключами в оба каталога; магические числа вынесены в константы; миграция не подставляет значения (NO FALLBACKS); STRUCTURE.md, MEMORY.md, docs/ROLES.md обновлены (с оговоркой M3).

---

## Blast Radius Analysis

Бэкенд: новая ветка `submit` (422) затрагивает только судисполнителей с видеоотчётами; `filtered()` общий для `list` и `visitMap` — регрессия фильтров ударила бы по обоим, но `should_page_and_filter_the_admin_list` зелёный. Миграция NOT NULL упадёт явно, если в базе появятся строки без координат (ветка в прод не идёт). Фронт: `ActivityPage` теперь показывает вкладки и при одном `videoReports.view` — затрагивает всех с этим правом; Leaflet изолирован в ленивом чанке, на вход сборки не влияет. Главный риск в проде — путь отказа вкладки (C1), он не проверен.

---

## Verdict Rationale

Блокирующего нет: безопасность (XSS, права), бандл, лицензии, политика тайлов, контракт, миграция и обязательность координат проверены чтением кода, сборкой и запуском тестов (в том числе e2e). Есть одна Critical-находка по правилу «новая логика без тестов» — пути отказа вкладки карты (ошибка запроса и ошибка загрузки чанка с повтором) не покрыты. Остальное — Minor.

---

## Next Action

- **NEEDS_FIX** → ship-it закрывает C1 (по желанию — M1–M5), затем review-code iteration 2.
