# Code Review — instagram-graph-comments (iteration 4)

**Timestamp:** 2026-11-08 16:00:00
**Verdict:** `APPROVE`
**Iteration:** 4 (контрольный проход после правки M1 из iter3; не цикл NEEDS_FIX)
**Files reviewed:** 33 изменённых + 25 новых файлов кода (без `.claude/`)
**Lines changed:** +1099 / -1192 в отслеживаемых файлах, плюс новые файлы (модуль `instagram-graph/`, `monitoring-graph.*`, миграция, util, форма токена, тесты, `docs/INSTAGRAM_GRAPH.md`)
**Blocking findings:** 0
**Critical findings:** 0
**Minor findings:** 0
**Hard Rules violations:** 0

Ветка `feature/instagram-graph-comments`, изменения не закоммичены. План: `.claude/plans/instagram-graph-comments.md`. Предыдущие отчёты: `code-2026-11-08_14-30-00_…-iter1.md`, `code-2026-11-08_15-10-00_…-iter2.md`, `code-2026-11-08_15-40-00_…-iter3.md`.

Принятые решения плана не пересматривались: Graph не пишет `totalLikes` и историю, вебхук вне рамок, caption не стирается при отсутствии поля, очередь работает только in-process (один инстанс), «Обновить» без токена или для чужого поста отвечает ошибкой (план, Risks: строки 156–160).

Полный прогон гейтов не перезапускался: по словам вызывающего, они зелёные (backend 1553, frontend 1148). Запускались только точечные тесты на копии `backend/` в scratchpad. Файлы проекта не менялись.

---

## Git Diff Snapshot (список файлов)

Отслеживаемые изменённые файлы: `CLAUDE.md`, `MEMORY.md`, `STRUCTURE.md`, `docs/ARCHITECTURE.md`; backend: `app.module.ts`, `instagram/instagram.module.ts`, `instagram/instagram.service.ts` (+spec), `monitoring/entities/monitored-post.entity.ts`, `monitoring/monitoring.controller.ts`, `monitoring/monitoring.module.ts`, `monitoring/monitoring.service.ts` (+spec), `telegram/telegram.formatter.ts`, `telegram/telegram-commands.service.spec.ts`; frontend: `entities/instagram/{api,index,model/*}`, `entities/monitoring/{model/mutations,model/types,ui/monitored-post-card(+test)}`, `features/instagram-connection/ui/{instagram-connection-body,instagram-connection-dialog}.tsx`, `pages/monitoring-post/ui/monitoring-post-page(+test).tsx`, `shared/i18n/locales/{ru,ky}.json`, `shared/store/{index,instagram-modal-store}.ts`, `widgets/monitored-posts/ui/monitored-posts.tsx`.

Новые файлы (untracked): `backend/src/instagram-graph/**` (client, token service и его scheduler, controller, errors, types, module, dto и спеки), `backend/src/migrations/1793300000000-AddMonitoredPostGraphFields.ts`, `backend/src/monitoring/{monitored-post.util,monitoring-graph.service,monitoring-graph.scheduler}.ts` (+спеки), `docs/INSTAGRAM_GRAPH.md`, во frontend: `instagram-graph-form.tsx` (+test), тесты `instagram-connection-body`, `mutations`, `instagram-modal-store`, `monitored-posts`.

После iter3 содержательно изменился только `backend/src/instagram-graph/instagram-graph-token.service.spec.ts:399-423`.

---

## Задача 1. Чувствителен ли исправленный тест к удалению очереди

Тест `should_not_leave_a_refresh_error_of_the_old_token_on_the_new_one` (`instagram-graph-token.service.spec.ts:399-423`) теперь содержит:
- на :407 — `expect(client.getMe).not.toHaveBeenCalled()` после `flush()`;
- на :422 — `expect(service.getStatus().refreshError).toBeNull()` после `await save`.

Проверка на копии `backend/` в scratchpad (`src`, `test`, `package.json`, `tsconfig.json`, `node_modules` подключены симлинком):

| Мутация | Результат |
|---|---|
| `exclusive()` заменён на `return operation();` (очереди нет) | Все 3 теста `save during a refresh` падают. Тест 3 падает на :407: `getMe` вызван 1 раз, ожидалось 0. |
| Без очереди и без утверждения :407 (проверяется только итоговое утверждение) | Тест 3 падает на итоговом `getStatus().refreshError`. Received: «Токен Instagram API недействителен: old token revoked…». Значит, итоговая проверка ловит дефект и сама по себе. |
| Исходные файлы проекта | `src/instagram-graph/`: 4 suites, 63/63 зелёные. |

Вывод: M1 из iter3 закрыт. Удаление очереди тест теперь ловит двумя независимыми утверждениями.

---

## Findings by Dimension

### D1 Correctness — чисто
- `MonitoringGraphService` (`monitoring-graph.service.ts`):
  - `upsertMedia`: гонка вставки обрабатывается через `isUniqueViolation`, победитель перечитывается и обновляется. Если победитель не найден, исходная ошибка пробрасывается.
  - `applyMedia` не стирает `caption` и `commentCount`, если Graph не прислал эти поля.
  - Превью скачивается один раз (`!post.thumbnailMime`). `thumbnail` стоит под `select: false`, а `thumbnailMime` выбирается, поэтому проверка корректна.
  - Выборка `due` (две ветки `where`, обе с `igMediaId IS NOT NULL`) совпадает с планом.
  - `toStoredComment` переводит ISO в unix-секунды, что согласовано с `buildComments` (`* 1000`, `monitoring.service.ts:532`).
