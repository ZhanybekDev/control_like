# Plan Review — instagram-graph-comments

**Timestamp:** 2026-11-08 11:50:00
**Iteration:** 2
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** MEDIUM
**Plan source:** .claude/plans/instagram-graph-comments.md
**Probed assumptions:** 3 (новые)
**Failed assumptions:** 0
**Applied fixes:** 5

Snapshot: `.claude/reviews/.snapshot-instagram-graph-comments-iter2.md`.

## Assumption Register

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | В проекте нет exception filters — сервисы бросают HttpException напрямую | grep UseFilters/APP_FILTER/useGlobalFilters | ✅ нет фильтров |
| 2 | InstagramService бросает Nest-исключения (BadGateway/ServiceUnavailable/Unauthorized) | instagram.service.ts:1-8,893-907 | ✅ |
| 3 | buildPostUrl — канон URL поста | monitoring.service.ts:47 | ✅ |

## Critical Findings

### C1. Не определено, как доменные ошибки Graph становятся HTTP-ответами (D2)
- Без фильтра исключений «InstagramGraph…Error» дал бы 500. **Applied:** классы наследуют Nest-исключения (паттерн проекта); `save()` переводит invalid-token в 400.

### C2. Ошибка одного поста в кроне роняет весь прогон (D6)
- Удалённый в Instagram пост давал бы `code 100` каждые 15 минут и блокировал остальные. **Applied:** изоляция по посту, лимит/токен — прерывание прогона, итог в recordSync.

### C3. Неограниченная пагинация комментариев (D3, D6)
- **Applied:** предохранитель 200 страниц с явной ошибкой (не тихое обрезание).

### C4. Вложенные ответы >1 страницы теряются (D2)
- **Applied:** догрузка `/{comment-id}/replies` при `paging.next`.

### C5. postUrl для созданных кроном постов не определён (D1)
- **Applied:** `buildPostUrl(shortcode, mediaType)`.

## Unresolved

Нет.

## Next Action

Итерация 3 review-plan.
