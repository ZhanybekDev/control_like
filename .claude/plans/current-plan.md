# Plan: Scraper topic cards

**Goal:** The Scraper page shows compact topic cards (title, tags, description); clicking one opens a modal with that topic's merged viral videos, and admins manage topics and their tags from there.

**Context:** Today each scrape task (one hashtag) renders its full video grid inline, so the page grows without bound and related hashtags can't be grouped. The design spec (`docs/superpowers/specs/2026-07-21-scraper-topic-cards-design.md`) is approved; this plan executes it on `feature/scraper-topic-cards`.

**Research:** skipped — no new dependency and no new pattern; every building block (shadcn `Dialog`, `apiPatch`/`apiDelete`, raw-SQL TypeORM migrations, `RolesGuard`, TanStack Query keys) already exists in the repo and was verified by scan.

**Total estimate:** 3-4 hours / 1 session Claude Code

---

## Phase 1: Topics with browsable videos

**Estimate:** 2 часа

**What changes:**
- `backend/src/scraper/entities/scrape-topic.entity.ts` — new `ScrapeTopic` (`id`, `title`, `description` text default `''`, `createdAt`, `updatedAt`)
- `backend/src/scraper/entities/scrape-task.entity.ts` — add `topicId` (int, NOT NULL, `@Index`), `@Unique(['topicId','hotWord'])`
- `backend/src/migrations/1783400000000-AddScrapeTopics.ts` — create `scrape_topic`; insert `Без темы` if `scrape_task` has rows; delete older duplicate tasks per `hotWord` **and their videos**, logging the removed count; delete orphaned `scraped_video` rows; add `topicId` nullable → backfill → NOT NULL → FK `scrape_task.topicId → scrape_topic(id) ON DELETE CASCADE` → unique index `(topicId, hotWord)`; **add the missing FK `scraped_video.taskId → scrape_task(id) ON DELETE CASCADE`** so deleting a topic or a tag really removes its videos; `down()` reverses every step
- `backend/src/scraper/dto/create-scrape-topic.dto.ts` — `title` (1-120), `description?` (≤1000), `hotWords: string[]` (min 1, each normalized by the existing `normalizeHotWord` transform, deduped)
- `backend/src/scraper/scraper.service.ts` — `createTopic`, `findTopics` (one grouped count query, no N+1), `getTopic`, `findTopicVideos`; `createAndStart` takes a `topicId`; **a topic's tag scrapes run sequentially, one after another, never concurrently** — each new tag stays `pending` until the topic's running scrape finishes, so N tags never open N parallel Instagram fetch loops on the shared session
- `backend/src/scraper/scraper.controller.ts` — `POST /topics` (admin, keep `10/60s` throttle), `GET /topics`, `GET /topics/:id/videos`; remove `POST /tasks`, `GET /tasks`, `GET /tasks/:id`, `GET /videos`
- `backend/src/scraper/scraper.module.ts` — register `ScrapeTopic`
- `frontend/src/entities/scraper/model/types.ts` — `ScrapeTopic`, `TopicTag`, `CreateScrapeTopicPayload`; drop `CreateScrapeTaskPayload`
- `frontend/src/entities/scraper/api/scraper-api.ts` + `model/queries.ts` + `model/mutations.ts` + `index.ts` — topic list (poll 3 s only while a tag is `pending`/`running`), topic videos, `useCreateTopic`; remove task-level hooks. **When polling shows a tag leaving `pending`/`running`, invalidate that topic's videos** so an open modal picks up the new reels
- `frontend/src/entities/scraper/ui/topic-card.tsx` (+ `.test.tsx`) — title, tag badges, 2-line clamped description, `N видео`, aggregate status badge
- `frontend/src/features/create-scrape-topic/` — `Новая тема` button + Dialog form (title, description, hashtag list)
- `frontend/src/widgets/topic-videos-modal/` — Dialog: header, tag filter chips with counts and live status, `ViralVideoCard` grid, loading/error/empty states
- `frontend/src/pages/scraper/ui/scraper-page.tsx` (+ test) — card grid, create button, `selectedTopicId` → modal
- `STRUCTURE.md`, `MEMORY.md` — scraper sections rewritten for the topic model and the removed task endpoints
- **Deleted:** `frontend/src/widgets/viral-videos/`, `frontend/src/features/create-scrape-task/`

