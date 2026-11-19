# Research — video-visits-map

**Timestamp:** 2026-11-18 22:40
**Task classification:** new-feature + add-library (карта) + изменение уже сделанного (обязательная геопозиция)
**Research triggered:** yes

## Summary

Карта — **Leaflet 1.9.4 напрямую (без react-leaflet) + supercluster 9.1.0** для кластеризации, тайлы `tile.openstreetmap.org` с атрибуцией, границы областей — **geoBoundaries gbHumanitarian KGZ ADM1** (9 единиц, в т.ч. Бишкек и Ош-город отдельными полигонами, CC BY 3.0 IGO), упрощённые mapshaper'ом до статического GeoJSON в репо (~40–70 КБ). Всё — ленивым чанком вкладки. react-leaflet отвергнут из-за лицензии Hippocratic 2.1 (не OSI, обязательство возмещения и арбитраж по правам человека — для системы учёта госслужащих с GPS это юридическая неопределённость), а не из-за техники: технически 5.0.0 с React 19 совместим.

## Current best practices (2026)

- Leaflet в React без обёртки: карта создаётся в `useEffect` на `ref` контейнера и уничтожается `map.remove()` в cleanup — так StrictMode (двойной эффект) не даёт «Map container is already initialized». Данные меняют слои (`setStyle`, `clearLayers` + добавление), а не пересоздают карту.
- Иконки маркеров по умолчанию (`L.Icon.Default`) ломаются в сборщиках (пути к png) — используем `L.circleMarker` и `L.divIcon`, картинок маркеров нет вовсе.
- Кластеризация для сотен–тысяч точек: supercluster (KD-дерево, `getClusters(bbox, zoom)` по `moveend`, `getClusterExpansionZoom` для клика, `getLeaves` для кластера на максимальном зуме — одинаковые координаты). Для ~1900 точек индекс строится за единицы мс.
- Choropleth: GeoJSON-слой с `style(feature)` по счётчику, легенда — обычной разметкой вне Leaflet; последовательная палитра одного тона, 0 — нейтральный цвет.
- Тайлы OSM: обязательна видимая атрибуция «© OpenStreetMap contributors», только `https://tile.openstreetmap.org/{z}/{x}/{y}.png`, браузер должен слать Referer (не ставить `Referrer-Policy: no-referrer`), запрещены предзагрузка/скрейпинг/offline и **headless-боты**, гоняющие карту, — e2e-тесты обязаны подменять тайлы.
- Leaflet + Tailwind v4: в `leaflet.css` 1.9.4 уже есть `max-width: none !important` для тайлов/svg, конфликт с preflight снят; z-index панелей 200–700, контролов до 1000 — контейнер карты в `isolate`, чтобы карта не перекрывала диалоги/меню (`z-50`).

## Ready-made solutions

### leaflet 1.9.4 (npm)
- **Maintenance:** latest stable 1.9.4; 2.0.0-beta.4 вышла 2026-11-12 (ESM-only, без глобального `L`, классы вместо фабрик) — бета, не берём.
- **License:** BSD-2-Clause. **Fit:** high. В пакете есть ESM-сборка; типы — `@types/leaflet` 1.9.22.

### supercluster 9.1.0 (npm)
- **Maintenance:** обновлён 2026-09; ESM, свои типы (`index.d.ts`), зависимость kdbush.
- **License:** ISC. **Fit:** high — чистая функция над точками, без глобалов, тестируется в Vitest без DOM.

### react-leaflet 5.0.0 + react-leaflet-cluster 4.1.3
- **Maintenance:** react-leaflet 5.0.0 (2024-12-14) — peer `react ^19`, `leaflet ^1.9`; react-leaflet-cluster 4.1.3 (2026-03-31) — MIT, обёртка над leaflet.markercluster.
- **License:** react-leaflet — **Hippocratic-2.1**. **Fit:** low (лицензия). Отвергнут.

### leaflet.markercluster 1.5.3 (2.0.0-beta.2)
- **License:** MIT. **Cons:** 1.5.3 (2021) — UMD-плагин, требует глобальный `window.L` до импорта (известная проблема в Vite/ESM); 2.0 — бета под Leaflet 2. **Fit:** medium. Отвергнут в пользу supercluster.

