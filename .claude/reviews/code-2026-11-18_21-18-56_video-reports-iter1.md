# Code Review — video-reports (iteration 1)

**Timestamp:** 2026-11-18 21:18:56
**Verdict:** `NEEDS_FIX`
**Iteration:** 1 of max 2
**Files reviewed:** 41 изменённых + 49 новых (backend/, frontend/; `.claude/` не ревьюилось)
**Lines changed:** +939 / -231 в отслеживаемых, +6379 строк в новых файлах
**Blocking findings:** 0
**Critical findings:** 2
**Minor findings:** 14
**Hard Rules violations:** 1

---

## Git Diff Snapshot

Ветка `feature/video-reports`, ничего не закоммичено.

Изменены: `.github/workflows/deploy.yml`, `backend/Dockerfile`, `backend/Dockerfile.dev`,
`backend/src/app.module.ts`, `backend/src/auth/permissions{,.spec}.ts`,
`backend/src/chat/chat-upload.controller.ts`, `backend/src/common/i18n/{kpd-texts,kpd.ky}.ts`,
`backend/src/kpd/{kpd-activity.service,kpd-followup.service,kpd.service,kpd.texts,my-kpd.controller}.ts` (+ спеки),
`docs/ROLES.md`, `frontend/src/app/providers/router-provider.tsx`, `frontend/src/app/styles/index.css`,
`frontend/src/entities/chat/ui/video-player.tsx`, `frontend/src/entities/kpd/{index,model/types}.ts`,
`frontend/src/pages/{activity/ui/my-kpd-tab,home/ui/home-page,miniapp/ui/home,miniapp/ui/kpd-day}.tsx` (+ тесты),
`frontend/src/shared/i18n/locales/{ru,ky}.json`, `frontend/src/shared/lib/test-utils.tsx`,
`frontend/src/widgets/app-sidebar/ui/sidebar-content.tsx`, `frontend/vitest.setup.ts`;
переименован `entities/chat/lib/player-i18n.ts → shared/lib/player-i18n.ts`.

Новые: `backend/src/migrations/1794900000000-VideoReports.ts`, `backend/src/storage/send-object{,.spec}.ts`,
`backend/src/video-reports/**`, `frontend/src/entities/video-report/**`,
`frontend/src/features/record-video-report/**`, `frontend/src/pages/video-reports/**`,
`frontend/src/shared/ui/video-player/**`, `frontend/src/widgets/video-report-card/**`.

## Прогоны (только чтение/тесты)

| Проверка | Результат |
|---|---|
| backend `tsc -p tsconfig.build.json` | зелёный |
| backend jest (video-reports, storage, kpd, permissions, chat-upload, i18n) на хосте | 212/217; 5 падений — только `video-transcode.spec` (в brew-ffmpeg нет `drawtext`) |
| backend `video-transcode.spec` в контейнере `nod` | 11/11 зелёный |
| SQL-спек `video-reports.sql.spec` (control_like_test) | зелёный |
| backend eslint по изменённым каталогам | 0 ошибок |
| frontend `tsc -p tsconfig.app.json` | зелёный |
| frontend vitest (68 файлов, вкл. `no-hardcoded-text`, `locales`) | 427/429 в общем прогоне; 2 падения по таймауту (`video-report-card`, `write-kpd-dialog`), по отдельности 8/8 зелёные |
| frontend eslint по изменённым каталогам | 0 ошибок, 2 старых warning |

---

## Files Reviewed (ключевые)