**Acceptance criteria:**
- [ ] Migration runs forward and back on the local DB with existing scrape data preserved under `Без темы`; the count of deleted duplicate tasks is logged
- [ ] Deleting a `scrape_task` row removes its `scraped_video` rows (FK verified in psql)
- [ ] Admin creates a topic with ≥1 hashtag; scrapes run **one tag at a time**; card shows `идёт сбор` then `готово`
- [ ] Clicking a card opens the modal with all the topic's videos sorted by `viralScore`; chips filter client-side without a refetch
- [ ] A tag finishing while the modal is open refreshes the grid
- [ ] Read-only user sees cards and modal, no create button; `POST /topics` returns 403 for them
- [ ] Polling stops once no tag is `pending`/`running`
- [ ] Backend Jest + frontend Vitest green; `npm run lint` and `npm run build` green in both apps
- [ ] `STRUCTURE.md` and `MEMORY.md` updated

**Implementation outline:**
1. Entity + migration, then service/controller/DTO with the old task endpoints removed and the sequential per-topic scrape chain.
2. Backend tests: topic creation queues one scrape per tag sequentially, `findTopics` counts, `findTopicVideos` merged and sorted, admin guard.
3. Frontend entity layer (types → api → queries/mutations → barrel), then `topic-card`.
4. `create-scrape-topic` feature and `topic-videos-modal` widget; rewire `scraper-page`; delete the replaced widget/feature.
5. Frontend tests: card states, chip filtering, dialog validation, page loading/empty/error, admin vs read-only.
6. Self-review of the full diff + lint/build/test in both apps + docs update.

**Test strategy:**
- Unit (Jest): service methods against a mocked repository, sequential scrape chaining, controller role metadata.
- Unit (Vitest + RTL): `topic-card`, modal filtering, create dialog validation, page states with `fetch` stubbed as in the current `scraper-page.test.tsx`.
- Manual: create a topic with two hashtags on the running local stack, watch the tags scrape in sequence, open the modal, filter by chip.

---

## Phase 2: In-modal topic and tag management

**Estimate:** 1.5 часа

