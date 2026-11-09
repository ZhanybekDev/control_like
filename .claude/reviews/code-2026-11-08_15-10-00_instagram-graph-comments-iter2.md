# Code Review — instagram-graph-comments (iteration 2)

**Timestamp:** 2026-11-08 15:10:00
**Verdict:** `APPROVE`
**Iteration:** 2 of max 2
**Files reviewed:** 33 изменённых + 21 новый файл кода (без `.claude/`)
**Lines changed:** +1098 / -1192 в отслеживаемых файлах, плюс 3891 строка в новых файлах
**Blocking findings:** 0
**Critical findings:** 0
**Minor findings:** 2
**Hard Rules violations:** 0

Ветка `feature/instagram-graph-comments`, изменения не закоммичены. План: `.claude/plans/instagram-graph-comments.md`. Research: `.claude/research/instagram-graph-comments.md`. Предыдущий отчёт: `.claude/reviews/code-2026-11-08_14-30-00_instagram-graph-comments-iter1.md`.
Гейты (lint/build/tests) по словам вызывающего зелёные. Ревьюер их не перезапускал.

Задачи итерации: (1) проверить исправление C1 и M1–M5 из iter1; (2) заново пройти весь дифф. Решения плана не пересматривались: Graph не пишет totalLikes и историю, вебхук вне рамок, логика лайков не меняется, caption не стирается при отсутствии поля.

---

## Git Diff Snapshot (список файлов)

Без изменений относительно iter1, поменялось только содержимое. Изменённые: `CLAUDE.md`, `MEMORY.md`, `STRUCTURE.md`, `docs/ARCHITECTURE.md`, `backend/src/{app.module, instagram/instagram.module, instagram/instagram.service(+spec), monitoring/entities/monitored-post.entity, monitoring/monitoring.{controller,module,service(+spec)}, telegram/telegram.formatter, telegram/telegram-commands.service.spec}.ts`, frontend `entities/instagram/*`, `entities/monitoring/{model/mutations,model/types,ui/monitored-post-card(+test)}`, `features/instagram-connection/ui/{instagram-connection-body,instagram-connection-dialog}.tsx`, `pages/monitoring-post/ui/monitoring-post-page(+test)`, `shared/i18n/locales/{ru,ky}.json`, `shared/store/{index,instagram-modal-store}.ts`, `widgets/monitored-posts/ui/monitored-posts.tsx`.

Новые: `backend/src/instagram-graph/*`, миграция `1793300000000-AddMonitoredPostGraphFields.ts`, `backend/src/monitoring/{monitored-post.util,monitoring-graph.service,monitoring-graph.scheduler}.ts` + спеки, `docs/INSTAGRAM_GRAPH.md`, frontend `instagram-graph-form.tsx` + тесты, `mutations.test.tsx`, `instagram-modal-store.test.ts`, `monitored-posts.test.tsx`, `instagram-connection-body.test.tsx`.

---

## Проверка исправлений iter1

