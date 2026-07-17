# Spec: Мониторинг постов

**Дата:** 2026-06-13
**Тип:** vertical slice (БД → backend → frontend), ~одна сессия

## Идея

Персистентная история отслеживаемых постов. Пользователь вставляет ссылку →
пост сохраняется (превью + подпись + снимок лайков) и остаётся карточкой навсегда.
Клик по карточке → детально лайки (не лайкнувшие сверху) + кнопка «Обновить».
Заменяет разовую страницу «Проверка лайков».

## Решения (с пользователем)

- Мониторинг **заменяет** «Проверку лайков» (единый флоу).
- Превью — **картинка + подпись**, превью скачивается и хранится в БД (bytea),
  не протухает; перекачивается при «Обновить».

## Backend

- Сущность `MonitoredPost`: `shortcode` (unique), `mediaId`, `postUrl`, `caption`,
  `thumbnail` (bytea, select:false), `thumbnailMime`, `totalLikes`, `likersFetched`,
  `likers` (jsonb string[]), `lastCheckedAt`, `createdAt`, `updatedAt`. Миграция.
- `InstagramService`: `getMediaMetadata(mediaId)` (caption + thumbnail url через
  `media/{id}/info/`, best-effort с логом) + `downloadImage(url)` → Buffer+mime.
- `MonitoringService`: create/refresh (getPostLikers + metadata + thumbnail),
  findAll (summary), findOne (detail), remove, getThumbnail. Результат считается
  динамически: `likers` (снимок) vs текущие активные аккаунты, не лайкнувшие сверху.
- `MonitoringController` (`/api/monitoring`, JWT): POST /, GET /, GET /:id,
  POST /:id/refresh, DELETE /:id, GET /:id/thumbnail (binary, @Res).
- AddPostDto: postUrl с INSTAGRAM_POST_URL_REGEX.

## Frontend (FSD)

- `entities/monitoring`: types (summary/detail, item структурно совместим с
  LikeCheckResultItem), api, queries, mutations.
- `pages/monitoring` (`/monitoring`): поле «вставь ссылку → Добавить» + сетка карточек
  (превью `<img src=/api/monitoring/:id/thumbnail>` / плейсхолдер, подпись, дата,
  «N не лайкнули из M»). Клик → детально.
- `pages/monitoring-post` (`/monitoring/:id`): крупное превью + подпись + ссылка на IG,
  «Обновить данные», список аккаунтов (не лайкнувшие сверху) через `LikeResultRow`.
- Home: карточка «Проверка лайков» → «Мониторинг».
- Удалить `pages/check`, `features/check-likes`, `widgets/likes-result`, `likesApi`.
  Оставить `entities/like-check` (типы + `LikeResultRow` — переиспользуются).

## Edge cases / NO FALLBACKS

- Нет превью/подписи (приватный/удалён) → плейсхолдер, не падаем (метаданные
  best-effort, логируются). Лайки при протухшей сессии → 401 как и раньше.