### Альтернатива без тайлов: d3-geo (ISC) + имеющиеся d3-selection/d3-zoom
- SVG-карта только из GeoJSON областей и точек: нет внешних запросов, нет политики OSM. **Cons:** нет улиц и населённых пунктов — по точке не понять, где был выезд; зум внутри Бишкека бессмыслен без подложки. **Fit:** medium. Не берём; если владелец запретит внешние тайлы — тот же Leaflet без `TileLayer` (полигоны + точки на нейтральном фоне), переписывать ничего не придётся.

### MapLibre GL 6.19 + react-map-gl 8.1
- Векторные тайлы, WebGL. **Cons:** ~800 КБ min, нужен источник векторных тайлов (vector.openstreetmap.org — своя политика). **Fit:** low — избыточно.

## Границы областей

| Источник | Единиц | Лицензия | Упрощённый файл | Заметки |
|---|---|---|---|---|
| geoBoundaries **gbOpen** KGZ ADM1 | 7 | ODbL 1.0 (OSM, 2017) | 174 КБ, ~6,4 тыс. точек | Бишкек внутри Чуйской, Ош-город внутри Ошской — справочнику «Бишкек» нечего сопоставить |
| geoBoundaries **gbHumanitarian** KGZ ADM1 | 9 | CC BY 3.0 IGO (МЧС КР, HDX, 2018) | 318 КБ, ~9,4 тыс. точек | Есть `Bishkek (city)` и `Osh (city)`; в Чуйской и Ошской — дыры под города; в Баткенской — дыры анклавов |

Выбор — **gbHumanitarian** (коммит релиза `9469f09`): справочник `subdivision_region` на стенде — 7 областей + «Бишкек», и Бишкек должен быть своим полигоном (85 из 375 судисполнителей). «Ош (город)» сливается с Ошской областью (`-dissolve`): в справочнике города Ош нет, «Ош шардык САКБ» отнесён к «Ошская область». Сопоставление `shapeName` → `name` справочника кладётся свойством `region` в сам GeoJSON (JSON не сканируется тестом `no-hardcoded-text`, а имена — значения из базы).

Обработка (однократно, команда фиксируется комментарием в модуле, который импортирует файл):
`npx mapshaper@0.8.5 geoBoundaries-KGZ-ADM1_simplified.geojson -each 'region=({…})[shapeName]' -dissolve region -simplify 15% keep-shapes -filter-fields region -o precision=0.0001 format=geojson kyrgyzstan-regions.geo.json` → 8 полигонов, ожидаемо 40–70 КБ (≈ 12–18 КБ gzip). Атрибуция: «Границы: geoBoundaries (CC BY 3.0 IGO), МЧС КР / HDX».

## Геопозиция (обязательная)

- `getCurrentPosition` различает `PERMISSION_DENIED` (1), `POSITION_UNAVAILABLE` (2), `TIMEOUT` (3); вне безопасного контекста (`http` по LAN) API недоступен — отдельный текст.
- Permissions API (`navigator.permissions.query({ name: 'geolocation' })`) в iOS Safari ненадёжен: `change` при выдаче разрешения не срабатывает, `query` может вернуть `prompt` после отказа (WebKit bugs 275950, 293089). Не опираемся на него: состояние берём из ответа `getCurrentPosition`, после включения в настройках человек жмёт «Повторить».
- Инструкция включения: Chrome/Android — значок слева от адреса → «Разрешения» → «Геоданные» → «Разрешить», и геолокация телефона включена; iOS — «Настройки → Конфиденциальность → Службы геолокации» включены, Safari — «При использовании», затем «аА» → «Настройки веб-сайта» → «Геопозиция» → «Разрешить».

## Common pitfalls

- `Map container is already initialized` под StrictMode — cleanup `map.remove()`.
- Карта в скрытой вкладке/контейнере с нулевым размером рисуется серой — `map.invalidateSize()` после показа вкладки (Radix `TabsContent` размонтирует неактивные вкладки — карта монтируется уже видимой, но высоту контейнеру задаём явно).
- Тесты, грузящие реальные тайлы OSM, нарушают политику (headless) — в Playwright тайлы перехватываются `page.route` и отдаются локальным PNG; в Vitest Leaflet-часть не монтируется (мок ленивого модуля), чистые функции тестируются отдельно.
- `fitBounds` в jsdom (размер 0) даёт бессмысленный зум — компонент карты в jsdom не тестируем, его проверяет e2e.
- Подписи контролов Leaflet по умолчанию английские («Zoom in») — `zoomInTitle/zoomOutTitle` из i18n; атрибуция — тоже ключами.