| ID | Статус | Что проверено |
|---|---|---|
| C1 refresh_error | ✅ исправлено | Ключ `instagram.graph.refresh_error` читается в одном месте (`getStatus`, token.service.ts:109). Пишется тоже в одном (`recordRefreshError`, :217, вызов из scheduler.ts:37 внутри собственного try/catch). Очищается в двух местах: `save()` (:160) и успешный `refreshIfDue` (:199). `recordSync` ключ не трогает ни в ветке `failed` (:206), ни в `ok/partial` (:209-212). Grep по `refresh_error\|refreshError` других записей не находит. Frontend: тип (`types.ts:49`), показ в `InstagramGraphForm` (:63) и в `GraphStatusRow` (body.tsx:29). Оба i18n-каталога содержат `graphRefreshError`. Тесты: recordSync ok/failed не стирает, продление стирает, save стирает, scheduler пишет и не падает при сбое записи, тесты frontend на показ. |
| M1 caption | ✅ | `applyMedia` (monitoring-graph.service.ts:294) пишет поле только при `caption !== null`. При insert `null` допустим. Есть тест `should_keep_the_stored_caption_when_graph_omits_it`. |
| M2 комментарий без автора | ✅ | `toGraphComment` возвращает `null` до проверки id/времени. `collect` пропускает такой комментарий с `warn` (только id). Ответы на комментарий без автора собираются. `requireId` для догрузки replies сохраняет fail-fast при отсутствии id. Тесты есть, включая «без времени — всё ещё ошибка». |
| M3 первое продление | ✅ | Порог 24 ч, если `token_expires_at` пуст (`read` отдаёт `null` для `''`), иначе 7 дней. Граница `age < threshold` → ровно 24 ч уже продлевается. Тест `DAY_MS` / `DAY_MS − 1h`. Крон в 04:00: токен, сохранённый после 04:00, продлится через ночь (24–48 ч). Правило Meta «старше 24 ч» отсчитывается от выдачи токена, а выдача ≤ сохранения, так что 400 на «слишком молодой» не будет. Пустой `token_expires_at` после `save()` и до первого успешного продления — согласованная семантика «срок неизвестен». `superseded` его не трогает. Нечитаемая `token_refreshed_at` даёт `NaN < x === false` → продлить (как и задумано). Тексты `graphExpiryUnknown` (ru/ky) и `docs/INSTAGRAM_GRAPH.md` обновлены. |
| M4 graphStatus | ✅ | `useSyncMonitoredPosts.onSettled` инвалидирует `instagramKeys.graphStatus()` и при успехе, и при ошибке. Тесты есть. Кросс-импорт `entities/monitoring → entities/instagram` имеет прецеденты (`role→session`, `org→account`), правил против нет. |
| M5 гонка продления и save | ⚠️ сужена, но не закрыта | Сравнение шифротекста закрывает основное окно: время запроса к Graph, до 20 с. Остаётся окно длиной в запись в БД, плюс путь ошибки не проверяет замену токена. Оба случая см. M1/M2 ниже. Вероятность низкая: нужен клик «Сохранить» ровно во время продления в 04:00. Последствия обратимы. Поэтому Minor, вердикт они не блокируют. |

---

## Findings by Dimension

### D1 Correctness / D6 Failure mode — M1, M2 (остаточные гонки M5)
### D2 Integration — чисто
`MonitoringService.check` → `refreshPost` → `checkLikes`. Запись идёт только через `repo.update` с явными колонками. `getNonCommenters` и `remindNonCommenters` переведены на `commentsCheckedAt`. Telegram-форматтер переведён на `neverChecked`. Все потребители `SyncResult` и `snapshotEmpty` найдены и обновлены. `setOpen(open, tab = 'auto')`: все существующие вызовы передают один аргумент, Radix `onOpenChange` тоже. Регистронезависимость: в снимок пишется username в нижнем регистре, а `account.username` нормализуется к нижнему регистру при записи (`accounts.service.ts:139,345,729`), поэтому сравнение в `nonCommenterAccounts` и `buildComments` сходится.
### D10 Security — чисто
Токен не уходит в лог, в ответы и в `paging.next`. `redact` стоит на ошибках сети и Graph. Оба маршрута под `monitoring.manage`.
### D11 Test coverage — чисто
Каждое исправление iter1 покрыто тестом. Пробел только в M1/M2 ниже: тестов на остаточные окна нет.
### Hard Rules — чисто
В диффе и новых файлах нет `TODO`/`FIXME`/`console.log`/`any`/`@ts-ignore`/пустых `catch`. Ключи i18n в ru и ky совпадают (сверено скриптом). Магические числа вынесены в константы.

---

## Minor Findings

