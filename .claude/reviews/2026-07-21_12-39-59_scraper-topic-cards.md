# Plan Review — scraper-topic-cards

**Timestamp:** 2026-07-21 12:39:59
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** MEDIUM
**Plan source:** inline (saved to `.claude/plans/current-plan.md`; previous plan preserved as `.claude/plans/2026-07-20_instagram-viral-scraper.md`)
**Files touched (по плану):** ~24 (backend 7, frontend ~15, docs 2)
**Probed assumptions:** 13
**Failed assumptions:** 1
**Applied fixes:** 6

---

## Original Plan (snapshot)

Two-phase plan produced by `/make-plan` (full text in the conversation transcript):

- **Phase 1 — Topics with browsable videos:** `ScrapeTopic` entity, `topicId` on `ScrapeTask`, migration `1783400000000-AddScrapeTopics` (create table, `Без темы` backfill, dedupe legacy tasks, NOT NULL + FK + unique index), `POST /topics` / `GET /topics` / `GET /topics/:id/videos`, removal of the four task-level endpoints; frontend entity layer, `topic-card`, `create-scrape-topic` feature, `topic-videos-modal` widget, rewired `scraper-page`; deletion of `widgets/viral-videos` and `features/create-scrape-task`.
- **Phase 2 — In-modal management:** `PATCH`/`DELETE /topics/:id`, tag add/remove/rescrape routes, matching mutations, `manage-topic-tags` and `edit-scrape-topic` features mounted in the modal.
- Assumptions table with 9 entries, out-of-scope list, 4 risks, Golden Rule compliance block.

---

## Assumption Register

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | No `dev` branch; work on `feature/scraper-topic-cards` | `git branch -a` | ✅ only `main` + `origin/main` |
| 2 | Hand-written raw-SQL migrations, `synchronize: false`, glob `src/migrations/*.{ts,js}` | `config/typeorm.config.ts:23-26` | ✅ |
| 3 | `Dialog`, `Badge`, `Tooltip`, `Card` exported from `shared/ui` | `shared/ui/index.ts` | ✅ all four |
| 4 | `apiPatch` / `apiDelete` exported | `shared/api/index.ts` | ✅ |
| 5 | `ScrapedVideo.taskId` exists → client-side chip filtering needs no new field | `scraped-video.entity.ts:19-21` | ✅ |
| 6 | Reusable `normalizeHotWord` transform | `dto/create-scrape-task.dto.ts:5-9` | ✅ |
| 7 | `createAndStart` persists before detaching the scrape | `scraper.service.ts:66-82` | ✅ |
| 8 | Only 3 frontend files consume the removed hooks | `grep useScrapeTask\|useViralVideos\|useCreateScrapeTask\|scraperApi frontend/src` | ✅ `scraper-page.tsx`, `viral-videos.tsx`, `create-scrape-task-form.tsx` |
| 9 | Highest migration timestamp `1783300000000` | `ls backend/src/migrations` | ✅ |
| 10 | Cascade delete of a task removes its videos | `grep "FOREIGN KEY\|REFERENCES" 1783300000000-CreateScraperTables.ts` | ❌ **no FK exists** — only an index on `taskId` |
| 11 | Re-scrape is idempotent | `scraper.service.ts:300-321` — `videos.upsert(..., {conflictPaths:['taskId','videoId']})` | ✅ |
| 12 | Confirmation idiom in this codebase | `features/delete-account/ui/delete-account-button.tsx:9` — `window.confirm` | ✅ |
| 13 | No backend consumer of the scraper outside its module | `grep Scraper backend/src` | ✅ only `app.module.ts:14,38` |

---

## Findings by Dimension

### D2. Cross-Component Pipeline

**C1 — "cascade-deletes its tags and their videos" is false at the DB level.**
`scraped_video` was created with an index on `taskId` but no foreign key (`1783300000000-CreateScraperTables.ts:24-49`). A FK on `scrape_task.topicId → scrape_topic` cascades topic→tasks only; every `scraped_video` row of those tasks survives as an orphan, and `GET /topics/:id/videos` of a later topic would never surface them but they accumulate forever. Same defect in Phase 2's `removeTag`.

### D3. Cost / Resource Profile

**C2 — `POST /topics` with N hashtags fires N concurrent scrapes on one shared Instagram session.**
`createAndStart` detaches `runTask` with `void ... .catch(...)` (`scraper.service.ts:75-79`), and `scrape()` runs up to `MAX_PAGES = 10` requests at `PAGE_DELAY_MS = 2000`. Today only one task starts per admin click; the topic dialog turns one click into N parallel fetch loops against a session also used by like-check and monitoring. That is exactly the hammering the module's own comment says it avoids.

**C4 (noted, not blocking)** — `GET /topics/:id/videos` returns every row at once. Bounded by `MAX_REELS = 100` per tag, so a 10-tag topic is ~1000 rows. Acceptable; recorded as a risk since pagination is out of scope.

### D6. Failure Mode Analysis

**C3 — an open modal goes stale.**
The plan polls the topic list while a tag is running but never invalidates that topic's videos when a tag reaches `completed`. A user watching `идёт сбор` in the modal would see an empty grid until manually reopening it.

**C5 — irreversible data deletion is silent.**
The migration deletes duplicate legacy tasks with no record of how many rows went, and `down()` cannot restore them. Silent destructive migration violates the project's NO FALLBACKS posture (fail loudly, report explicitly).

