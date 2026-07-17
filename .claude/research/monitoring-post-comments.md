# Research: комментарии отслеживаемых аккаунтов на странице поста

**Дата:** 2026-07-09

## Задача
На детальной странице отслеживаемого поста показывать, кто из наших аккаунтов
оставил комментарий и что именно он написал. Сохранять снимок комментариев
только наших аккаунтов (аналогично снимку `likers`).

## Instagram private API — эндпоинт комментариев (живой probe)

Эндпоинт (web-сессия, cookie-auth):

```
GET https://www.instagram.com/api/v1/media/{mediaId}/comments/?can_support_threading=true&permalink_enabled=false
```

Ключевые находки probe (сессия проекта, посты 8/9):

- **Query-параметры `can_support_threading=true&permalink_enabled=false` ОБЯЗАТЕЛЬНЫ.**
  Без них эндпоинт отдаёт HTML-страницу (навигация), а не JSON.
- **Web-заголовки как у likers + `Accept-Language`** (уже есть в `webHeaders`).
  Mobile API (`i.instagram.com/.../comments/`) этой web-сессии отдаёт
  `{status:"fail"}` — та же стена, что с mobile `current_user` (см. checkConnection).
  Поэтому берём **только web**, без mobile-fallback.
- **Форма ответа:**
  - `comment_count` — общее число (учитывает и ответы в тредах);
  - `comments[]` — top-level комментарии: `.user.username`, `.user.full_name`,
    `.text`, `.created_at` (unix seconds);
  - `next_min_id` — курсор пагинации (может быть строкой ИЛИ объектом);
  - `has_more_comments` — булев флаг остановки.
- **Пагинация:** передавать курсор как `min_id` (объект → `JSON.stringify`).
  **Останавливаться ТОЛЬКО когда `next_min_id` отсутствует.** `has_more_comments`
  НЕ индикатор: ранжированная preview-лента отдаёт `has_more=false`, вернув 1
  комментарий из 42, но `next_min_id` присутствует — по нему добираются
  остальные страницы (эмпирически: 41 из 42 за 4 страницы, все наши аккаунты).
  Cap `MAX_COMMENT_PAGES=20`.
- **Треды:** ответы сворачиваются внутрь top-level комментариев (не тянем их
  отдельно). Поэтому `comment_count` может быть > числа собранных top-level
  комментариев — это ок, наши аккаунты почти всегда пишут top-level.
- **Риск сессии:** частые запросы → временный HTML-ответ (soft rate-limit).
  Ставим page-cap и мягко деградируем (пустой список), не падаем.

## Решение
- `InstagramService.getPostComments(mediaId, shortcode)` — web-only, пагинация до
  cap, best-effort (soft-fail → пусто, лог), но 401/403 → `INSTAGRAM_SESSION_EXPIRED`
  (как likers), чтобы фронт открыл модалку кук.
- Хранение: колонка `monitored_post.comments jsonb` — снимок комментариев,
  оставленных **активными аккаунтами** (username lowercased + text + commentedAt).
  Фильтрация по активным аккаунтам на этапе `runCheck` (как решил пользователь —
  «сохрани только тех, кто оставил комент»).
- На чтении (`toDetail`) снимок сопоставляется с текущими активными аккаунтами
  (username → account) для свежего ФИО; строки без активного аккаунта отбрасываются.
- Фронт: секция «Комментарии» на `monitoring-post-page` — @username + ФИО + текст +
  время (Asia/Bishkek).

## Источники
- Живой probe против сессии проекта (scratchpad/probe*.mjs).
- Существующий паттерн `fetchLikers` / `getMediaMetadata` в `instagram.service.ts`.
