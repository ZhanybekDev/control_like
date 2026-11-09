# Code Review — instagram-graph-comments (iteration 3)

**Timestamp:** 2026-11-08 15:40:00
**Verdict:** `APPROVE`
**Iteration:** 3 (контрольный проход после доработки M1/M2 из iter2; не цикл NEEDS_FIX)
**Files reviewed:** 33 изменённых + 25 новых файлов кода (без `.claude/`)
**Lines changed:** +1099 / -1192 в отслеживаемых файлах, плюс 3997 строк в новых файлах
**Blocking findings:** 0
**Critical findings:** 0
**Minor findings:** 1
**Hard Rules violations:** 0

Ветка `feature/instagram-graph-comments`, изменения не закоммичены. План: `.claude/plans/instagram-graph-comments.md`. Предыдущие отчёты: `code-2026-11-08_14-30-00_instagram-graph-comments-iter1.md`, `code-2026-11-08_15-10-00_instagram-graph-comments-iter2.md`.

Что изменилось после iter2: сравнение шифротекста в `InstagramGraphTokenService` заменено in-process очередью промисов (`queue` / `exclusive`). `save()` теперь обёртка над `saveNow()`, `refreshIfDue()` — над `refreshNow()`. `refresh_error` пишется внутри очереди, `recordRefreshError` стал приватным, `'superseded'` удалён. Шедулер только логирует.

Решения плана не пересматривались. Бэкенд работает одним инстансом (план, допущение 9), поэтому межпроцессная защита не требуется. Полный прогон гейтов не перезапускался. Для проверки гипотез запускались только отдельные тесты: `instagram-graph-token*` (28/28 зелёные) и копия спеки в scratchpad, где очередь подменена на прямой вызов. Файлы проекта не менялись.

---

## Git Diff Snapshot (список файлов)

Список файлов тот же, что в iter2. В этой итерации содержательно изменились:
- `backend/src/instagram-graph/instagram-graph-token.service.ts` — очередь, `saveNow`/`refreshNow`, приватный `recordRefreshError`;
- `backend/src/instagram-graph/instagram-graph-token.service.spec.ts` — блок `save during a refresh` (3 теста);
- `backend/src/instagram-graph/instagram-graph-token.scheduler.ts` + spec — только лог;
- `STRUCTURE.md`, `MEMORY.md` — описание очереди.

---

## Проверка очереди (задача 1)

| Вопрос | Итог | Обоснование |
|---|---|---|
| Работа после отклонённой операции | ✅ | `exclusive` (token.service.ts:243-250): `this.queue = result.then(() => undefined, () => undefined)`. Хвост резолвится при любом исходе, следующая операция стартует. Тест `should_not_leave_a_refresh_error_of_the_old_token_on_the_new_one` доказывает, что `save` проходит после отклонённого продления. |
| Unhandled rejection | ✅ | Отклонение хвоста гасит второй обработчик в `.then`. `result` возвращается вызывающему. Все вызывающие обрабатывают его: контроллер (`instagram-graph.controller.ts:24`, Nest превращает ошибку в HTTP-ответ) и шедулер (`try/catch`, scheduler.ts:27-38). Синхронный `throw` внутри `operation` (например, `encrypt` в `saveNow`) превращается в отклонение: метод `async`, и вызов идёт внутри `.then`. |
| Потеря результатов/ошибок | ✅ | Вызывающий получает именно `result`, то есть исходный промис операции, а не хвост. Значение и ошибка доходят без изменений. `refreshNow` перебрасывает исходную ошибку после `recordRefreshError`. Сбой записи статуса логируется и исходную ошибку не подменяет (тест `should_rethrow_the_refresh_failure_even_if_it_cannot_be_recorded`). |
| Дедлок при вложенных вызовах | ✅ | Внутри `saveNow` и `refreshNow` вызываются только `encrypt`, `client.getMe`/`refreshToken`, `settings.*`, `getStatus`, `requireToken`, `read`, `recordRefreshError`. Ни один из них не ставит операцию в очередь. Других вызывающих `save`/`refreshIfDue` нет: grep по `backend/src` находит только контроллер и шедулер. |
| Зависание очереди | ✅ | Единственная внешняя операция в секции — `client.request` с `AbortSignal.timeout(20_000)` (client.ts:236), и он ограничивает в том числе чтение тела ответа. Худший случай: `PUT /token` ждёт до ~20 с, пока закончится идущее ночное продление. |
| Состояние читается внутри секции | ✅ | `refreshNow` читает токен и даты уже внутри очереди. Поэтому продление, поставленное после `save`, видит новый токен с возрастом 0 и возвращает `not-due`. |
| Тесты на гонки ловят снятие очереди | ⚠️ частично | Проверено копией спеки, где `exclusive` подменён на `op => op()`. Тесты 1 и 2 падают (`getMe` вызван до конца продления), то есть снятие очереди набор ловит. Тест 3 без очереди проходит: см. M1. |
| Потребители `'superseded'` / публичного `recordRefreshError` | ✅ | Grep по `backend/src`, `frontend/src`, `docs` не находит ни `superseded`, ни внешних вызовов `recordRefreshError`. `TokenRefreshResult` = `'not-configured' \| 'not-due' \| 'refreshed'`, шедулер и его спека согласованы. Frontend этот тип не использует. |
| STRUCTURE.md / MEMORY.md | ✅ | STRUCTURE.md:375-376 и MEMORY.md:15-17 описывают очередь, запись `refresh_error` в сервисе и только лог в шедулере. Упоминаний сравнения шифротекста и `superseded` не осталось. |