| File | Чем проверено |
|---|---|
| `backend/src/video-reports/video-reports.service.ts` | целиком; транзакция, уборка, вызовы KpdService |
| `backend/src/video-reports/recording-session.ts` | целиком; HMAC, срок, формат |
| `backend/src/video-reports/video-transcode.ts` | целиком + `chat/media/ffmpeg.ts`, `work-queue.ts` |
| `backend/src/video-reports/*controller.ts`, `dto/*` | целиком; права, multer, валидация |
| `backend/src/kpd/kpd.service.ts`, `kpd-activity.service.ts`, `kpd-followup.service.ts` | diff + все вызывающие `saveReport/updateReport/deleteReport/ownDay` |
| `backend/src/storage/send-object.ts` + `chat-upload.controller.ts` | целиком/diff, сверка поведения чата |
| migration + entities | сверка колонок, имён ограничений (`UQ_video_report_sessionId`) |
| `frontend/src/features/record-video-report/**` | целиком; сессия, камера, геопозиция |
| `frontend/src/entities/video-report/**`, `widgets/video-report-card`, `pages/video-reports/**` | целиком; контракт, права, i18n |
| `frontend/src/shared/api/{client,failure-text,conflict-code}.ts` | как показываются 409/410/413/422 |

---

## Сверка стыков бэкенд ↔ фронтенд

- **Пути и типы:** `VideoReportView`, `AdminVideoReportView`, `MyVideoDay`/`OwnVideoDay`, `RecordingSession`/`StartedSession`, `{items,total}`, `VideoCaseState` — совпадают с контрактом и друг с другом поле в поле.
- **Коды:** 409 `CASE_CLOSED` / `SESSION_USED` / `CASE_OPEN` — строки совпадают (`video-reports.constants.ts` ↔ `entities/video-report/model/constants.ts`); 410 и 413 разбираются в `submitFailureText`; 413 даёт multer (`LIMIT_FILE_SIZE` → `PayloadTooLargeException`); 422 показывается серверным текстом.
- **Multipart:** `file`, `region`, `locality`, `street`, `latitude`, `longitude`, `accuracyM`; `caseNumber` не отправляется и отбивается `forbidNonWhitelisted` (тест есть).
- **Права:** `videoReports.view` — список и поток, маршрут `/video-reports`, пункт меню; `manage` — `PATCH /video-cases/:id` и кнопки; `delete` — `DELETE …/media` и кнопка (активна только у закрытого дела). `permissions.spec` считает 4 декоратора.
- **Безопасность:** ключ подписи выведен из `JWT_SECRET` своей меткой; подпись покрывает `sid/acc/case/start/exp`; `timingSafeEqual` с проверкой длины; дело только из сессии; `drawtext` — `textfile` + `expansion=none`, путь проверяется `SAFE_FILTER_PATH`; `<input type=file>` нет (тест); свои видео — `findOneBy({ id, accountId })`, чужое = 404.
- **Транзакция/уборка:** блокировка `account FOR UPDATE`, find-or-create дела, вставка, пересчёт сводки в одной транзакции; сбой — `deleteMany` обоих ключей, ошибка уборки не подменяет исходную; гонка по `sessionId` → 409.
- **Проекция в КПД:** переходный день сохраняется под сводкой и переносится при пересчётах; `saveReport` судисполнителю — 422 (сайт, Mini App, бот); `updateReport/deleteReport` дня с видео — 422; бот отвечает `BOT_VIDEO_ONLY` до «уже записан».
- **Камера:** гасится при закрытии, переснятии, «Назад», размонтировании; запоздалый `getUserMedia` гасится по поколению.
- **i18n/FSD:** ключи есть в ru и ky, тесты `no-hardcoded-text` и `locales` зелёные. Импорт `entities/video-report` → `entities/kpd` (ключи кэша) — есть прецеденты (`role → session`, `monitoring → instagram`).

---

## Critical Findings