### D11. Output Verification

**C6 — the confirmation mechanism was left unspecified** ("with confirmation"), which invites inventing an `AlertDialog` component that does not exist in `shared/ui`.

Dimensions D1, D4, D5, D7, D8, D9, D10, D12 — clean.

---

## Hard Rules Violations

### H1. Documentation update missing from Phase 1
- **Rule:** `CLAUDE.md` §2 / `.claude/rules/self-review.md` §10 — `STRUCTURE.md` and `MEMORY.md` are updated at the end of every task; combined with the Golden Rule that every phase is independently production-ready.
- **Where in plan:** Phase 1 had no docs step; only Phase 2's outline mentioned it. `STRUCTURE.md:40,43,119` document the scraper page, its entity layer and the exact endpoint list that Phase 1 deletes — shipping Phase 1 alone would leave the map wrong.
- **Fix applied:** `STRUCTURE.md` and `MEMORY.md` added to Phase 1's *What changes*, its acceptance criteria and its outline.

---

## BLOCKING Findings

None. Every failed assumption has a mechanical fix that does not change the approved design.

---

## Critical Findings

### C1. Orphaned videos on cascade delete
- **Dimension:** D2
- **Where:** Phase 1 migration; Phase 2 `deleteTopic` / `removeTag`
- **Problem:** No FK between `scraped_video` and `scrape_task`, so no cascade reaches the videos.
- **Recommendation:** Add `scraped_video.taskId → scrape_task(id) ON DELETE CASCADE` in the Phase 1 migration (deleting any pre-existing orphans first so the constraint can be created), rather than hand-rolling multi-step deletes in the service.
- **Applied:** Yes.

### C2. Parallel scrapes on the shared Instagram session
- **Dimension:** D3
- **Where:** Phase 1 `createTopic`, Phase 2 `addTag`
- **Problem:** N tags → N concurrent `runTask` loops on a session shared with like-check and monitoring.
- **Recommendation:** Run a topic's tag scrapes sequentially; a queued tag stays `pending` until the topic's running scrape finishes.
- **Applied:** Yes — stated in Phase 1 *What changes*, acceptance criteria, tests, and inherited by Phase 2's `addTag`.

### C3. Stale modal while a tag finishes
- **Dimension:** D6
- **Where:** Phase 1 frontend query layer
- **Problem:** Topic-list polling does not invalidate topic videos on tag completion.
- **Recommendation:** Invalidate that topic's videos when polling shows a tag leaving `pending`/`running`.
- **Applied:** Yes.

### C5. Silent destructive migration
- **Dimension:** D6
- **Where:** Phase 1 migration step 3
- **Problem:** Duplicate legacy tasks deleted with no count and no reversibility.
- **Recommendation:** Log the removed count; state explicitly in Risks that `down()` cannot restore them.
- **Applied:** Yes.

### C6. Unspecified confirmation mechanism
- **Dimension:** D11
- **Where:** Phase 2 features
- **Problem:** "with confirmation" is not a spec; `shared/ui` has no `AlertDialog`.
- **Recommendation:** Use `window.confirm`, matching `delete-account-button.tsx`.
- **Applied:** Yes.

### C4. Unpaginated video payload
- **Dimension:** D3
- **Problem:** Up to ~1000 rows in one response for a 10-tag topic.
- **Recommendation:** Leave as-is; bounded by `MAX_REELS`. Record as a risk.
- **Applied:** Recorded in Risks only — pagination stays explicitly out of scope.

---

## Missing Steps (applied)

- **M1** — `STRUCTURE.md` / `MEMORY.md` update added to Phase 1 (was Phase 2 only).
- **M2** — Acceptance criterion "deleting a `scrape_task` removes its `scraped_video` rows (FK verified in psql)" added to Phase 1.
- **M3** — Acceptance criterion "a tag finishing while the modal is open refreshes the grid" added to Phase 1.
- **M4** — Out-of-scope entry added: videos that fall out of a tag's results on re-scrape are not pruned (`upsert` keeps old rows) — a real consequence of assumption 11 that was unstated.
- **M5** — Assumptions table extended from 9 to 13 entries with the four new probes (FK absence, upsert idempotency, `window.confirm` idiom, no backend consumer).
- **M6** — `Research: skipped` line with its justification hoisted into the plan header (the classification lived only in the chat message).

---

## Applied Fixes (summary)

- **[H1/M1]** Docs update pulled into Phase 1 so the phase is independently shippable.
- **[C1]** Missing `scraped_video → scrape_task` FK added to the Phase 1 migration; delete semantics in both phases now rest on real cascades.
- **[C2]** Per-topic scrapes serialized; tests and acceptance criteria updated.
- **[C3]** Topic-video invalidation on tag completion added to the query layer.
- **[C5]** Migration logs the count of deleted duplicates; irreversibility spelled out in Risks.
- **[C6]** Confirmations pinned to `window.confirm`.

---

## Unresolved (требует решения пользователя)

None. C4 is a recorded risk with an explicit accept decision, not an open question.

---

## Verdict Rationale

The design is sound and every entity, hook and endpoint the plan referenced exists as described — except the assumed cascade from tasks to videos, which does not exist at all. That plus the concurrent-scrape blast radius on a session shared with like-check and monitoring were the two findings with real production consequences; both have mechanical fixes that leave the approved design untouched. No hallucinated schema, no architectural rethink needed.

---

## Next Action

Re-read the updated plan and run `/ship-it`.
