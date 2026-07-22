# Plan: Scraper topic cards

**Goal:** The Scraper page shows compact topic cards (title, tags, description); clicking one opens a modal with that topic's merged viral videos, and admins manage topics and their tags from there.

**Context:** Today each scrape task (one hashtag) renders its full video grid inline, so the page grows without bound and related hashtags can't be grouped. The design spec (`docs/superpowers/specs/2026-07-21-scraper-topic-cards-design.md`) is approved; this plan executes it on `feature/scraper-topic-cards`.

**Research:** skipped — no new dependency and no new pattern; every building block (shadcn `Dialog`, `apiPatch`/`apiDelete`, raw-SQL TypeORM migrations, `RolesGuard`, TanStack Query keys) already exists in the repo and was verified by scan.

**Total estimate:** 4-5 hours / 1 session Claude Code (raised from 3-4 after three review passes added the sequential scrape queue, `pending` reconciliation, the shared hashtag-normalizer refactor, the existing-spec rework and the extra guards)

---

## Phase 1: Topics with browsable videos

**Estimate:** 2.5-3 часа

**What changes:**
- `backend/src/scraper/entities/scrape-topic.entity.ts` — new `ScrapeTopic` (`id`, `title`, `description` text default `''`, `createdAt`, `updatedAt`)
- `backend/src/scraper/entities/scrape-task.entity.ts` — add `topicId` (int, NOT NULL, `@Index`), `@Unique(['topicId','hotWord'])`
- `backend/src/migrations/1783400000000-AddScrapeTopics.ts` — create `scrape_topic`; insert `Без темы` if `scrape_task` has rows; delete older duplicate tasks per `hotWord` **and their videos**, logging the removed count; delete orphaned `scraped_video` rows; add `topicId` nullable → backfill → NOT NULL → FK `scrape_task.topicId → scrape_topic(id) ON DELETE CASCADE` → unique index `(topicId, hotWord)`; **add the missing FK `scraped_video.taskId → scrape_task(id) ON DELETE CASCADE`** so deleting a topic or a tag really removes its videos; `down()` reverses every step
- `backend/src/scraper/dto/create-scrape-topic.dto.ts` — `title` (1-120), `description?` (≤1000), `hotWords: string[]` (`@IsString({each:true})`, `@ArrayMinSize(1)`, `@ArrayMaxSize(20)`, deduped). **The existing `normalizeHotWord` transform cannot be reused as-is on an array** — it is written for a scalar (`typeof value === 'string' ? … : value`, `create-scrape-task.dto.ts:5-9`), so on `string[]` it hits the `else` branch and returns the array untouched, storing `#Bishkek ` raw and defeating both the `(topicId, hotWord)` unique index and the Instagram tag query. Extract the scalar normalizer into a shared helper and add an array transform that maps every item through it, then dedupes
- `backend/src/scraper/scraper.service.ts` — `createTopic`, `findTopics` (one grouped count query, no N+1, **`ORDER BY createdAt DESC`** — matching the `findTasks` convention it replaces (`scraper.service.ts:113`); unordered, Postgres returns rows in physical order, so cards would shuffle after any update and list-order assertions would be flaky), `getTopic`, `findTopicVideos` (`viralScore DESC`, as `findVideos` does at `scraper.service.ts:126`); `createAndStart` takes a `topicId`; **a topic's tag scrapes run sequentially, one after another, never concurrently** — each new tag stays `pending` until the topic's running scrape finishes, so N tags never open N parallel Instagram fetch loops on the shared session. **`reconcileStuckTasks` must also reconcile `pending`** — queueing makes `pending` a state with an in-process owner, so after a restart a queued tag has no runner and would sit `pending` forever (and the frontend would poll forever); on boot, orphaned `pending` tags are failed with `Interrupted by a server restart` exactly like orphaned `running` ones
- `backend/src/scraper/scraper.controller.ts` — `POST /topics` (admin, keep `10/60s` throttle), `GET /topics`, `GET /topics/:id/videos`; remove `POST /tasks`, `GET /tasks`, `GET /tasks/:id`, `GET /videos`
- `backend/src/scraper/scraper.module.ts` — register `ScrapeTopic`
- `frontend/src/entities/scraper/model/types.ts` — `ScrapeTopic`, `TopicTag`, `CreateScrapeTopicPayload`; drop `CreateScrapeTaskPayload`
- `frontend/src/entities/scraper/api/scraper-api.ts` + `model/queries.ts` + `model/mutations.ts` + `index.ts` — topic list (poll 3 s only while a tag is `pending`/`running`), topic videos, `useCreateTopic`; remove task-level hooks. **When polling shows a tag leaving `pending`/`running`, invalidate that topic's videos** so an open modal picks up the new reels
- `frontend/src/entities/scraper/ui/topic-card.tsx` (+ `.test.tsx`) — title, tag badges, 2-line clamped description, `N видео`, aggregate status badge
- `frontend/src/features/create-scrape-topic/` — `Новая тема` button + Dialog form (title, description, hashtag list)
- `frontend/src/widgets/topic-videos-modal/` — Dialog: header, tag filter chips with counts and live status, `ViralVideoCard` grid, loading/error/empty states. `DialogContent` is `max-w-md` with no height cap (`shared/ui/dialog.tsx:56`), so the widget passes `className="sm:max-w-5xl max-h-[85vh]"` and scrolls the grid in its own `overflow-y-auto` region — the header and chips stay fixed
- `frontend/src/pages/scraper/ui/scraper-page.tsx` (+ test) — card grid, create button, `selectedTopicId` → modal. Its `PageContainer` description still reads «Поиск виральных Reels в Instagram по хештегу» — now inaccurate, since a card is a theme with several hashtags; the copy is updated with the page (the sidebar label «Виральные видео» stays)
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
- [ ] Restarting the backend mid-scrape leaves no tag stuck: both the `running` tag and any `pending` tags behind it end as `failed`, and the card stops polling
- [ ] Backend Jest + frontend Vitest green; `npm run lint` and `npm run build` green in both apps
- [ ] `STRUCTURE.md` and `MEMORY.md` updated