### C1. Хвост stderr ffmpeg и серверные пути уходят человеку как текст 422
- **Dimension:** 4 (Error Handling), 10 (Security — утечка информации)
- **Severity:** Critical
- **Where:** `backend/src/video-reports/video-reports.service.ts:363-376`, `backend/src/video-reports/video-transcode.ts:108-150, 164-181`, источник — `backend/src/chat/media/ffmpeg.ts:30, 42`
- **Problem:** `run()` бросает `MediaError` и при ненулевом коде выхода (`${command} завершился с кодом ${code}: ${stderr.trim()}` — до 2000 символов stderr), и при таймауте. `VideoReportsService.transcode` превращает **любой** `MediaError` в 422 с `error.message`, а `requestFailureText` на фронте показывает 422 как есть. Судисполнитель увидит простыню ffmpeg с `/tmp/video-report-XXXX/input`, версиями кодеков и т.п.; таймаут перекодирования (сбой сервера) выдаётся за «плохой файл» с кодом 422.
- **Evidence:**
  ```ts
  } catch (error) {
    if (error instanceof MediaError) {
      throw new UnprocessableEntityException(error.message);
    }
  ```
- **Suggested fix:** в `makeReportVideo` обернуть оба вызова `run('ffmpeg', …)`: `catch (error) { logger.error(...stderr...); throw new MediaError(texts.TRANSCODE_FAILED, { cause: error }) }` с фиксированным текстом «Не удалось обработать видео — запишите выезд заново» (новая константа в `video-reports.texts.ts`); таймаут отличать (например, отдельный класс ошибки или проверка сообщения в `run`) и пробрасывать как обычный `Error` → 500, с логом. В `video-reports.service.spec.ts` добавить тест «ffmpeg упал с кодом — 422 без stderr в тексте».

### C2. Надпись на кадре в альбомной ориентации ~13 px — видимый брак на показе
- **Dimension:** 1 (Correctness — критерий «на кадре впечатаны адрес, дело, время»)
- **Severity:** Critical
- **Where:** `backend/src/video-reports/video-transcode.ts:24-26` (`OVERLAY_MAX_CHARS = 24`), `:106` (перенос), `:195-211` (`fontsize=h/30`)
- **Problem:** размер шрифта от высоты кадра: портрет 405×720 → 24 px, а альбомный 720×405 (вебкамера ноутбука, телефон боком — ровно то, что увидит владелец на стенде) → 13,5 px, при этом перенос по 24 символа рассчитан под портрет — узкий столбик мелкого текста в углу широкого кадра.
- **Suggested fix (конкретно):**
  1. Размеры выхода считать в коде из пробы входа (`source.video.width/height` уже с учётом поворота, а ffmpeg autorotate применяет поворот до фильтров):
     ```ts
     const fit = Math.min(1, MAX_EDGE / Math.max(w, h));
     const outW = Math.round(w * fit), outH = Math.round(h * fit);
     ```
  2. Шрифт — от **длинной** стороны, числом, а не выражением: `const fontSize = Math.round(Math.max(outW, outH) / OVERLAY_FONT_DIVISOR)` с `OVERLAY_FONT_DIVISOR = 32` (≈22 px при 720 в обеих ориентациях); в фильтре `fontsize=${fontSize}`.
  3. Ширина строки — от **ширины** кадра: `const maxChars = Math.floor((outW - 2 * (OVERLAY_X + BOX_BORDER)) / (fontSize * DEJAVU_ADVANCE_EM))` с `DEJAVU_ADVANCE_EM = 0.62` (кириллица DejaVu Sans широкая) → ~26 символов в портрете, ~49 в альбоме; `wrapOverlay(overlay.lines, maxChars)`.
  4. `boxborderw`/`x`/`y`/`line_spacing` тоже масштабировать от `fontSize` (например, `boxborderw = round(fontSize/3)`), чтобы плашка не была кривой на 480p-вебкамере.
  5. Тест в `video-transcode.spec.ts`: для `testsrc` 1280×720 и 720×1280 — проверка вычисленных `fontSize`/`maxChars` (вынести расчёт в чистую экспортируемую функцию `overlayLayout(width, height)`), и что выход альбомного — 720×404/405.

---

## Hard Rules Violations

