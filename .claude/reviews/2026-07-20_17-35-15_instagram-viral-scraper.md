# Plan Review — instagram-viral-scraper

**Timestamp:** 2026-07-20 17:35:15
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** HIGH
**Plan source:** .claude/plans/current-plan.md
**Files touched (по плану):** ~20 (backend module + entities + migration + utils + specs; frontend entity/feature/widget/page + sidebar/router + tests)
**Probed assumptions:** 8
**Failed assumptions:** 2 (SSI helper names; videoId uniqueness semantics)
**Applied fixes:** 6

---

## Assumption Register

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | InstagramModule exports InstagramService | instagram.module.ts `exports:[InstagramService]` | ✅ (plan said "verify/maybe add" — resolved) |
| 2 | Reuse helpers named `buildWebHeaders`/`ensureWWWClaim`/`buildMobileHeaders`/`getCookieString` | instagram.service.ts:657/677/686/707/639 | **FAILED** — real names are `webHeaders`/`webXhrHeaders`/`mobileHeaders`/`ensureWwwClaim`/`cookieString` (those in the plan are the SOURCE project's) |
| 3 | HTTP client = axios (as in source) | instagram.service.ts uses native `fetch` throughout | **FAILED** — SSI uses `fetch`, no axios dep |
| 4 | `sections/` POST works with plain web headers | webXhrHeaders exists specifically for first-party XHR endpoints (comments/followers) | Refined — use `webXhrHeaders` (Sec-Fetch trio) |
| 5 | wwwClaim minted on demand | `ensureWwwClaim(force)` (:707); `webHeaders`/`mobileHeaders` inject `X-IG-WWW-Claim` | ✅ (call ensureWwwClaim first) |
| 6 | 401 path exists | `INSTAGRAM_SESSION_EXPIRED` (:34) thrown as ServiceUnavailableException | ✅ reuse |
| 7 | monitoring = valid module + polling template | monitoring.module.ts / entities/monitoring | ✅ |
| 8 | `videoId` global-unique is correct | domain analysis vs multi-task overlap | **FAILED** — hides a reel from other tasks; must be composite `(taskId, videoId)` |

## Findings by Dimension

### D1. Domain Model Audit / D9. Existing Implementation — 2 real findings
- The implementation outline named **source-project** helper methods that do not exist in SSI (`buildWebHeaders`, `ensureWWWClaim`, `buildMobileHeaders`, `getCookieString`). Following the plan verbatim would fail to compile. Corrected to SSI's real API (`webXhrHeaders`/`ensureWwwClaim`/`mobileHeaders`/`cookieString`), native `fetch` (not axios), Sec-Fetch headers for the `sections/` XHR endpoint, and the `INSTAGRAM_SESSION_EXPIRED` error path. (C1)
- `ScrapedVideo.videoId` global-unique ties a reel to the first task that scraped it, so overlapping hashtag tasks show incomplete result sets. Changed to composite unique `(taskId, videoId)` + upsert on that. (C2)

### D6. Failure Mode — 1 hardening
- In-process `runTask` double-run guard is only sound if `status='running'` is persisted **before** the controller returns; added that ordering (M2). reconcileStuckTasks + fail-task-not-session already present.

### D11. Output Verification — 1 gap
- Live scrape smoke needs valid IG cookies in local settings; if stale, verify on staging/prod. Unit tests (mocked `searchHashtagReels`) fully cover logic regardless. Added to Risks.

## Hard Rules Violations
None. NO FALLBACKS respected (task fails loudly, no silent degradation); zero Ant Design / Redux (rebuilt on FSD + Tailwind/shadcn + TanStack Query); Lucide-only icons; tests inside each phase; vertical slices; Claude-scale estimation.

## Critical Findings

### C1. Hallucinated reuse API (source names, not SSI's) + wrong HTTP client
- **Dimension:** 1/9 — **Where:** Phase 1 InstagramService bullet + outline step 3 — **Problem:** `buildWebHeaders`/`ensureWWWClaim`/`buildMobileHeaders`/`getCookieString`/axios don't exist in SSI → compile break + likely wrong endpoint behavior. **Recommendation:** use `ensureWwwClaim()` + `fetch` + `webXhrHeaders`/`mobileHeaders` + `cookieString`; INSTAGRAM_SESSION_EXPIRED path. **Applied:** Yes.

### C2. Global-unique videoId hides cross-task reels
- **Dimension:** 1 — **Where:** scraped-video entity + migration — **Problem:** a viral reel found by task B but already saved by task A is bound to A and missing from B's view. **Recommendation:** composite unique `(taskId, videoId)`, upsert on it. **Applied:** Yes.

## Missing Steps (applied)
- M1. searchHashtagReels: `ensureWwwClaim()` first, `fetch`, `webXhrHeaders` (folded into C1).
- M2. `runTask` persists `status='running'` synchronously before returning (double-run guard).
- M3. Concrete migration timestamp `1783300000000` (was `<ts>` placeholder).
- M4. Assumption #7 resolved (exports already present) — removes a false conditional step.
- M5. Risk: local IG cookies needed for live smoke.

## Applied Fixes (summary)
- **[C1]** Corrected the InstagramService reuse to SSI's real helpers + fetch + Sec-Fetch + session-expired path.
- **[C2]** Composite unique `(taskId, videoId)`.
- **[M2]** Synchronous `running` status before return.
- **[M3]** Concrete migration ts.
- **[M4]** Assumptions table updated (exports present; helper API row added).
- **[M5]** Live-verification risk noted.

## Unresolved
- None. All fixes deterministic and applied.

## Verdict Rationale
No hallucinated *entities* (all referenced source/SSI files exist) and no fundamental architecture flaw — the "extend InstagramService + native rebuild, no Redis/AntD" strategy is sound and rule-compliant. The two Critical findings (wrong helper API, videoId uniqueness) would have caused a compile break and a subtle data-visibility bug respectively, but both are single-answer fixes, so APPROVE_WITH_CHANGES over BLOCK. Phase decomposition (backend vertical, frontend vertical) is correct.

## Next Action
Re-read the updated plan and run /ship-it Phase 1.