### M1. Остаточное окно гонки: сравнение шифротекста не видит `save()`, чья запись в БД ещё идёт
- **Where:** `backend/src/instagram-graph/instagram-graph-token.service.ts:187-200`; первопричина — `backend/src/settings/settings.service.ts:46-51`
- **Problem:** `SettingsService.setMany` обновляет кеш только **после** `await this.repo.save(...)`. Сценарий: администратор нажал «Сохранить». `getMe` прошёл, `setMany` админа ждёт БД, а кеш ещё держит старый шифр. В этот момент возвращается `client.refreshToken`. Проверка `settings.get(KEYS.token) !== storedBefore` проходит, потому что кеш старый, и refresh запускает свой `setMany`. Обе транзакции первым обновляют строку `token`, поэтому порядок задают блокировки строк: коммит админа, затем коммит refresh. В БД и в кеше (промис refresh резолвится последним) оказывается продлённый **старый** токен. Админ видит «Токен сохранён», но его действие молча откатилось. Окно — одна запись в БД (миллисекунды), совпавшая с ответом Graph в 04:00. Старый токен при этом рабочий (продление прошло), поэтому вреда мало. Но старый токен мог быть заменён осознанно, например перед отзывом приложения.
- **Suggested fix:** сериализовать запись токена внутри процесса без опоры на кеш. Вариант: поле `private tokenGeneration = 0`. `save()` увеличивает его **синхронно** прямо перед `await this.settings.setMany(...)`. `refreshIfDue` запоминает значение до вызова Graph и перед записью сравнивает с ним вместо шифротекста. JS однопоточен, поэтому любой `save()`, начавший запись после старта продления, будет виден. Альтернатива — общий promise-mutex на `save` и `refreshIfDue`. Тест: `settings.setMany` в моке откладывает обновление store (резолвится через `setImmediate`), а `refreshToken` в моке запускает `service.save()` и ждёт, пока его `setMany` начнётся. Ожидание: `superseded`, в store токен админа.

### M2. Ошибка продления старого токена записывается в `refresh_error` поверх только что сохранённого нового
- **Where:** `backend/src/instagram-graph/instagram-graph-token.service.ts:183` (бросает до проверки замены на :187), `backend/src/instagram-graph/instagram-graph-token.scheduler.ts:33-38`
- **Problem:** проверка «токен заменён» есть только на пути успеха. Сценарий: старый токен отозван или истёк, Graph отвечает `190`. Пока шёл запрос (до 20 с), админ вставил новый токен, и `save()` очистил `refresh_error`. Затем `refreshIfDue` бросает исключение, и планировщик пишет `refresh_error = 'Токен Instagram API недействителен…'`. Для нового токена `token_expires_at` пуст, поэтому следующее продление случится через 24–48 ч. Всё это время форма и строка статуса показывают красное «Продление токена не удалось… вставьте новый токен», хотя админ это только что сделал. Срабатывает тот же редкий случай «сохранение в 04:00», но окно здесь — весь запрос к Graph, а не одна запись в БД.
- **Suggested fix:** в `refreshIfDue` обернуть `client.refreshToken` в try/catch. При ошибке, если токен успел смениться (тот же механизм поколения из M1), залогировать и вернуть `'superseded'`, иначе пробросить ошибку. Тест: `refreshToken` в моке меняет токен в store и отклоняется с `InstagramGraphTokenInvalidException`. Ожидание: результат `superseded`, `recordRefreshError` планировщика не вызывается, `refreshError` остаётся `null`.

---

## Blast Radius Analysis

Оба Minor касаются только ночного продления и только редкого совпадения с ручным сохранением токена. Худший исход M1: тихо откатилось сохранение токена, и работает прежний, но рабочий токен. Худший исход M2: ложное красное предупреждение на 1–2 суток. Данные мониторинга, лайки, комментарии и рассылки не затронуты. Опрос, «Обновить», «Добавить», статус и миграция ведут себя корректно.

---

## Verdict Rationale

Все шесть находок iter1 исправлены корректно, с тестами и без регрессий у потребителей. Свежий проход по всему диффу (корректность, интеграция, безопасность, тесты, правила проекта) Critical-дефектов и нарушений Hard Rules не нашёл. Остались два Minor: узкие гонки вокруг ночного продления. По правилам скилла Minor не блокируют APPROVE. Их стоит закрыть одним небольшим изменением (счётчик поколения токена) отдельной правкой.

---

## Next Action

- **APPROVE** → flow продолжает в verify-ui / finalize. M1/M2 — по желанию, одной правкой в `InstagramGraphTokenService` с двумя тестами.