- `MonitoringService.check`: сначала Graph, потом лайки. `checkLikes` пишет только колонки лайков через `update`, `previousLikes` берётся по `lastCheckedAt === null`. В точку истории попадает `commentCount`, уже обновлённый через `Object.assign` в `applyMedia`.
- `remindNonCommenters` и `getNonCommenters` переведены на `commentsCheckedAt`. Форматтер Telegram согласован (`neverChecked`).
- Миграция: колонки nullable, unique-constraint назван по конвенции проекта (`UQ_monitored_post_*`, как `UQ_monitored_post_shortcode`). Backfill `commentsCheckedAt = lastCheckedAt`, `down` честный. Timestamp `1793300000000` больше последней миграции `1793141000000`, загрузка идёт по glob (`typeorm.config.ts:23`).
- Нормализация имён: в снимок пишется lowercase, `Account.username` нормализуется в lowercase в DTO (`create-account.dto.ts:31-32`). Сравнения в `nonCommenterAccounts` и `buildComments` совпадают.

### D2 Integration — чисто
- Удалённые `listRecentMedia`, `getMediaMetadata`, `getPostComments` и `snapshotEmpty` нигде в `backend/src`, `frontend/src`, `docs/ARCHITECTURE.md`, `docs/INSTAGRAM_GRAPH.md` и `STRUCTURE.md` не используются. Упоминания остались только в исторических записях `MEMORY.md` и в старом плане в `docs/superpowers/plans`.
- `MonitoringService` извне использует только `TelegramCommandsService.getNonCommenters`, и контракт `NonCommentersResult` согласован.
- `SyncResult.failed` есть и на бэкенде, и на фронтенде. Фронтенд распознаёт протухшую cookie-сессию по `code === 'INSTAGRAM_SESSION_EXPIRED'` (`entities/instagram/lib/session-error.ts`), а не по статусу. Поэтому 503 от Graph (`INSTAGRAM_GRAPH_*`) не открывает диалог cookie.
- Импорт `@/entities/instagram` из `entities/monitoring` повторяет уже принятые в проекте связи `org → account` и `role → session`. `instagramKeys` экспортируется из публичного API.
- Ключи i18n в `ru` и `ky` совпадают (с учётом плюральных суффиксов: ru `one/few/many`, ky `one/other`), `escapeValue: false`.

### D3 Performance — чисто
Тик крона: один `listMedia(25)` и по одному запросу комментариев на каждый пост из `due`. `repo.find` бинарное превью не тянет (`select: false`).

### D4 Error Handling / D6 Failure Mode — чисто
- Изоляция ошибок по посту и прерывание на лимите или недействительном токене работают, `recordAbort` не подменяет исходную ошибку.
- Внешние `try/catch` обоих шедулеров не дают тику уронить процесс.
- Очередь токена после отказа продолжает работу. Это подтверждено тестом и мутацией выше.

### D10 Security — чисто
- Оба маршрута `instagram/graph/*` защищены `@RequirePermission('monitoring.manage')`.
- Токен не возвращается в ответах, вырезается из текстов ошибок (`redact`), `paging.next` не используется.
- На фронтенде статус запрашивается только при `isAdmin`.

### D11 Test Coverage — чисто
- M1 из iter3 закрыт (см. задачу 1).
- Тесты `mutations.test.tsx` проверяют инвалидацию в `onSettled`. В TanStack Query v5 `onSettled` отрабатывает до перехода мутации в `isError`, поэтому `waitFor(isError)` не даёт ложной зелени.
- Сценарии из плана (гонка вставки, отказ без токена, ошибка шифра, изоляция и прерывание, 409, выбор превью, 422 для чужого поста) покрыты в `monitoring-graph.service.spec.ts`.

### Hard Rules — чисто
По всем изменённым и новым `.ts/.tsx` нет `any`, `@ts-ignore`, `@ts-expect-error`, `TODO`, `FIXME`, `eslint-disable`, `console.log` и пустых `catch`. NO FALLBACKS соблюдён: отсутствие токена даёт явный 503, Graph-шаг не глушится, ошибка записи статуса логируется без подмены исходной ошибки. Новые тексты UI оформлены ключами i18n в обоих каталогах.

---

## Minor Findings

Нет.

---

## Blast Radius Analysis

Затронуты маршруты `/monitoring` (sync, create, refresh), `/comments` в Telegram и кнопка «Напомнить о комментарии». Также добавлены два новых крона: опрос каждые 15 минут и продление токена в 04:00. Худший сценарий в проде — токен не вставлен или недействителен. Тогда «Обновить» и «Синхронизировать» отвечают 503 с понятным текстом, проверка лайков по посту не выполняется, крон молчит или пишет `last_error`. Это осознанное решение плана (Risks, строка 160). Миграция аддитивная и обратимая.

---

## Verdict Rationale

Правка iter3 действительно делает тест чувствительным к удалению очереди. Это проверено мутацией, причём каждое из двух новых утверждений ловит дефект независимо. Повторный проход по всему диффу (backend, migration, telegram, frontend, i18n, docs) не нашёл ни реальных багов, ни нарушений правил проекта, ни ложно-зелёных тестов с конкретным сценарием. Вердикт: APPROVE, 0 findings.

---

## Next Action

- **APPROVE** → коммит / finalize.
