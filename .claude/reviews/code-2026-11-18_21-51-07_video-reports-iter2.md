# Code Review — video-reports (iteration 2)

**Timestamp:** 2026-11-18 21:51:07
**Verdict:** `APPROVE`
**Iteration:** 2 of max 2
**Files reviewed:** 45 изменённых + новые файлы в backend/ и frontend/ (`.claude/` не ревьюилось)
**Lines changed:** +1021 / -233 в отслеживаемых, ~6996 строк в новых файлах
**Blocking findings:** 0
**Critical findings:** 0
**Minor findings:** 9
**Hard Rules violations:** 0

Предыдущая итерация: `.claude/reviews/code-2026-11-18_21-18-56_video-reports-iter1.md` (NEEDS_FIX: C1, C2, H1).

---

## Git Diff Snapshot

Новое по сравнению с итерацией 1:
- `backend/src/chat/media/media-error.ts` — `MediaTimeoutError extends MediaError`;
- `backend/src/chat/media/ffmpeg.ts` — таймаут `run()` бросает `MediaTimeoutError`;
- `backend/src/video-reports/video-transcode.ts` — `overlayLayout`, `layoutOverlayText` (`MAX_OVERLAY_LINES = 6`), `ffmpegStep`/`transcodeFailure`/`serverFailure`, фиксированный `TRANSCODE_FAILED`;
- `backend/src/video-reports/account-removal.subscriber.ts` (новый) + регистрация в модуле;
- `backend/src/video-reports/video-overlay-layout.spec.ts` (новый), дополнены `video-reports.service.spec.ts`, `video-reports.sql.spec.ts`;
- `backend/src/video-reports/my-video-reports.controller.ts` — `fields: 6`, `fieldSize: 1024`;
- `backend/src/migrations/1794900000000-VideoReports.ts` — `IDX_video_report_started ("startedAt" DESC)`;
- `backend/src/kpd/kpd.service.ts` — `editedByAdmin` переносится с ранее написанным текстом;
- `frontend/src/features/record-video-report/**` — сессия на каждое «Начать запись», `attemptRef`, `start(): boolean`, timeslice 1000 мс, стоп по `performance.now()` и `visibilitychange`; `SESSION_RECORD_MARGIN_MS` удалён;
- `frontend/src/pages/video-reports/ui/video-reports-page.tsx` — подпись/aria фильтра ПССИ как на странице сотрудников;
- `frontend/vitest.setup.ts` — `configure({ asyncUtilTimeout: 10_000 })`;
- `STRUCTURE.md`, `MEMORY.md` — разделы о видеоотчётах.

## Прогоны (только чтение/тесты)

| Проверка | Результат |
|---|---|
| backend `tsc -p tsconfig.build.json` | зелёный |
| backend jest (video-reports, storage, kpd, auth, chat, accounts, common) на хосте | 631/638; падают только `video-transcode.spec` (нет `drawtext` в brew-ffmpeg, ожидаемо) и `chat/upload-preflight.sql.spec` (таймаут хука под параллельной нагрузкой, отдельно 24/24 — к diff не относится) |
| `video-transcode` + `video-overlay-layout` в контейнере `nod` | 17/17 |
| backend eslint | 0 ошибок |
| frontend `tsc -p tsconfig.app.json` | зелёный |
| frontend vitest — **весь набор** (из-за глобальной правки `vitest.setup.ts`) | 173 файла, 1179/1179 |
| frontend eslint `src` | 0 ошибок, 10 старых warning в нетронутых файлах |
| Локальный стенд: миграция и индексы | `VideoReports1794900000000` применена, `IDX_video_report_started` есть |

---

## Проверка закрытия итерации 1

