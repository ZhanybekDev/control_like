# Research — instagram-viral-scraper

**Timestamp:** 2026-07-20
**Task classification:** new-module / integration (port a feature from another codebase)
**Research triggered:** yes (codebase analysis of both projects; no external-library research needed)

## Summary

Порт "Instagram viral-video scraper" из `sale_scout/ss-video-analysis` в SSI. **Новых зависимостей не требуется** — вся тяжёлая инфраструктура (cookie-auth, wwwClaim, web/mobile заголовки, обработка протухшей сессии, детект reel) уже есть в `InstagramService` SSI. Источник построен на Mongo+Bull+Redis+WebSocket+AntD+Redux — ничего из этого не переносим; переносим только доменную логику (hashtag-поиск reels, алгоритм виральности, ad/geo-детект) на нативный стек SSI (TypeORM/Postgres, TanStack Query, Tailwind/shadcn, FSD), без Redis/очередей (in-process background + polling).

## Ready-made solutions

Готовые библиотеки не нужны — переиспользуем существующий код SSI. Ключевая находка: `backend/src/instagram/instagram.service.ts` уже содержит `wwwClaim` (кэш), `WEB_API_BASE`/`MOBILE_API_BASE`, cookie-заголовки, 401-обработку («cookies expired»), `product_type === 'clips'` (reel-детект), `resolveUserId`, `getMediaMetadata`. Источник (`scraper.service.ts`) дублирует ровно эту машинерию — в SSI она уже есть.

## Source → SSI mapping

| Источник (ss-video-analysis) | SSI (нативно) |
|---|---|
| MongoDB `Video`/`SearchTask` | TypeORM `ScrapedVideo` + `ScrapeTask` (Postgres) + миграция |
| Bull `video_search_queue` + worker | in-process async `runTask()` c обновлением status/progress в БД (нет Redis) |
| WebSocket push результатов | TanStack Query polling (как monitoring/submission-status) |
| `scraper.service.searchReelsByHashtag` (POST `/api/v1/tags/{tag}/sections/`, `tab=clips`, web+mobile fallback, wwwClaim) | публичный метод в `InstagramService` (переиспользует приватные заголовки/claim/cookies) |
| `viralCalculate.calculateViralScore` (чистая функция) | `viral-score.ts` util + unit-тесты (прямой порт) |
| `detectAd`, `detectKyrgyzstan` (чистые) | `ad-detection.ts`, `geo.ts` utils (KG-фильтр релевантен SSI) |
| AntD + Redux страница | FSD entity/feature/widget/page + Tailwind/shadcn + TanStack Query |
| company/multi-tenant, OTP-auth, AI-анализ | out of scope (у SSI своя auth; один орг) |

## Common pitfalls

- **Одна общая IG-сессия.** У SSI cookies берутся из `SettingsService` (один набор на орг), не per-user. Скрапер должен переиспользовать её; при протухании — та же ветка «нужны свежие cookies» (401), что уже есть.
- **Rate-limit / бан IG.** Пагинация должна быть с задержками и лимитом страниц; без агрессивного параллелизма (у SSI одна сессия — нельзя её сжечь, от неё зависит like-check/monitoring).
- **`viral_score > 1000` порог** — магическое число из источника; вынести в константу.
- **In-process фоновая задача** переживает рестарт? Нет — при падении процесса `running`-таск зависнет. Нужен guard: на старте/по запросу переводить «зависшие» running в failed, и не давать запускать один таск дважды.

## Existing code in project (reuse)

- `backend/src/instagram/instagram.service.ts` — cookies/wwwClaim/headers/401 → расширяем публичным `searchHashtagReels`.
- `backend/src/monitoring/*` — шаблон нового модуля (entity + service + controller + module) и паттерн «POST sync + polling».
- `frontend/src/entities/monitoring/*` — шаблон FSD-сущности с polling-хуком (`refetchInterval`).
- `frontend/src/widgets/app-sidebar/ui/sidebar-content.tsx` — `NAV_ITEMS` для новой вкладки; `app/providers/router-provider.tsx` — маршрут.

## Recommendation

**Подход:** extend existing (`InstagramService`) + write custom domain на нативном стеке SSI. Никаких новых зависимостей, никакого Redis/Mongo/WebSocket/AntD. Два vertical slice: backend (scrape+store+API) и frontend (страница+сайдбар+polling).

**Не делаем:** не тащим Bull/Redis (in-process + polling закрывают потребность для on-demand скрапинга); не тащим AntD/Redux (нарушает правила SSI); не переносим company/AI-analysis/OTP.

## Sources

- Codebase: `/Users/mak/Desktop/sale_scout/ss-video-analysis` (docs/SCRAPER.md, server/src/scraper, search, video)
- Codebase: SSI `backend/src/instagram`, `backend/src/monitoring`, `frontend/src/entities/monitoring`, `widgets/app-sidebar`
