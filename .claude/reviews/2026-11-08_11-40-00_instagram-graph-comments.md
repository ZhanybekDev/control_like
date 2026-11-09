# Plan Review — instagram-graph-comments

**Timestamp:** 2026-11-08 11:40:00
**Iteration:** 1
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** MEDIUM
**Plan source:** .claude/plans/instagram-graph-comments.md
**Files touched (по плану):** ~30
**Probed assumptions:** 14
**Failed assumptions:** 1 (CredentialCipher не экспортируется из InstagramModule)
**Applied fixes:** 9

Snapshot исходного плана: `.claude/reviews/.snapshot-instagram-graph-comments-iter1.md`.

## Assumption Register

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | listRecentMedia/getMediaMetadata/getPostComments используются только monitoring | grep backend/src | ✅ |
| 2 | shortcodeToMediaId есть | instagram.util.ts | ✅ |
| 3 | ScheduleModule.forRoot подключён | app.module.ts:52 | ✅ |
| 4 | CredentialCipher доступен другим модулям | instagram.module.ts exports | ❌ только providers → fix C6 |
| 5 | Фронт разлогинивает на 401 без code | client.ts:71-73 | ✅ |
| 6 | Право monitoring.manage существует | auth/permissions.ts:47 | ✅ |
| 7 | subscription.target_username хранится без @ | миграция 1782000000000 ('ssi.gp.kg') | ✅ |
| 8 | Нет конфликтующих маршрутов под /instagram | instagram.controller.ts — только статические | ✅ |
| 9 | Telegram /comments опирается на snapshotEmpty | telegram.formatter.ts:21 | ✅ → затронут, fix C5 |
| 10 | InstagramConnectionBody видят не-админы | instagram-connection-body.tsx (isAdmin только для кнопки) | ✅ → fix C4 |
| 11 | runCheck пишет через repo.save целиком | monitoring.service.ts:542 | ✅ → fix C1 |
| 12 | i18n ru/ky существует (STRUCTURE.md говорит «убран» — устарело) | locales/*.json, t() в monitored-posts | ✅ |
| 13 | Один инстанс backend | docker-compose.yml | ✅ |
| 14 | CLAUDE.md требует обновлять STRUCTURE/MEMORY | CLAUDE.md:77,197 | ✅ → M1 |

## Critical Findings

### C1. Lost update при одновременных крон/ручном обновлении (D2, D6)
- **Where:** Phase 2, MonitoringGraphService / MonitoringService.refresh
- **Problem:** TypeORM `save` устаревшей копии перезапишет изменённые другим путём колонки (likers ↔ comments).
- **Applied:** Yes — запись только `repo.update(id, {явные колонки})`, разделение наборов колонок, тест в acceptance.

### C2. История лайков не пишется кроном (D11)
- **Applied:** Yes — recordSnapshot вызывается и из Graph-пути.

### C3. Fallback срока токена «now + 60 дней» при неудачном refresh (Hard rule NO FALLBACKS, D6)
- **Applied:** Yes — срок неизвестен до первого продления, refresh при сохранении не вызывается.

### C4. Статус Graph в теле, видимом не-админам, при admin-only эндпойнте (D2)
- **Applied:** Yes — гейт isAdmin.

### C5. Семантика snapshotEmpty в /comments ломается (D2)
- **Applied:** Yes — `neverChecked` по commentsCheckedAt + правка формаатера и спека.

### C6. CredentialCipher не экспортирован (D1)
- **Applied:** Yes — добавить в exports InstagramModule.

### C7. Место флага защиты от наложения не определено (D8)
- **Applied:** Yes — флаг в MonitoringGraphService.

## Missing Steps (applied)

- M1. Обновление STRUCTURE.md, MEMORY.md, docs/ARCHITECTURE.md, CLAUDE.md «Внешние API».
- M2. docs/INSTAGRAM_GRAPH.md — инструкция администратору по получению токена (без неё фичу нельзя включить).

## Unresolved

Нет.

## Verdict Rationale

Фундамент верный (официальные эндпойнты, опрос вместо вебхука, лайки не тронуты), но были гонка записи, нарушение NO FALLBACKS, сломанная семантика Telegram-команды и пропущенная документация — всё исправлено патчем.

## Next Action

Итерация 2 review-plan по обновлённому плану.
