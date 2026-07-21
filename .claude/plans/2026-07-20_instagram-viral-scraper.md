# Plan: Instagram viral-Reels scraper — new sidebar page in SSI

**Goal:** A new "Виральные видео" sidebar page where an admin creates a hashtag scrape task, SSI scrapes trending Instagram Reels for that hashtag (reusing the existing Instagram session), scores them for virality, and everyone sees the reels listed and sorted by viral score.

**Context:** Ports the *Instagram viral-video scraper* from `ss-video-analysis` onto SSI's native stack. The hard part (cookie-auth, wwwClaim, web/mobile headers, expired-session handling, reel detection) already lives in SSI's `InstagramService`; only the hashtag-Reels search, virality algorithm, and ad/geo filters are new. No Redis/Bull/WebSockets/Mongo/AntD — in-process background scrape + TanStack Query polling, matching SSI's existing monitoring/submission-status patterns. Research: `.claude/research/instagram-viral-scraper.md`.

**Total estimate:** 4-6 hours / 2 sessions Claude Code (Phase 1 ~2.5-3h, Phase 2 ~2h).

---

## Phase 1: Backend scrape engine + task lifecycle + API

**Estimate:** 2.5-3 hours

**What changes:**
- `backend/src/instagram/instagram.service.ts` — new public `searchHashtagReels(hashtag, maxId?)`: `POST /api/v1/tags/{tag}/sections/` body `tab=clips&surface=grid[&max_id]` (form-urlencoded). **Use SSI's actual helpers (not the source project's names): call `await this.ensureWwwClaim()` first, then `fetch` (SSI uses native `fetch`, NOT axios) with `this.webXhrHeaders('/explore/tags/{tag}/')`** — the `sections/` endpoint is a first-party XHR route, so it needs the Sec-Fetch trio from `webXhrHeaders` (plain `webHeaders` is likely rejected); `X-IG-WWW-Claim` is already injected by these helpers. Mobile fallback via `this.mobileHeaders()`. On 401/403 throw the existing `ServiceUnavailableException({ code: INSTAGRAM_SESSION_EXPIRED })` (same path the other methods use), so the frontend's cookie-refresh signal still fires. Returns the parsed sections JSON.
- `backend/src/scraper/entities/scrape-task.entity.ts` — `id, hotWord (hashtag, normalized), status ('pending'|'running'|'completed'|'failed'), totalVideos, processedVideos, progress (0-100), platform ('instagram'), error (varchar null), lastRunAt, createdAt, updatedAt`.
- `backend/src/scraper/entities/scraped-video.entity.ts` — `id, taskId (FK), videoId, shortcode, previewUrl, author, description, url, publishedAt, views, likes, comments, viralScore, isViral, isAd, createdAt`. **Composite unique index on `(taskId, videoId)`, NOT global-unique `videoId`** — a viral reel can surface in several hashtag searches; a global-unique `videoId` would bind it to whichever task found it first and hide it from every other task's results. Per-task uniqueness gives each task a complete result set; upsert on `(taskId, videoId)`.
- `backend/src/migrations/1783300000000-CreateScraperTables.ts` — creates both tables (raw-SQL `queryRunner`, style of existing migrations; `1783300000000` is > current latest `1783200000000`). Composite unique index on `scraped_video(taskId, videoId)`.
- `backend/src/scraper/utils/viral-score.ts` — pure `calculateViralScore(views, likes, comments, publishedAtIso)` (direct port; `VIRAL_THRESHOLD = 1000` constant, `isViral = score > VIRAL_THRESHOLD`).
- `backend/src/scraper/utils/ad-detection.ts` — pure `detectAd(caption, hashtagCount)` → `{ isAd, adScore }` (ported).
- `backend/src/scraper/utils/geo.ts` — pure `isKyrgyzstanRelated(text)` (ported `detectKyrgyzstan`; relevant to SSI).
- `backend/src/scraper/scraper.service.ts` — domain logic: `createTask(dto)`, `runTask(id)` (in-process background: paginate `searchHashtagReels` up to `MAX_PAGES`, parse each reel, compute virality/ad/geo, upsert `ScrapedVideo`, update task `status/progress/counts`; guarded so a task can't run twice), `listTasks()`, `getTask(id)`, `listVideos(taskId?, { sort: 'viralScore' })`, and a startup/on-demand `reconcileStuckTasks()` that flips orphaned `running` tasks (from a process crash) to `failed`.
- `backend/src/scraper/dto/create-scrape-task.dto.ts` — `hotWord: string` (validated/normalized: strip leading `#`, trim, lowercase, non-empty, max length).
- `backend/src/scraper/scraper.controller.ts` — `@Public()`-free, behind global JWT: `POST /scraper/tasks` (@Roles('admin'), @Throttle) → create + kick off `runTask` fire-and-forget (the detached call ends in `.catch()` — see crash-safety in outline step 4); `GET /scraper/tasks` (any authed) → tasks with status/progress; `GET /scraper/tasks/:id` (any authed) → one task (polled); `GET /scraper/videos?taskId=&sort=viralScore` (any authed) → viral reels sorted desc.
- `backend/src/scraper/scraper.module.ts` — `TypeOrmModule.forFeature([ScrapeTask, ScrapedVideo])` + `InstagramModule` (import; `InstagramService` must be exported from `InstagramModule` — add `exports` if missing); registered in `app.module.ts`.
- Specs: `scraper.service.spec.ts` (createTask normalize/dedupe; runTask happy path with a mocked `searchHashtagReels` → parses/scores/saves + progress; empty/failed page → task `failed`; reconcileStuckTasks), `viral-score.spec.ts` + `ad-detection.spec.ts` + `geo.spec.ts` (pure-fn tables).

**Acceptance criteria:**
- [ ] `POST /scraper/tasks {hotWord}` (admin) creates a task, returns it `pending`/`running`, and background scrape populates `scraped_video` rows for real hashtags (verified live with the real IG session).
- [ ] `GET /scraper/tasks/:id` reflects `status`/`progress` advancing then `completed`; `GET /scraper/videos?taskId=&sort=viralScore` returns reels sorted by `viralScore` desc with correct metrics + `isViral`.
- [ ] Non-admin `POST /scraper/tasks` → 403; unauth any → 401.
- [ ] Expired IG cookies during scrape → task ends `failed` with a clear `error`, and the existing Instagram-connection 401 signal still fires (no crash, session untouched for like-check/monitoring).
- [ ] A task cannot be double-run; a crash-orphaned `running` task is reconciled to `failed`.
- [ ] Unit tests (service + 3 pure utils) written and green; backend lint/build green; migration created and applied locally.

**Implementation outline:**
1. Migration + entities + module wiring. `InstagramModule` **already exports `InstagramService`** (verified) — just import `InstagramModule` in `ScraperModule`.
2. Pure utils (viral-score, ad-detection, geo) + their spec tables.
3. `InstagramService.searchHashtagReels` via `ensureWwwClaim()` + `fetch` + `webXhrHeaders` (+ `mobileHeaders` fallback), reusing the existing cookie/claim machinery and the `INSTAGRAM_SESSION_EXPIRED` error path.
4. `ScraperService` (createTask/runTask/list/get/reconcile) with in-process background + progress + double-run guard. **`runTask` must set `status='running'` and `save()` synchronously before the controller returns** (kick off the rest fire-and-forget), so a concurrent second request sees `running` and the double-run guard holds. **Crash-safety (critical): `runTask`'s body must be fully wrapped so it NEVER rejects — any error (IG 401/parse/DB) is caught and persisted as `status='failed'` + `error`. The detached invocation additionally ends in `.catch()` (belt-and-suspenders). A rejected fire-and-forget promise is an `unhandledRejection` → Node ≥15 crashes the whole process (killing like-check/monitoring too).**
5. Controller + DTO + throttle + role guards; register module in `app.module.ts`.
6. Self-review → unit tests → `npm run lint/build/test` → apply migration → live smoke curl (create task on a real hashtag, poll status, read sorted videos).

**Test strategy:**
- Unit (Jest): 3 pure utils (deterministic tables incl. edge cases: 0 views, old vs fresh, ad-heavy caption, KG text); `ScraperService` with mocked `InstagramService.searchHashtagReels` (parse/score/persist/progress, empty→failed, double-run guard, reconcile).
- Manual: live curl through the Vite proxy — admin login → create task on a real hashtag → poll `/scraper/tasks/:id` to `completed` → `/scraper/videos?sort=viralScore` shows scored reels; delete the test task/rows after.

---

## Phase 2: "Виральные видео" sidebar page + create/list UI (polling)

**Estimate:** 2 hours

**What changes:**
- `frontend/src/entities/scraper/model/types.ts` — `ScrapeTask`, `ScrapeTaskStatus`, `ScrapedVideo`, `CreateScrapeTaskPayload`.
- `frontend/src/entities/scraper/api/scraper-api.ts` — `createTask`, `listTasks`, `getTask`, `listVideos`.
- `frontend/src/entities/scraper/model/queries.ts` — `useScrapeTasks`, `useScrapeTask(id)` (polling: `refetchInterval` while `status==='running'|'pending'`, stops on terminal — same terminal-condition pattern as the submission-status hook), `useViralVideos({ taskId, sort })`.
- `frontend/src/entities/scraper/model/mutations.ts` — `useCreateScrapeTask` (invalidate tasks).
- `frontend/src/entities/scraper/ui/viral-video-card.tsx` — reel card: preview thumbnail as a **plain `<img src={previewUrl}>`** — `previewUrl` is a raw Instagram CDN URL (`image_versions2.candidates[0].url`), NOT an SSI-served blob, so there is no authed fetch here (unlike `AccountAvatar`); on `onError` swap to a placeholder. Author, views/likes/comments, viral-score badge, "Открыть в Instagram" link; Lucide icons only, Tailwind/shadcn.
- `frontend/src/features/create-scrape-task/ui/create-scrape-task-form.tsx` — hashtag input (`@/prefix`-free, `#` handled), submit → `useCreateScrapeTask`; loading/error; admin-only (hidden/disabled for non-admins via `useCurrentUser().role`).
- `frontend/src/widgets/viral-videos/ui/viral-videos.tsx` — task selector/most-recent task + progress bar while running (from polling) + grid/list of `viral-video-card` sorted by score; loading/error/empty states.
- `frontend/src/pages/scraper/ui/scraper-page.tsx` + `index.ts` — compose the create form + widget in a `PageContainer`.
- `frontend/src/widgets/app-sidebar/ui/sidebar-content.tsx` — add `NAV_ITEMS` entry `{ to: '/scraper', label: 'Виральные видео', icon: <Lucide, e.g. Flame>, end: false }`.
- `frontend/src/app/providers/router-provider.tsx` — add `<Route path="/scraper" element={<ScraperPage />} />` inside the authed layout; import `ScraperPage`.
- `frontend/src/widgets/app-sidebar/ui/sidebar-content.test.tsx` — add the new label to the expected nav list.
- Specs: `scraper-page.test.tsx` (renders; creating a task calls POST then the page polls and renders videos sorted by score; non-admin sees no create form), plus updating the sidebar test.

**Acceptance criteria:**
- [ ] New "Виральные видео" item appears in the sidebar and routes to `/scraper`.
- [ ] Admin submits a hashtag → task appears, a progress indicator advances via polling, then the viral reels render sorted by score (thumbnail, metrics, IG link).
- [ ] Polling stops once the task leaves `running` (no infinite poll); non-admin sees the list but no create form.
- [ ] Loading/error/empty states handled; frontend lint/build/tests green.

**Implementation outline:**
1. `entities/scraper` (types, api, queries incl. polling hook, mutations) mirroring `entities/monitoring`.
2. `viral-video-card` + `create-scrape-task` feature.
3. `viral-videos` widget (task + progress + sorted grid) → `pages/scraper`.
4. Sidebar `NAV_ITEMS` + route + imports; update sidebar test.
5. Self-review → tests (page + sidebar) → `npm run lint/build/test` → visual check in browser (create a task, watch progress, see sorted reels).

**Test strategy:**
- Unit (Vitest + RTL): `scraper-page.test.tsx` (mock fetch: POST create → task running → poll to completed → videos sorted; assert sorted order + admin gating); sidebar test updated for the new entry.
- Manual: browser at `/scraper` — submit a real hashtag, watch the progress via polling, confirm reels render sorted with working IG links.

---

## Assumptions (проверено)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | SSI `InstagramService` already has cookies/wwwClaim/web+mobile headers/401 handling/reel-detect | `instagram.service.ts:16,143,165,236,348` | ✅ reuse |
| 2 | SSI has no Redis/Bull/WebSocket/Mongo/schedule deps | `grep backend/package.json` | ✅ (none) → in-process + polling |
| 3 | Sidebar nav = `NAV_ITEMS` array; routes in `router-provider` | `sidebar-content.tsx:11-14`, `router-provider.tsx:85-90` | ✅ |
| 4 | IG cookies are one shared org session (SettingsService), not per-user | `instagram.service.ts:152,188` | ✅ (reuse single session; don't burn it) |
| 5 | Monitoring module + entities/monitoring are usable templates (module + polling) | `backend/src/monitoring`, `frontend/src/entities/monitoring` | ✅ |
| 6 | `RolesGuard` allows no-`@Roles` routes for any authed user | `auth/guards/roles.guard.ts` | ✅ (reads any-authed; create=admin) |
| 7 | `InstagramModule` exports `InstagramService` | `instagram.module.ts` `exports: [InstagramService]` | ✅ already exported |
| 8 | SSI IG helper API (names/impl) | `instagram.service.ts:657/677/686/707` — `webHeaders`/`webXhrHeaders`/`mobileHeaders`/`ensureWwwClaim`, native `fetch` | ✅ (plan corrected to these) |

## Out of scope (явно не делаем)

- Redis/Bull queues, WebSockets, MongoDB, Ant Design, Redux — none ported.
- Periodic metric refresh / growth tracking (`metrics_update_queue`, schedulers) — would need `@nestjs/schedule`; separate future slice.
- Keyword `fbsearch` search, TikTok, company/multi-tenant, OTP-over-WhatsApp auth, and the AI video-analysis parser — not this scope.
- Video download/transcoding — we store metadata + `previewUrl`/IG link only.

## Risks / Unknowns

- **Instagram rate-limit / session burn** — the org's single IG session also powers like-check/monitoring. Mitigation: cap `MAX_PAGES`, add inter-request delay, no parallel session use, fail the task (not the session) on 401 and surface the existing "refresh cookies" signal.
- **IG hashtag response shape drift** — `sections/` payload parsing is fragile. Mitigation: defensive `processReel` (skip malformed items, don't crash the whole task), unit-test the parser against a captured sample.
- **In-process background survives restart?** No — mitigated by `reconcileStuckTasks()` (orphaned `running` → `failed`) + double-run guard.
- **Thumbnails** — IG preview URLs may be hotlink-protected/expire. Mitigation: try direct `previewUrl`; if it fails, fall back to initials/placeholder card (no blocking).
- **Live verification needs valid IG cookies locally.** The scrape uses the org's single IG session (from settings). If local cookies are unset/expired, the smoke test fails with `INSTAGRAM_SESSION_EXPIRED` — like-check/monitoring working locally implies they're set, but if stale, verify the scrape on staging/prod (unit tests with a mocked `searchHashtagReels` still fully cover the logic).

## Golden Rule compliance

- ✅ Каждая фаза production-ready и deployable отдельно (Phase 1 = рабочий API; Phase 2 = страница поверх него)
- ✅ Нет stub/MVP/placeholder — обе фазы полные вертикальные срезы
- ✅ Vertical slices (backend feature; frontend page), не горизонтальные слои
- ✅ Тесты внутри каждой фазы, не отдельной фазой
- ✅ Claude-scale эстимация (часы/сессии)