---

## Findings by Dimension

### D11 Test Coverage — M1 (ложно-зелёное утверждение в тесте 3)

### D1 Correctness / D2 Integration / D4 Error Handling / D6 Failure Mode — чисто
Повторный проход по `monitoring-graph.service.ts`, `monitoring.service.ts` (дифф), шедулерам, контроллеру, модулю, миграции и мутациям фронтенда новых дефектов не выявил. Одна гонка рассмотрена и отклонена как не-finding. Опрос, начатый со старым токеном, может записать `last_error` после `save()`, который эту ошибку стёр. Но правдоподобный случай — недействительный токен — падает на первом же `listMedia`, так что окно занимает один запрос. К тому же `last_error` перезаписывается ближайшим опросом не позже чем через 15 минут.

### D10 Security — чисто
Токен по-прежнему не попадает в лог и в ответы. Оба маршрута защищены `monitoring.manage`.

### Hard Rules — чисто
`eslint` по четырём изменённым файлам token-сервиса и шедулера — exit 0. Нет `any`, `@ts-ignore`, `TODO`, пустых `catch`. `recordRefreshError` логирует сбой записи и не глушит исходную ошибку, которая пробрасывается (NO FALLBACKS соблюдён).

---

## Minor Findings

### M1. Тест «ошибка продления старого токена не ложится на новый» проходит и без очереди
- **Where:** `backend/src/instagram-graph/instagram-graph-token.service.spec.ts:399-418` (утверждение на :417)
- **Problem:** тест проверяет `status.refreshError`, но `status` — это снимок, который `save()` вернул сразу после своей записи. Запись `refresh_error` из упавшего продления в этот снимок попасть не может, поэтому утверждение не отражает итогового состояния после гонки. Проверено: в копии спеки с `exclusive = op => op()` тест зелёный. При этом в настоящем store к концу теста лежит `refresh_error = "Токен Instagram API недействителен: old token revoked…"`, то есть ровно тот дефект, от которого тест якобы защищает. Набор в целом снятие очереди ловит (тесты 1 и 2 падают), поэтому регрессия не проскочит. Но заявленный в названии теста сценарий не проверяется, так что тест ложно-зелёный в своей части.
- **Suggested fix:** после `await save` добавить `expect(service.getStatus().refreshError).toBeNull();`, а после `await flush()` — `expect(client.getMe).not.toHaveBeenCalled();`, как в двух соседних тестах. Проверено в scratchpad: с этим утверждением тест падает без очереди (Received: «Токен Instagram API недействителен: old token revoked…») и проходит с очередью.

---

## Blast Radius Analysis

Очередь затрагивает только `PUT /api/instagram/graph/token` и ночной крон 04:00. Худший эффект: сохранение токена ждёт до ~20 с, если совпало с идущим продлением. Опрос, «Обновить», «Добавить» и статус очередь не используют (`requireToken`, `getStatus`, `recordSync` вне её). Это корректно: по плану они не пишут токен. M1 касается только теста, на прод он не влияет.

---

## Verdict Rationale

Очередь реализована корректно. Ошибки и результаты доходят до вызывающих, после отказа очередь продолжает работу, необработанных отклонений нет, вложенных вызовов нет, ожидание ограничено таймаутом клиента. Оба остаточных окна гонки из iter2 (M1/M2) закрыты. Удалённые API нигде не используются, документация согласована. Единственная находка — ложно-зелёное утверждение в одном тесте при рабочих соседних тестах, которые регрессию ловят. Это Minor, вердикт оно не блокирует.

---

## Next Action

- **APPROVE** → flow продолжает в verify-ui / finalize. M1 — две строки в спеке, по желанию.
