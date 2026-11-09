# Code Review — instagram-graph-comments (iteration 1)

**Timestamp:** 2026-11-08 14:30:00
**Verdict:** `NEEDS_FIX`
**Iteration:** 1 of max 2
**Files reviewed:** 33 изменённых + 21 новый файл кода (без `.claude/`)
**Lines changed:** +1078 / -1192 в отслеживаемых файлах, плюс ~3586 строк в новых файлах
**Blocking findings:** 0
**Critical findings:** 1
**Minor findings:** 5
**Hard Rules violations:** 0

Ветка `feature/instagram-graph-comments`, изменения не закоммичены. План: `.claude/plans/instagram-graph-comments.md` (8 итераций review-plan). Research: `.claude/research/instagram-graph-comments.md`.
Гейты (lint/build/tests в backend и frontend) по словам вызывающего зелёные, ревьюер их не перезапускал.

---

## Git Diff Snapshot (список файлов)

Изменённые: `CLAUDE.md`, `MEMORY.md`, `STRUCTURE.md`, `docs/ARCHITECTURE.md`,
`backend/src/app.module.ts`, `backend/src/instagram/instagram.module.ts`, `backend/src/instagram/instagram.service.ts` (−285, удалён мёртвый скрапинг постов и комментариев), `backend/src/instagram/instagram.service.spec.ts`,
`backend/src/monitoring/entities/monitored-post.entity.ts`, `monitoring.controller.ts`, `monitoring.module.ts`, `monitoring.service.ts`, `monitoring.service.spec.ts`,
`backend/src/telegram/telegram.formatter.ts`, `telegram-commands.service.spec.ts`,
frontend: `entities/instagram/{api,index,model/*}`, `entities/monitoring/{model/mutations,model/types,ui/monitored-post-card(+test)}`, `features/instagram-connection/ui/{instagram-connection-body,instagram-connection-dialog}.tsx`, `pages/monitoring-post/ui/monitoring-post-page(.test).tsx`, `shared/i18n/locales/{ru,ky}.json`, `shared/store/{index,instagram-modal-store}.ts`, `widgets/monitored-posts/ui/monitored-posts.tsx`.

Новые: `backend/src/instagram-graph/*` (client, errors, types, token service и scheduler, controller, module, dto, спеки), `backend/src/migrations/1793300000000-AddMonitoredPostGraphFields.ts`, `backend/src/monitoring/{monitored-post.util,monitoring-graph.service,monitoring-graph.scheduler}.ts` + спеки, `docs/INSTAGRAM_GRAPH.md`, frontend `instagram-graph-form.tsx` + тесты, `mutations.test.tsx`, `instagram-modal-store.test.ts`, `monitored-posts.test.tsx`, `instagram-connection-body.test.tsx`.

---

## Files Reviewed

| File | Проверено |
|---|---|
| `instagram-graph.client.ts` / `.errors.ts` / `.types.ts` | целиком; разбор Graph-времени `+0000` проверен в node 22 (парсится корректно) |
| `instagram-graph-token.service.ts` / `.scheduler.ts` | целиком; взаимодействие с `recordSync` из `MonitoringGraphService` |
| `instagram-graph.controller.ts`, `dto/update-graph-token.dto.ts`, `instagram-graph.module.ts` | права сверены с `instagram.controller.ts` (тот же `monitoring.manage`), `@Public` нет |
| `monitoring-graph.service.ts` / `.scheduler.ts` | целиком; `isUniqueViolation` из `common/db.constants` (общий хелпер) |
| `monitoring.service.ts` | целиком + diff против HEAD; потребители: `monitoring.controller.ts`, `telegram-commands.service.ts` |
| миграция + сущность | имя UQ по конвенции `UQ_monitored_post_shortcode`, `down` симметричен |
| `telegram.formatter.ts` | ветка `neverChecked` |
| frontend: `api/client.ts`, мутации/запросы, диалог, форма, строка статуса, карточка, страница поста, стор, i18n | гейт `isAdmin` = `monitoring.manage`, обработка 401/кодов, плюрализация ru/ky |
| спеки: client, token service/scheduler, controller, monitoring-graph service/scheduler, monitoring.service | проверены на осмысленность ожиданий |