| # | Было | Стало |
|---|---|---|
| C1 | stderr ffmpeg и пути в тексте 422 | Закрыто. Отказ ffmpeg на файле → `MediaError(TRANSCODE_FAILED)`, stderr только в лог; таймаут и незапуск процесса → обычный `Error` → 500. Тесты `video-reports.service.spec.ts:387,409`. |
| C2 | 13 px в альбоме | Закрыто. `overlayLayout`: шрифт `round(max(w,h)/32)` = 23 px в обеих ориентациях, строка 47 знаков в альбоме и 25 в портрете, отступы и плашка от шрифта; масштаб к посчитанным размерам + `setsar=1`. Покрыто `video-overlay-layout.spec.ts`. |
| H1 | STRUCTURE/MEMORY | Закрыто (дополнить — N5). |
| M1 | метка времени отстаёт от записи | Закрыто: сессия на каждое «Начать запись». |
| M2 | `start()` без камеры | Закрыто: `attemptRef` + `start()` → `false`; тесты на «Назад» и закрытие во время запроса. |
| M3 | автостоп только таймером | Закрыто: timeslice 1000 + проверка по `performance.now()` + стоп при `visibilitychange: hidden`. |
| M4 | строки надписи без предела | Закрыто: 6 строк, многоточие на адресе, дело и время целиком. |
| M5 | лимиты multer | Закрыто: `fields: 6`, `fieldSize: 1024` (лишнее 7-е поле — 400 от multer). |
| M6 | сироты MinIO | Частично: удаление сотрудника — подписчик; сбой между `putFile` и коммитом — по-прежнему без уборщика (пилот). |
| M8 | `editedByAdmin` в переходный день | Закрыто. |
| M9 | флаки vitest | Закрыто глобальным `asyncUtilTimeout` (см. N7). |
| M12 | подпись фильтра ПССИ | Закрыто (те же ключи, что у страницы сотрудников). |
| M14 | индекс списка | Закрыто в миграции (см. N3). |
| M7, M11, M13 | только русские серверные тексты, `pssiName` вместо прикомандирования, entity→entity импорт | Не трогались, остаются Minor. |

## Новые части — разбор

### `chat/media/ffmpeg.ts` и поведение чата
`MediaTimeoutError` — подкласс `MediaError`, target ES2023 (настоящие классы, `instanceof` работает). Чат проверяет только `error instanceof MediaError` (`chat/attachment-processing.service.ts:241,244`) — для него таймаут остаётся `MediaError` с тем же текстом «ffmpeg не уложился в N с». Поведение чата не изменилось.

### `account-removal.subscriber.ts`
Сверено с TypeORM (`PostgresQueryRunner.commitTransaction/rollbackTransaction`): `isTransactionActive = false` ставится до `AfterTransactionCommit`/`AfterTransactionRollback`, а при `RELEASE`/`ROLLBACK TO SAVEPOINT` остаётся `true` — проверка «вложенная точка сохранения ≠ коммит» корректна. Единственный путь удаления сотрудника — `AccountsService.remove` → `manager.remove(account)` внутри `manager.transaction` (`accounts/accounts.service.ts:921-945`), других `delete/remove` по `Account` нет. `beforeRemove` читает ключи тем же `event.manager` внутри транзакции до `DELETE`, ключи лежат в `queryRunner.data` (объект мутируется, а не подменяется — переживает `finally` у `EntityPersistExecutor`). `dataSource.subscribers.push(this)`: в `dataSourceOptions` нет `subscribers`-глоба, двойной регистрации нет. Откат и коммит покрыты SQL-тестом `video-reports.sql.spec.ts` («после коммита — только»).

### `vitest.setup.ts`
Весь набор (1179 тестов) зелёный. `testTimeout` 20 000 > `asyncUtilTimeout` 10 000 — тест, не дождавшийся элемента, падает с понятной ошибкой запроса. Тестов вида `expect(findBy…).rejects` нет, так что никто не ждёт отрицательного ответа 10 с. См. N7.

---

## Minor Findings

