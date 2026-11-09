# Research — instagram-graph-comments

**Timestamp:** 2026-11-08 11:25:00
**Task classification:** integration
**Research triggered:** yes

## Summary

Официальный Instagram API with Instagram Login (`graph.instagram.com`) отдаёт свои посты бизнес-аккаунта
(`/{ig-user-id}/media`) и комментарии к ним с авторами (`/{ig-media-id}/comments`, поле `from{id,username}`).
Списка лайкнувших нет. Вебхук `comments` требует Live-режима приложения, Advanced Access (App Review)
и проверки бизнеса — для внутреннего приложения это тяжело, поэтому механизм обновления — опрос по расписанию.
Готовой поддерживаемой npm-библиотеки под Instagram Login нет смысла тянуть: нужны 4 GET-запроса, пишем тонкий клиент на `fetch`.

## Current best practices (2026)

- Хост `graph.instagram.com`, версия пиналась явно (в доке IG Media показана `v27.0`).
- Токен — долгоживущий Instagram User token, 60 дней. Продление: `GET /refresh_access_token?grant_type=ig_refresh_token&access_token=…`,
  токен должен быть старше 24 часов и ещё не истёкший; ответ — новый `access_token` + `expires_in` (сек).
- Для собственного аккаунта (добавлен в роли приложения) хватает Standard Access, App Review не нужен.
- Права: `instagram_business_basic`, `instagram_business_manage_comments`.
- Meta рекомендует вебхуки вместо опроса из-за лимитов; для одного аккаунта и десятков постов опрос раз в 15 минут далеко в пределах лимитов.

## API facts (проверено по developers.facebook.com)

### IG Media fields (Instagram Login)
- Доступны: `id`, `shortcode`, `permalink`, `media_type` (IMAGE | VIDEO | CAROUSEL_ALBUM), `media_url`, `thumbnail_url` (только VIDEO),
  `timestamp` (ISO 8601 UTC), `like_count` (опускается, если владелец скрыл лайки), `comments_count` (включая ответы), edge `children`, edge `comments`.
- `media_product_type` (REELS/FEED) — **только Facebook Login**. Признак reel берём из `permalink` (`/reel/`).
- `caption` в таблице помечен «Facebook Login only» (по факту касается раскрытия `@`); запрашиваем, отсутствие = `null`.
- `media_url` может отсутствовать у видео с лицензионной музыкой → берём `thumbnail_url`.

### Comments edge
- Только комментарии верхнего уровня; ответы — через field expansion `replies{…}` или `/{ig-comment-id}/replies`.
- Максимум 50 на запрос, обратный хронологический порядок, курсорная пагинация (`paging.cursors.after`, `paging.next`).
- `from` = `{ id (IGSID), username }`; `timestamp` ISO 8601; `parent_id` у ответов.

### Webhooks (comments)
- Требуют: приложение Live, Advanced Access для `comments`, публичный аккаунт, Business verification для продакшна.
- Подпись `X-Hub-Signature-256: sha256=…` (HMAC-SHA256 тела секретом приложения), верификация `hub.mode/hub.challenge/hub.verify_token`.

## Ready-made solutions

### Candidate: instagram-graph-api / fb (npm)
- **Fit for our case:** low — обёртки над устаревшими/Facebook-Login эндпойнтами, нам нужны 4 GET-запроса с типизацией ответа.

## Common pitfalls

- Логирование URL с `access_token` (в т.ч. `paging.next`) — утечка токена в логи.
- Ошибка `code: 190` = токен недействителен; `4/17/32/613` = лимиты. 401 наружу отдавать нельзя: фронтенд трактует 401 без `code` как истёкшую сессию приложения и разлогинивает.
- Graph media id ≠ private pk: сопоставляем по `shortcode`.
- Повторная загрузка превью на каждом опросе — лишний трафик; качаем только если превью ещё нет.

## Existing code in project

- `backend/src/instagram/credential-cipher.ts` — AES-256-GCM (`INSTAGRAM_CRED_KEY`), переиспользуем для токена.
- `backend/src/instagram/instagram-credentials.service.ts` — паттерн хранения секрета в `app_setting`.
- `backend/src/settings/settings.service.ts` — key-value с кешем.
- `backend/src/monitoring/monitoring.service.ts` — sync/refresh/comments snapshot/remind; контракт DTO фронтенда сохраняем.
- `backend/src/mailings/custom-mailing.scheduler.ts` — паттерн крона (try/catch, `APP_TIME_ZONE`).
- `backend/src/instagram/instagram.util.ts` — `shortcodeToMediaId` (private pk из shortcode для лайков).

## Recommendation

**Подход:** тонкий типизированный клиент на `fetch` + хранение токена в `app_setting` (шифрование `CredentialCipher`) +
крон опроса постов/комментариев + крон продления токена. Вебхук — вне рамок.

**Не делаем:** вебхук `comments` (Live + Advanced Access + App Review + Business verification); OAuth-редирект Business Login
(для одного своего аккаунта достаточно токена, сгенерированного в App Dashboard).

## Sources

- https://developers.facebook.com/docs/instagram-platform/reference/instagram-media/
- https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-media/comments/
- https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-comment
- https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media
- https://developers.facebook.com/documentation/instagram-platform/reference/refresh_access_token
- https://developers.facebook.com/documentation/instagram-platform/reference/access_token
- https://developers.facebook.com/documentation/instagram-platform/webhooks/setup
- https://developers.facebook.com/documentation/instagram-platform/webhooks/fields