---

## Findings by Dimension

### D1. Correctness / D4. Error handling — C1 (см. ниже), M1, M2
### D6. Failure mode — C1 (ошибка продления токена пропадает из статуса через ≤15 минут), M3, M5
### D2. Integration — M4 (статус официального API не перечитывается после синхронизации)
### D10. Security — чисто: токен не попадает ни в логи, ни в ответы. `paging.next` не используется. `redact` стоит на путях сетевых ошибок и ошибок Graph. Body PUT никто не логирует. Оба эндпойнта под `monitoring.manage`. Ответ 401 наружу не уходит.
### D11. Test coverage — тесты по существу (пагинация, replies, предохранитель 200 страниц, маппинг 190/4/17/32/613/100, изоляция по посту, прерывание на лимите и токене, 409, `commentsCheckedAt` в remind/getNonCommenters, базовая точка истории). Пробел: нет теста, который связывает продление токена и следующий опрос (см. C1).

---

## Critical Findings

### C1. Ошибку продления токена стирает ближайший успешный опрос: администратор её не видит
- **Dimension:** 1 / 4 / 6
- **Severity:** Critical (не выполнен критерий приёмки Phase 1: «Ежедневный крон продлевает токен старше 7 дней; ошибка видна в статусе»)
- **Where:** `backend/src/instagram-graph/instagram-graph-token.scheduler.ts:36`, `backend/src/instagram-graph/instagram-graph-token.service.ts:166-175`, `backend/src/monitoring/monitoring-graph.service.ts:251-255`
- **Problem:** при сбое продления в 04:00 вызывается `recordError('Продление токена: …')`, и сообщение пишется в общий ключ `instagram.graph.last_error`. Токен при этом ещё жив, поэтому в 04:15 `pollRecent` заканчивается успешно и вызывает `recordSync({status:'ok'})`, а тот безусловно пишет `last_error = ''`. Так ошибка продления видна в статусе не дольше 15 минут ночью. Если продление падает каждую ночь по постоянной причине (нет права у приложения, токен выдан не тем способом и т.п.), админ не узнает об этом до истечения 60 дней. Тогда весь опрос упадёт с `code 190`, комментарии и «Обновить» перестанут работать. Форма при этом показывает либо «срок станет известен после первого продления», либо старую дату окончания, и никакого предупреждения нет. `tokenRefreshedAt` в UI не выводится.
- **Evidence:**
  ```ts
  // instagram-graph-token.service.ts
  await this.settings.setMany({
    [KEYS.lastSyncAt]: now.toISOString(),
    [KEYS.lastError]: outcome.status === 'partial' ? outcome.error : '',
  });
  ```
- **Suggested fix:** развести источники ошибок. Завести отдельный ключ `instagram.graph.refresh_error`: его пишет `InstagramGraphTokenScheduler` при сбое (через новый метод `recordRefreshError`), а очищают успешный `refreshIfDue` и `save()`. `recordSync` этот ключ не трогает. В `InstagramGraphStatus` добавить `refreshError: string | null`, во frontend-типе тоже, и показывать его в `InstagramGraphForm` и `GraphStatusRow` отдельной строкой («Продление токена: …»). Нужны тесты: (а) `recordSync ok` не стирает ошибку продления; (б) успешное продление её стирает; (в) `save()` её стирает. Фронтенд-тест на показ строки.

---

## Hard Rules Violations

Нет. NO FALLBACKS соблюдён: ошибки шифра переводятся в 503, а не глушатся. Невалидное время даёт ошибку, а не запись. Пропущенный курсор даёт ошибку, а не обрезание. Нет `TODO`/`FIXME`/`console.log`/`any`/`@ts-ignore`. Новый текст во frontend вынесен в ключи i18n в обоих каталогах. Магические числа вынесены в константы.

---

## Minor Findings
_(не блокируют APPROVE, но записаны)_

