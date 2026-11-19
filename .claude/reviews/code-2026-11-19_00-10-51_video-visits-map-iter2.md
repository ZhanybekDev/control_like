# Code Review — video-visits-map (iteration 2)

**Timestamp:** 2026-11-19 00:10:51
**Verdict:** `APPROVE`
**Iteration:** 2 of max 2
**Files reviewed:** весь набор задачи из iter1 + новые `frontend/src/shared/lib/retryable-import.ts` (+test), `frontend/src/pages/activity/lib/visits-map-module.ts`, обновлённые `visits-map-tab.tsx/.test.tsx`, `entities/video-report/model/{queries,constants}.ts`, `features/record-video-report/lib/request-position.ts` (+test), `widgets/video-visits-map/{model/constants.ts, ui/visits-map.tsx}`, `backend/src/video-reports/video-reports.service.ts`, `video-reports.sql.spec.ts`, `docs/ROLES.md`, `STRUCTURE.md`, i18n
**Blocking findings:** 0
**Critical findings:** 0
**Minor findings:** 3
**Hard Rules violations:** 0

Предыдущий отчёт: `.claude/reviews/code-2026-11-18_23-59-43_video-visits-map-iter1.md` (NEEDS_FIX: C1 + M1–M7).

---

## Проверки (запускались по разрешению вызывающего)

| Проверка | Результат |
|---|---|
| backend tsc (`tsconfig.build.json`) | ✅ 0 |
| backend jest `src/video-reports src/auth` | 197/203 — те же 6 падений `video-transcode.spec.ts` (локальный ffmpeg 8.0.1 без `drawtext`, окружение, не задача); sql-спек зелёный |
| backend eslint `src/video-reports` | ✅ |
| frontend tsc (`tsconfig.app.json`) | ✅ 0 |
| vitest (8 путей) | ✅ 53 файла, 392 теста (было 52/384) |
| eslint изменённых путей | ✅ 0 ошибок (5 старых предупреждений fast-refresh в shared/ui и month-summary-tab, не задача) |
| `vite build` → scratchpad/dist-review2 | ✅; `leaflet-container` только в `video-visits-map-DKsuJUV6.js`, CSS Leaflet — `video-visits-map-CvkAOcNH.css`, в `main-*.css` 0; в `index.html` чанка нет; `main-*.js` берёт его только `import(...)` — перенос загрузчика в `pages/activity/lib` бандл не изменил |
| `playwright test e2e/visits-map.spec.ts` | ✅ 3/3 |

---

## Закрытие находок iter1

| # | Статус | Проверка |
|---|---|---|
| C1 | ✅ закрыто | 3 новых теста: `should_explain_a_failed_request_and_load_the_day_on_retry` (500, 500 → текст + «Повторить» → день, ровно 3 запроса), `should_explain_a_failed_map_chunk_and_load_it_again_on_retry` (сырого `Failed to fetch` нет, «Повторить» → `chunk.load` дважды), `should_reload_the_page_from_the_map_failure`. Загрузчик — настоящий `retryableImport`, свежий в `beforeEach`, через `vi.mock('../lib/visits-map-module')` — без `vi.resetModules` и второго экземпляра React. Плюс `retryable-import.test.ts` (общий промис, удачная загрузка не сбрасывается, провал держится до `reset`). |
| M1 | ✅ | `useVideoVisitMap`: `retry: (n, e) => !isMapTooManyError(e) && n < MAP_RETRIES`; семантика `failureCount` TanStack v5 (0 на первом отказе) даёт ровно один повтор — совпадает с глобальным `retry: 1`; тест `…too_many_visits_without_retrying` проверяет 1 запрос. |
| M2 | ✅ | `VIDEO_REPORT_MAX_ACCURACY_M = 100_000` (зеркало DTO), сравнение с сырой точностью до округления: 100 000 проходит, 100 001 → `unavailable` до камеры; граница покрыта двумя тестами. |
| M3 | ✅ | Фраза о карте теперь в абзаце `videoReports` (docs/ROLES.md:85), из абзаца `notices` убрана. |
| M4 | ✅ | Сырого `message` нет, текст `visitsMap.loadFailed` (ru/ky) объясняет «обновите страницу», есть «Повторить» и «Обновить страницу» (`window.location.reload()`). |
| M5 | ✅ | `OSM_MAX_NATIVE_ZOOM` и `maxNativeZoom` удалены. |
| M6 | ✅ | `visitMap`: `getCount()` по тому же `filtered(query)` до выборки; повторная проверка `rows.length > limit` после `getMany` закрывает гонку между подсчётом и чтением; sql-спек шпионит `SelectQueryBuilder.prototype.getMany` (при отказе не вызван, при «ровно пределе» — 1 раз), шпион снимается в `finally`. |
| M7 | не правилось | Осталось Minor (см. ниже). |