### H1. Не обновлены `STRUCTURE.md` и `MEMORY.md`
- **Rule source:** `CLAUDE.md` §0 «Доводи задачи до конца», п.1 («…обновлены MEMORY.md / STRUCTURE.md») и таблица триады (строки ~183-198); план, шаг 6 Phase 1 и шаг 4 Phase 2.
- **Where:** `STRUCTURE.md`, `MEMORY.md` — в diff отсутствуют; в `STRUCTURE.md` нет ни `video-reports`, ни `storage/send-object.ts`, ни `shared/ui/video-player`.
- **Violation:** новый модуль бэкенда, общий `send-object`, общий плеер, `pages/video-reports`, перенос `player-i18n` и ключей `chat.player.* → player.*` не отражены в карте; решения (`BAILIFF_POSITIONS`, проекция видео в `daily_report`, переходный день, ветка не вливается в `main`) не записаны в `MEMORY.md`.
- **Suggested fix:** дописать `STRUCTURE.md` (backend `video-reports/`, `storage/send-object.ts`, миграция; frontend `entities/video-report`, `features/record-video-report`, `widgets/video-report-card`, `pages/video-reports`, `shared/ui/video-player`, `shared/lib/player-i18n.ts`) и `MEMORY.md` (список должностей и где он живёт, «КПД сдан с первого видео», запрет текстового КПД/админской правки дня с видео, ключи `player.*`, класс `.video-player`, transcode-спек гоняется только в контейнере).

---

## Minor Findings

- **M1** `frontend/src/features/record-video-report/ui/record-video-report-dialog.tsx:190-196`, `model/constants.ts:9` — время на кадре = выдача сессии на «К записи»; сессия перевыпускается только при остатке < 120 с, то есть предпросмотр до ~8 минут даёт метку, отстающую от реального начала съёмки на минуты. Для доказательства выезда лучше перевыпускать сессию **на каждое** «Начать запись» (один короткий запрос; номер дела уже проверен) — тогда и маржа 120 с перестаёт быть тонким местом.
- **M2** `record-video-report-dialog.tsx:190-196` + `lib/use-camera-recorder.ts:167` — если во время перевыпуска сессии нажать «Назад» или закрыть окно, после `await` вызывается `recorder.start()` без потока → `throw` в async-обработчике = необработанный reject. Фикс: после `await issueSession` проверять `recorder.phase === 'ready'` (или делать `start()` no-op при отсутствии потока).
- **M3** `lib/use-camera-recorder.ts:225-228` — автостоп только по `setTimeout`; во вкладке в фоне (телефон свернули) таймер троттлится, ролик выходит > 31 с и получает 422 уже после загрузки. Фикс: `recorder.start(1000)` и стоп по `performance.now() - begun >= max` в `ondataavailable`, плюс стоп по `visibilitychange: hidden`.
- **M4** `backend/src/video-reports/video-transcode.ts:106` — нет предела числа строк: адрес до 450 символов → ~20 строк, плашка закрывает почти весь портретный кадр. Фикс: `MAX_OVERLAY_LINES` (например, 6) с многоточием на строке адреса.
- **M5** `backend/src/video-reports/my-video-reports.controller.ts:81-85` — multer буферизует до 40 МБ в память до проверки «судисполнитель/сессия»; лимитов `fields`/`fieldSize`/`parts` нет. Для пилота приемлемо; добавить `fields: 6, fieldSize: 1024, parts: 8`.
- **M6** Сироты в MinIO: `ON DELETE CASCADE` от `account` удаляет строки, но не объекты; падение процесса между `putFile` и коммитом оставляет объекты; уборщика префикса `video-reports/` нет.
- **M7** `backend/src/video-reports/video-reports.texts.ts` — серверные 403/422 только по-русски, а сайт показывает их как есть; в ky-интерфейсе судисполнитель получит русский текст (у КПД для этого есть каталог `kpd.ky.ts`).
- **M8** `backend/src/kpd/kpd.service.ts:183-214` — в переходный день `editedByAdmin` сбрасывается в `false`, даже если перенесённый под сводку текст правил администратор: пометка «переписан» теряется.
- **M9** `frontend/src/widgets/video-report-card/ui/video-report-card.test.tsx` (`should_count_todays_trips_against_the_target`) — падает по таймауту в общем прогоне (10 с), по отдельности зелёный; то же у `write-kpd-dialog.test.tsx`. Флак под нагрузкой: прогреть ленивый импорт плеера или увеличить `timeout` у `findBy*`.
- **M10** `backend/src/video-reports/video-transcode.spec.ts` — на хосте с brew-ffmpeg без `drawtext` `npm test` красный; задокументировать (TESTING-скилл/README), что спек гоняется в контейнере, CI ставит Ubuntu-ffmpeg.
- **M11** `backend/src/video-reports/video-reports.service.ts:278-280` — фильтр ПССИ по `account.pssiName`, а КПД учитывает прикомандирование (`effectiveSubdivision`); прикомандированный судисполнитель окажется в чужом ПССИ.
- **M12** `frontend/src/pages/video-reports/ui/video-reports-page.tsx:106` — видимая подпись фильтра `accounts.filters.subdivision` = «Район», а `aria-label` — «Фильтр по ПССИ»; одно понятие — одно имя.
- **M13** `frontend/src/entities/video-report/model/mutations.ts:2` — импорт `@/entities/kpd` из другой сущности (только ключи кэша; есть прецеденты, но для FSD чище инвалидировать из фичи/виджета).
- **M14** Миграция — нет индекса под список руководства (`workDate`, `startedAt DESC`); при 2 000 видео в день пригодится до прода.