- **M1** `backend/src/monitoring/monitoring-graph.service.ts:290-293` — `applyMedia` безусловно пишет `caption: media.caption`. Каждый тик это затрагивает 25 последних постов, и каждое «Обновить» тоже. Если Graph не отдаёт `caption` для Instagram Login (в research это помечено как риск), будут обнулены подписи, ранее полученные скрапингом. Для `takenAt` и `commentsCount` «поле не пришло → не перезаписываем» уже сделано, для caption — нет. Fix: до слияния проверить на реальном токене (manual-шаг плана). Если caption не приходит, вообще не включать его в patch при `undefined` из Graph: тогда в клиенте нужно различать «поле отсутствует» и «подписи нет», например `caption: string | null | undefined`.
- **M2** `backend/src/instagram-graph/instagram-graph.client.ts:289-295` — комментарий без `from.username` и без `username` (у Graph такое бывает для удалённых или ограниченных авторов) бросает `InstagramGraphRequestError` на весь пост. После этого снимок этого поста не обновляется ни одним тиком, и напоминание уйдёт сотрудникам, которые уже написали. Такой комментарий заведомо не принадлежит активному сотруднику. Fix: пропускать комментарий без автора с `logger.warn` (id комментария и поста). Это не fallback: у комментария без автора нет данных для фильтра. Добавить тест.
- **M3** `backend/src/instagram-graph/instagram-graph-token.service.ts:135,153` — первое продление стоит через 7 дней после `save()`. Если администратор вставил токен, сгенерированный давно (до конца 60 дней осталось меньше недели), токен умрёт до первого продления, и всю неделю статус будет показывать «срок неизвестен». Fix: записывать `tokenRefreshedAt` так, чтобы первое продление пришлось на ближайшую ночь после 24 ч, например `now − (REFRESH_AFTER_MS − 1 день)`. Либо хранить отдельный `token_saved_at` и продлевать при возрасте ≥ 24 ч, если `tokenExpiresAt` пуст. Поправить текст `graphExpiryUnknown` («через 7 дней»).
- **M4** `frontend/src/entities/monitoring/model/mutations.ts:14-21` — `useSyncMonitoredPosts` не инвалидирует `instagramKeys.graphStatus()`. При этом сообщение `monitoring.syncFailed` отправляет администратора «в статус официального API». При `staleTime: 30_000` статус, открытый в последние 30 с, покажет старые `lastSyncAt`/`lastError`. Fix: в `onSettled` также `qc.invalidateQueries({ queryKey: instagramKeys.graphStatus() })`. Ключ уже экспортируется из `entities/instagram`, FSD разрешает: обе сущности на одном слое. Если кросс-импорт сущностей запрещён, инвалидировать в виджете `monitored-posts.tsx`.
- **M5** `backend/src/instagram-graph/instagram-graph-token.service.ts:155-162` — гонка продления и `save()`. `refreshIfDue` читает старый токен, ждёт Graph и пишет продлённый старый токен поверх только что сохранённого админом нового. Окно — один запрос в 04:00, вероятность мала. Fix: перед записью проверить, что `settings.get(KEYS.token)` всё ещё равен прочитанному шифру, иначе вернуть `'not-due'` или «пропущено».

---

## Blast Radius Analysis

Худший сценарий C1: токен молча доживает до 60 дней. Затем крон и все ручные «Обновить»/«Добавить»/«Синхронизировать» начинают отдавать 503 `INSTAGRAM_GRAPH_TOKEN_INVALID`. Комментарии перестают обновляться, лайки по «Обновить» тоже не проверяются: Graph-шаг идёт первым. Telegram `/comments` и рассылка «не прокомментировали» работают по устаревшему снимку. Восстановление ручное: вставить новый токен. Данные не теряются.
M1 может повредить данные (подписи постов в БД). Остальные пункты локальны.

---

## Verdict Rationale

Blocking-дефектов нет. Основная механика корректна: пагинация, replies, маппинг ошибок без 401, флаг `running` и 409, точечные `repo.update` без перетирания лайков, гонка `insert`, перевод ISO в unix-секунды, фильтр по активным аккаунтам в нижнем регистре, крон не роняет процесс, токен не утекает. Но C1 прямо нарушает критерий приёмки плана и прячет единственный ранний сигнал о скором отказе всей интеграции. По правилу строгости это NEEDS_FIX.

---

## Next Action

- **NEEDS_FIX** → ship-it iteration 2 закрывает C1 (желательно вместе с M2 и M4: правки дешёвые). Затем review-code iteration 2.