---

## retryable-import — разбор по запросу

```ts
load: () => { pending ??= importer().catch((e) => { failed = true; throw e }); return pending }
reset: () => { if (!failed) return; pending = null; failed = false }
```

- **Бесконечных загрузок нет.** Отклонённый промис остаётся в `pending`, пока его не сбросит `reset()`. Повторные рендеры (включая синхронную повторную попытку рендера React перед показом границы, повторное монтирование вкладки) получают тот же отклонённый промис → `use()` сразу бросает → граница. Новый `import()` возможен только после клика «Повторить». Это строже версии iter1, где сброс шёл в `catch` и любой повторный рендер запускал новую загрузку.
- **Сброс корректен.** `reset()` во время загрузки в полёте — no-op (`failed === false`), второй параллельной загрузки не будет. `reset()` после успеха — no-op, удачный модуль не перезагружается. После провала — `pending = null`, и следующий `load()` даёт новый промис; `setState({ failed: false })` идёт после `reset()`, поэтому повторный рендер уже видит новый промис (порядок в `MapLoadBoundary.render` правильный).
- **Ошибка не из чанка** (например, рантайм Leaflet): `failed` у загрузчика `false`, `reset()` ничего не делает, «Повторить» просто перемонтирует поддерево — тоже без петли: при повторном падении граница снова покажет отказ.
- **Необработанного отклонения нет**: на `pending` подписывается `use()`; цепочка `.catch(...)` перебрасывает ошибку потребителю.
- **FSD**: `retryableImport` — общий примитив в `shared/lib` (экспорт из индекса), конкретный загрузчик — в `pages/activity/lib`, страница по-прежнему статически берёт из виджета только типы (`VisitsMapModule` выводится из `typeof import`, рантайм-импорта нет — подтверждено сборкой).

---

## Minor Findings

- **M1** `frontend/src/pages/activity/ui/visits-map-tab.tsx:325-345`. `MapLoadBoundary` по-прежнему ловит любую ошибку поддерева, в том числе панели и `VideoReportItem`, и называет её «Не удалось загрузить карту… возможно, вышла новая версия». Для ошибки рантайма текст неточен. На пилоте это допустимо; при желании различать по `error instanceof TypeError && /dynamically imported module|Importing a module script failed/` и показывать общий текст.
- **M2** `frontend/src/features/record-video-report/lib/request-position.ts:61-64`. Позиция грубее 100 км показывается текстом `geo.unavailable` («проверьте, что геолокация на телефоне включена»). Для компьютера без GPS и Wi-Fi формулировка неточна. Можно завести отдельную причину `coarse` со своим текстом («точность слишком низкая — включите GPS / откройте с телефона»).
- **M3** `frontend/src/widgets/video-visits-map/ui/visits-map.tsx:259-271`. Перенесено из iter1 (M7): точки (`circleMarker`) недоступны с клавиатуры. Альтернатива — список выездов области в панели.

---

## Hard Rules Check

`CLAUDE.md` и `.claude/rules/*.md`: нарушений нет. Нет `TODO`/`any`/`@ts-ignore`/глушения ошибок, новые тексты (`visitsMap.loadFailed`, `visitsMap.reloadPage`) есть в ru и ky, числа вынесены в константы, `STRUCTURE.md` дополнен двумя новыми файлами.

---

## Blast Radius Analysis

Новые файлы локальны: `retryableImport` используется одним загрузчиком. `getCount()` добавляет один дешёвый запрос по индексу `IDX_video_report_day` к каждому открытию карты. Ограничение повторов касается только запроса карты. Порог точности на клиенте сужает приём ровно до того, что и так отвергал сервер. Поведение остального приложения не меняется.

---

## Verdict Rationale

Все Critical и Minor находки iter1, кроме a11y-замечания, закрыты и покрыты тестами. Загрузчик чанка не зацикливается и сбрасывается только явно. Все гейты зелёные: tsc, eslint, vitest, сборка с изоляцией Leaflet, e2e, sql-спек. Единственные красные тесты — `video-transcode.spec.ts`, это окружение. Остались три Minor, они не блокируют.

## Next Action

- **APPROVE** → verify-ui / finalize. Автоматическая проверка карты в браузере — только с перехваченными тайлами OSM.