**What changes:**
- `backend/src/scraper/dto/update-scrape-topic.dto.ts`, `add-topic-tag.dto.ts` — partial title/description; single normalized `hotWord`
- `backend/src/scraper/scraper.service.ts` — `updateTopic`, `deleteTopic`, `addTag` (409 on duplicate within the topic; queues behind the topic's running scrape), `removeTag`, `rescrapeTag` (409 while that tag is `pending`/`running`). Deletes rely on the FKs added in Phase 1; videos are never left orphaned
- `backend/src/scraper/scraper.controller.ts` — `PATCH /topics/:id`, `DELETE /topics/:id`, `POST /topics/:id/tags`, `DELETE /topics/:id/tags/:taskId`, `POST /topics/:id/tags/:taskId/rescrape`; `10/60s` throttle on the two scrape-starting routes
- `frontend/src/entities/scraper/` — `useUpdateTopic`, `useDeleteTopic`, `useAddTopicTag`, `useRemoveTopicTag`, `useRescrapeTag` (invalidate topics + that topic's videos)
- `frontend/src/features/manage-topic-tags/` — add-tag input, remove via `window.confirm` (matching `delete-account-button.tsx`), re-scrape; admin-only
- `frontend/src/features/edit-scrape-topic/` — inline title/description editing plus topic delete via `window.confirm`
- `frontend/src/widgets/topic-videos-modal/ui/topic-videos-modal.tsx` — mount both features for admins; failed chip destructive-styled with its error in a `Tooltip`; empty state with the add-tag input when the topic has no tags
- `STRUCTURE.md`, `MEMORY.md` — management routes and the two new features

**Acceptance criteria:**
- [ ] Admin adds a tag from the modal; it scrapes after any running tag of that topic finishes, and its chip shows live status
- [ ] Adding a hashtag the topic already has shows a clear duplicate error (409), no second task
- [ ] Removing a tag (after confirmation) drops it and its videos; deleting a topic cascades and closes the modal
- [ ] Re-scrape refreshes one tag's videos (`upsert` updates existing rows in place); re-scraping a tag that is already `pending`/`running` returns 409
- [ ] Title/description edits persist and are reflected on the card
- [ ] Read-only user sees none of these controls; every route returns 403 for them
- [ ] Both test suites, lint and build green; `STRUCTURE.md` and `MEMORY.md` updated

**Implementation outline:**
1. DTOs + service methods with explicit `NotFoundException`/`ConflictException`, then the controller routes.
2. Backend tests: duplicate tag 409, cascade delete removes videos, rescrape guard, admin-only routes.
3. Frontend mutations, then the two features, then mount them in the modal.
4. Frontend tests: add/remove/rescrape flows with stubbed fetch, confirmation dialogs, admin vs read-only rendering.
5. Self-review of the full diff + lint/build/test in both apps; update `STRUCTURE.md` and `MEMORY.md`.

**Test strategy:**
- Unit (Jest): each service method incl. error paths; controller guard metadata.
- Unit (Vitest + RTL): mutation-driven UI flows and permission gating.
- Manual: on the local stack add a tag to an existing topic, remove another, rescrape, rename the topic.

---

## Assumptions (проверено)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | No `dev` branch exists; work continues on `feature/scraper-topic-cards` | `git branch -a` | ✅ only `main` |
| 2 | Migrations are hand-written raw SQL, `synchronize` off, glob picks up `src/migrations/*` | `Read 1783300000000-CreateScraperTables.ts`, `Read config/typeorm.config.ts` | ✅ |
| 3 | `Dialog`, `Badge`, `Tooltip`, `Card` exported from `shared/ui` | `cat frontend/src/shared/ui/index.ts` | ✅ |
| 4 | `apiPatch` / `apiDelete` already exported | `cat shared/api/index.ts` | ✅ |
| 5 | `ScrapedVideo` carries `taskId`, so client-side chip filtering needs no new field | `Read scraped-video.entity.ts` | ✅ |
| 6 | Hashtag normalization already exists as a reusable transform | `Read create-scrape-task.dto.ts` | ✅ |
| 7 | `createAndStart` persists the task before detaching the scrape | `Read scraper.service.ts:66-82` | ✅ |
| 8 | Only `scraper-page`, `viral-videos`, `create-scrape-task` consume the removed hooks | `grep useScrapeTask\|useViralVideos\|useCreateScrapeTask frontend/src` | ✅ |
| 9 | Highest existing migration timestamp is `1783300000000` | `ls backend/src/migrations` | ✅ |
| 10 | `scraped_video` has **no** FK to `scrape_task` — cascade would orphan videos | `grep "FOREIGN KEY" 1783300000000-CreateScraperTables.ts` | ❌ failed → FK added in Phase 1 migration |
| 11 | Re-scraping a tag is safe: `persistReels` upserts on `(taskId, videoId)` | `Read scraper.service.ts:300-321` | ✅ |
| 12 | Confirmations in this codebase are `window.confirm`, not a dialog component | `Read features/delete-account/ui/delete-account-button.tsx` | ✅ |
| 13 | Nothing outside `scraper.module` references the scraper (no Telegram-bot consumer) | `grep Scraper backend/src` | ✅ only `app.module.ts` |

---

## Out of scope (явно не делаем)

- Scheduled/automatic re-scraping of topics — every scrape stays admin-triggered
- Moving a tag between topics, or merging topics
- Pagination or virtualization of the video grid inside the modal
- Pruning videos that fall out of a tag's results on re-scrape (upsert keeps old rows)
- Any change to the viral-score algorithm, ad detection, or the Instagram fetch layer
- Exposing topics through the Telegram bot

---

## Risks / Unknowns

- **Legacy duplicate hashtags block the unique index.** The migration deletes the older duplicates per `hotWord` and their videos before creating it, logging how many rows went; videos are re-derivable by re-running the tag. This step is not reversible by `down()`.
- **Deleting the task-level endpoints breaks any unknown consumer.** Assumptions 8 and 13 verified only the three frontend files, all rewritten in Phase 1.
- **Shared Instagram session contention.** Mitigated by sequential per-topic scraping plus the existing `MAX_PAGES`, `PAGE_DELAY_MS` and `10/60s` throttle. Two admins working on different topics can still overlap — accepted, same as today.
- **Modal payload size.** `MAX_REELS = 100` per tag bounds it; a 10-tag topic returns ~1000 rows in one response. Acceptable now; pagination is explicitly out of scope.
- **A restart mid-scrape leaves tags `failed`.** Existing `reconcileStuckTasks` handles it; the chip surfaces the error and re-scrape (Phase 2) is the recovery.

---

## Golden Rule compliance

- ✅ Каждая фаза production-ready: Phase 1 ships a fully usable page; Phase 2 adds management on top
- ✅ Нет stub/MVP/placeholder паттернов
- ✅ Vertical slices (browse path, then management path), не горизонтальные слои
- ✅ Тесты и обновление документации внутри каждой фазы
- ✅ Claude-scale эстимация (часы, одна сессия)