---

## Оценка заявленных отклонений исполнителей

| Отклонение | Оценка |
|---|---|
| Числа multipart через свой `Transform` вместо `@Type` | **Приемлемо.** `@Type(() => Number)` даёт `'' → 0` (координата в океане); свой `NumericField` оставляет пустую строку ошибкой, покрыто тестами DTO. |
| `SESSION_RECORD_MARGIN_MS = 120 с` | **Приемлемо как предохранитель от 410**: сессия сверяется после приёма файла, до перекодирования, так что очередь ffmpeg в окно не входит. Но см. M1 — лучше перевыпускать на каждое «Начать запись». |
| «Отправить» ждёт геопозицию до 15 с | **Приемлемо.** Запрос стартует при открытии окна, к концу съёмки он почти всегда уже решён; свой таймер поверх браузерного (окно разрешения) есть. |
| Ключи `chat.player.* → player.*` | **Приемлемо.** Переехали в ru и ky, старых обращений нет, тест `locales` зелёный. Записать в MEMORY (H1). |
| `.chat-player → .video-player` | **Приемлемо.** Других ссылок на `.chat-player` нет. |
| Надпись в альбоме ~13 px | **Неприемлемо для показа** — C2, фикс расписан выше. |

---

## Blast Radius Analysis

Пилот живёт в отдельной ветке и в `main` не вливается, прод не задет. Общие места, которые трогает diff: `ChatUploadController` (вынос Range-отдачи — поведение сохранено, спеки чата зелёные), `KpdService.saveReport/updateReport/deleteReport` (новые отказы касаются только должностей из `BAILIFF_POSITIONS` и дней с видео), чатовый `VideoPlayer` (стал обёрткой). C1 бьёт по каждому судисполнителю, у которого ffmpeg упадёт на файле; C2 — по каждому альбомному ролику.

## Verdict Rationale

Блокирующих дыр нет: подпись сессии, привязка дела к сессии, `textfile` + `expansion=none`, права на маршрутах и в UI, транзакция с уборкой и проекция в КПД сделаны и покрыты тестами. Но два Critical (утечка stderr ffmpeg в текст ошибки; нечитаемая надпись в альбомном кадре — видимая на демонстрации) и нарушение правила триады (`STRUCTURE.md`/`MEMORY.md`) требуют ещё одной итерации.

## Next Action

- **NEEDS_FIX** → ship-it, iteration 2: закрыть C1, C2, H1; Minor — по желанию (рекомендуются M1, M2, M3 — те, что ломают сценарий в поле).