**Implementation outline:**
1. Entity + migration, then service/controller/DTO with the old task endpoints removed and the sequential per-topic scrape chain.
2. Rework the existing `scraper.service.spec.ts` — it calls `createAndStart({ hotWord: 'cats' })` (line 73) and covers `findTasks`/`findVideos`/`reconcileStuckTasks`, all of which change signature or disappear; it must be updated in the same phase, not left broken.
3. Backend tests: topic creation queues one scrape per tag sequentially, `findTopics` counts, `findTopicVideos` merged and sorted, `pending` reconciled on boot, admin guard.
4. Frontend entity layer (types → api → queries/mutations → barrel), then `topic-card`.
5. `create-scrape-topic` feature and `topic-videos-modal` widget; rewire `scraper-page`; delete the replaced widget/feature.
6. Frontend tests: card states, chip filtering, dialog validation, page loading/empty/error, admin vs read-only.
7. Self-review of the full diff + lint/build/test in both apps + docs update.

**Test strategy:**
- Unit (Jest): service methods against a mocked repository, sequential scrape chaining, controller role metadata.
- Unit (Vitest + RTL): `topic-card`, modal filtering, create dialog validation, page states with `fetch` stubbed as in the current `scraper-page.test.tsx`.
- Manual: create a topic with two hashtags on the running local stack, watch the tags scrape in sequence, open the modal, filter by chip.

---

## Phase 2: In-modal topic and tag management

**Estimate:** 1.5 часа