## Existing code in project

- `frontend/src/pages/video-reports/ui/video-reports-page.tsx` — фильтры день/ПССИ/дело (DatePicker, SearchableSelect + `subdivisionOptions`) — выносим в общую фичу.
- `frontend/src/pages/video-reports/ui/video-report-item.tsx` — карточка выезда (сотрудник, ПССИ, дело, время, адрес, плеер, кнопки по правам) — переносим в `widgets/video-report-item` и показываем в панели карты.
- `frontend/src/entities/video-report/ui/video-report-clip.tsx` — постер → ленивый плеер `shared/ui/video-player`.
- `frontend/src/entities/config-option` — `useNameLabels().region` (подписи областей ru/ky), `subdivisionOptions`.
- `backend/src/video-reports/video-reports.service.ts#list` — те же фильтры (`day`, `pssi`, `case` с `normalizeCaseNumber`) — выносятся в общий построитель запроса для списка и карты.
- `backend/src/config-options/entities/subdivision-region.entity.ts` — `KYRGYZSTAN_REGIONS` (7 областей) — тест полноты GeoJSON.
- `frontend/nginx.conf` — Referrer-Policy и CSP страницы не задаются: тайлы OSM получат Referer по умолчанию браузера (`strict-origin-when-cross-origin`).

## Recommendation

**Подход:** Leaflet 1.9.4 + supercluster 9.1.0 в одном виджете `widgets/video-visits-map`, подгружаемом `lazy()`; GeoJSON областей gbHumanitarian, упрощённый и сопоставленный со справочником, лежит в виджете; бэкенд — `GET /video-reports/map` (все выезды дня без постраничности, с жёстким пределом и явной 422 при превышении); подсчёт по областям — на клиенте по полю `region` выезда.

**Почему:** обе зависимости — разрешительные лицензии, стабильные версии, без глобалов; кластеризация и подсчёт — чистые функции, тестируемые без DOM; тяжёлое (Leaflet ≈ 42 КБ gzip + CSS + GeoJSON) не попадает в основной бандл.

**Не делаем:** react-leaflet (лицензия), leaflet.markercluster (глобальный `L`), Leaflet 2.0 (бета), MapLibre (вес, векторные тайлы), геокодирование (координаты всегда есть), Permissions API для отслеживания разрешения (ненадёжен в iOS).

## Sources

- https://leafletjs.com/ (2.0 beta 4, 2026-11-12), https://leafletjs.com/2025/05/18/leaflet-2.0.0-alpha.html
- https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css
- npm registry: leaflet 1.9.4, react-leaflet 5.0.0 (Hippocratic-2.1), react-leaflet-cluster 4.1.3 (MIT), leaflet.markercluster 1.5.3 / 2.0.0-beta.2, supercluster 9.1.0 (ISC), @types/leaflet 1.9.22, maplibre-gl 6.19.0, mapshaper 0.8.5
- https://cdn.jsdelivr.net/npm/react-leaflet@5.0.0/LICENSE.md, https://cdn.jsdelivr.net/npm/react-leaflet-cluster@4.1.3/LICENSE
- https://cdn.jsdelivr.net/npm/supercluster@9.1.0/README.md
- https://operations.osmfoundation.org/policies/tiles/, https://wiki.openstreetmap.org/wiki/Tile_usage_policy
- https://www.geoboundaries.org/api/current/gbOpen/KGZ/ADM1/, https://www.geoboundaries.org/api/current/gbHumanitarian/KGZ/ADM1/
- https://github.com/wmgeolab/geoBoundaries (releaseData/gbHumanitarian/KGZ/ADM1, commit 9469f09)
- https://bugs.webkit.org/show_bug.cgi?id=275950, https://bugs.webkit.org/show_bug.cgi?id=293089
- https://github.com/PaulLeCam/react-leaflet/issues (Map container is already initialized, React 19)