- **N1** `backend/src/video-reports/account-removal.subscriber.ts:81-84` — скрытый риск: при откате **вложенной** точки сохранения (`isTransactionActive === true`) ключи не сбрасываются, и если внешняя транзакция потом закоммитится, файлы удалятся у строк, которые откат вернул. Сейчас вложенных вызовов нет (удаление сотрудника — транзакция верхнего уровня), но подписчик глобальный. Фикс: в `afterTransactionRollback` сбрасывать ключи на любом откате (без проверки `isTransactionActive`) — худший исход тогда сирота в MinIO, а не удалённое видео живой строки; тест с `manager.transaction` внутри `manager.transaction`.
- **N2** `account-removal.subscriber.ts:66-79` — `deleteMany` ждётся внутри `commitTransaction`: ответ «удалить сотрудника» и соединение пула держатся до ответа MinIO. Ошибка ловится, так что данные в порядке; при желании — `void this.storage.deleteMany(keys).catch(log)`.
- **N3** `backend/src/video-reports/entities/video-report.entity.ts:31-32` vs `migrations/1794900000000-VideoReports.ts:71` — `IDX_video_report_started` есть в миграции, но не в сущности: следующий `migration:generate` предложит его удалить. Фикс: `@Index('IDX_video_report_started', { synchronize: false })` на классе с комментарием про `DESC`.
- **N4** `backend/src/video-reports/video-transcode.ts:157-161` — проба входа: незапустившийся `ffprobe` (обычный `Error` «не запустился») уходит человеку как 422 «Это не видео или файл повреждён», хотя это сбой сервера. Фикс: `if (error instanceof MediaTimeoutError || !(error instanceof MediaError || error instanceof SyntaxError)) throw serverFailure(...)`.
- **N5** `STRUCTURE.md`, `MEMORY.md` — нет `account-removal.subscriber.ts` (и решения «удаление сотрудника → каскад строк + удаление файлов MinIO после коммита»), `MediaTimeoutError` в `chat/media`, `overlayLayout`/`MAX_OVERLAY_LINES`, `video-overlay-layout.spec.ts`. Дописать по строке.
- **N6** `video-transcode.ts:43` — 6 строк по 23 px в альбомном кадре 720×404 — около 43 % высоты; обычно адрес влезает в 1–2 строки и плашка ~25 %, но для длинного адреса в альбоме лучше предел строк по ориентации (например, 4 при `width > height`).
- **N7** `frontend/vitest.setup.ts:59` — глобальные 10 с на `findBy*`/`waitFor` убирают флаки, но маскируют медленный рендер и удлиняют красные прогоны (каждый несработавший `findBy` — 10 с). Приемлемо; аккуратнее — прогреть ленивые чанки (редактор КПД, плеер) в setup и вернуть 1–3 с.
- **N8** Остались Minor итерации 1: M7 (серверные тексты 403/422 только по-русски), M11 (фильтр ПССИ без прикомандирования), M13 (`entities/video-report` → `entities/kpd`), сироты MinIO при падении процесса между `putFile` и коммитом.
- **N9** `backend/src/chat/upload-preflight.sql.spec.ts` (`uses the existing source index at realistic volume`) — `afterEach` упирается в 30 с при параллельной нагрузке; отдельно зелёный. К этому diff не относится, отмечен для потомков.

Наблюдение вне scope: чат по-прежнему показывает человеку `MediaError` с хвостом stderr ffmpeg (`attachment-processing.service.ts:241-243`) — та же проблема, что C1, но в чате; отдельная задача.

---

## Blast Radius Analysis

Ветка не вливается в `main`, прод не задет. Новый глобальный подписчик TypeORM слушает `beforeRemove` только у `Account`, но получает события коммита/отката **всех** транзакций приложения — работа на них пустая (`takePending` по пустому ключу). `MediaTimeoutError` для чата прозрачен. `vitest.setup.ts` касается всех фронтовых тестов — полный прогон зелёный.

## Verdict Rationale

Все Critical и нарушение триады из итерации 1 закрыты и покрыты тестами (unit, SQL, ffmpeg в контейнере, полный vitest). Новые части — подписчик удаления, `MediaTimeoutError`, глобальный таймаут RTL — проверены по исходникам TypeORM и вызывающим; поведение чата не изменилось. Остались только Minor, из них самый весомый — N1 (скрытый риск при вложенных транзакциях, сейчас недостижим).

## Next Action

- **APPROVE** → flow продолжает в verify-ui / finalize. Рекомендуется до коммита закрыть N1, N3, N5 (по несколько строк каждая).