**What changes:**
- `backend/src/scraper/dto/update-scrape-topic.dto.ts`, `add-topic-tag.dto.ts` — title/description both `@IsOptional` (the global pipe runs with `whitelist` + `forbidNonWhitelisted` + `transform`, so a non-optional field absent from a PATCH body fails validation), and a body carrying neither field is rejected with 400 rather than silently updating nothing; `add-topic-tag.dto.ts` reuses the scalar hashtag normalizer extracted in Phase 1
- `backend/src/scraper/scraper.service.ts` — `updateTopic`, `deleteTopic`, `addTag` (409 on duplicate within the topic; queues behind the topic's running scrape), `removeTag` (**409 while that tag is `pending`/`running`** — an in-flight `persistReels` calls `tasks.save(task)` on an entity that still carries its id, which TypeORM would re-INSERT, resurrecting the deleted tag and its videos), `rescrapeTag` (409 while that tag is `pending`/`running`). Deletes rely on the FKs added in Phase 1; videos are never left orphaned
- `backend/src/scraper/scraper.controller.ts` — `PATCH /topics/:id`, `DELETE /topics/:id`, `POST /topics/:id/tags`, `DELETE /topics/:id/tags/:taskId`, `POST /topics/:id/tags/:taskId/rescrape`; `10/60s` throttle on the two scrape-starting routes
- `frontend/src/entities/scraper/` — `useUpdateTopic`, `useDeleteTopic`, `useAddTopicTag`, `useRemoveTopicTag`, `useRescrapeTag` (invalidate topics + that topic's videos)
- `frontend/src/features/manage-topic-tags/` — add-tag input, remove via `window.confirm` (matching `delete-account-button.tsx`), re-scrape; admin-only
- `frontend/src/features/edit-scrape-topic/` — inline title/description editing plus topic delete via `window.confirm`
- `frontend/src/widgets/topic-videos-modal/ui/topic-videos-modal.tsx` — mount both features for admins; failed chip destructive-styled with its error in a `Tooltip`; empty state with the add-tag input when the topic has no tags
- `STRUCTURE.md`, `MEMORY.md` — management routes and the two new features

**Acceptance criteria:**
- [ ] Admin adds a tag from the modal; it scrapes after any running tag of that topic finishes, and its chip shows live status
- [ ] Adding a hashtag the topic already has shows a clear duplicate error (409), no second task — including when it differs only by case or a leading `#`
- [ ] `PATCH /topics/:id` with a body containing neither field returns 400, not a silent no-op
- [ ] Removing a tag (after confirmation) drops it and its videos; removing a tag that is `pending`/`running` returns 409 instead of letting the in-flight scrape resurrect it; deleting a topic cascades and closes the modal
- [ ] Re-scrape refreshes one tag's videos (`upsert` updates existing rows in place); re-scraping a tag that is already `pending`/`running` returns 409
- [ ] Title/description edits persist and are reflected on the card
- [ ] Read-only user sees none of these controls; every route returns 403 for them
- [ ] Both test suites, lint and build green; `STRUCTURE.md` and `MEMORY.md` updated

**Implementation outline:**
1. DTOs + service methods with explicit `NotFoundException`/`ConflictException`, then the controller routes.
2. Backend tests — one per acceptance criterion, none skipped: duplicate tag 409 (including a case/`#` variant), cascade delete removes videos, `removeTag` 409 while the tag is `pending`/`running`, rescrape guard, `PATCH` with an empty body 400, admin-only routes.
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
| 6 | Hashtag normalization already exists — but only as a **scalar** transform, reusable for `add-topic-tag.dto.ts` and not for `hotWords: string[]` (see row 17) | `Read create-scrape-task.dto.ts` | ⚠️ partially |
| 7 | `createAndStart` persists the task before detaching the scrape | `Read scraper.service.ts:66-82` | ✅ |
| 8 | Only `scraper-page`, `viral-videos`, `create-scrape-task` consume the removed hooks | `grep useScrapeTask\|useViralVideos\|useCreateScrapeTask frontend/src` | ✅ |
| 9 | Highest existing migration timestamp is `1783300000000` | `ls backend/src/migrations` | ✅ |
| 10 | `scraped_video` has **no** FK to `scrape_task` — cascade would orphan videos | `grep "FOREIGN KEY" 1783300000000-CreateScraperTables.ts` | ❌ failed → FK added in Phase 1 migration |
| 11 | Re-scraping a tag is safe: `persistReels` upserts on `(taskId, videoId)` | `Read scraper.service.ts:300-321` | ✅ |
| 12 | Confirmations in this codebase are `window.confirm`, not a dialog component | `Read features/delete-account/ui/delete-account-button.tsx` | ✅ |
| 13 | Nothing outside `scraper.module` references the scraper (no Telegram-bot consumer) | `grep Scraper backend/src` | ✅ only `app.module.ts` |
| 14 | `reconcileStuckTasks` covers every non-terminal state | `scraper.service.ts:52` — `where: { status: 'running' }` only | ❌ failed → must also reconcile `pending` |
| 15 | `DialogContent` can host a multi-column grid | `shared/ui/dialog.tsx:56` — hard-coded `max-w-md`, no `max-h`, no overflow; `cn(base, className)` makes an override possible | ❌ failed → modal passes explicit sizing |
| 16 | The existing backend spec survives the endpoint removal | `scraper.service.spec.ts:73` — `createAndStart({ hotWord: 'cats' })`, plus `findTasks`/`findVideos`/`reconcile` specs | ❌ failed → spec reworked inside Phase 1 |
| 17 | `normalizeHotWord` can normalize an array | `create-scrape-task.dto.ts:5-9` — scalar guard, returns arrays untouched | ❌ failed → array transform over an extracted scalar helper |
| 18 | A partial PATCH DTO needs no extra decorators | `main.ts:11-17` — `whitelist` + `forbidNonWhitelisted` + `transform` | ❌ failed → `@IsOptional` on both fields, empty body 400 |
| 19 | `@Throttle` composes with the global throttler guard | `app.module.ts:29-31,46-48` | ✅ per-route override works |
| 20 | `apiPost`/`apiPatch`/`apiDelete` cover every planned mutation shape | `shared/api/client.ts:97-104` (`apiPost` needs a body — pass `{}` for the payload-less rescrape, as `sessionApi.logout` does) | ✅ |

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
- **Modal payload size.** `MAX_REELS = 100` per tag and `@ArrayMaxSize(20)` on creation bound the worst case at ~2000 rows in one response (a 20-tag topic); a typical 3-tag topic is ~300. Acceptable now; pagination is explicitly out of scope. If a topic ever feels slow to open, the cap is the lever to pull first.
- **A restart mid-scrape leaves tags `failed`.** `reconcileStuckTasks`, extended to `pending`, handles it; the chip surfaces the error and re-scrape (Phase 2) is the recovery.
- **Deleting a topic while one of its tags is scraping.** The scrape is not cancellable; its next `tasks.save` is rejected by the new FK (the topic row is gone) and swallowed by `runTask`'s existing catch, so nothing crashes and no row is resurrected. The remaining Instagram pages of that run are wasted — accepted, since a scrape is bounded to `MAX_PAGES = 10`.

---

## Golden Rule compliance

- ✅ Каждая фаза production-ready: Phase 1 ships a fully usable page; Phase 2 adds management on top
- ✅ Нет stub/MVP/placeholder паттернов
- ✅ Vertical slices (browse path, then management path), не горизонтальные слои
- ✅ Тесты и обновление документации внутри каждой фазы
- ✅ Claude-scale эстимация (часы, одна сессия)
