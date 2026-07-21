# Plan Review — instagram-viral-scraper (iteration 2)

**Timestamp:** 2026-07-20 17:38:03
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** HIGH
**Plan source:** .claude/plans/current-plan.md (patched by iter1)
**Files touched (по плану):** ~20
**Probed assumptions:** 2 new
**Failed assumptions:** 0 (both confirmed the concern)
**Applied fixes:** 2

---

## Focus of this pass

iter1 fixed the reuse API (helper names/fetch) + videoId uniqueness. This pass probed the two areas iter1 didn't: the crash-safety of the detached `runTask` fire-and-forget, and whether the frontend thumbnail plan is grounded in the real data (IG CDN URL vs SSI blob).

## Assumption Register (new)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 9 | `previewUrl` is an SSI-served blob (authed fetch, like AccountAvatar) | source `processReel`: `media.image_versions2.candidates[0].url` | Corrected — it's a **raw IG CDN URL**; plain `<img>`, no auth |
| 10 | A detached `runTask` that throws is harmless | Node ≥15 default: `unhandledRejection` → process exit | Confirmed risk — must never reject |

## Findings by Dimension

### D6. Failure Mode / Blast Radius — 1 critical
The plan launched `runTask` fire-and-forget without guaranteeing it can't reject. IG JSON parsing is fragile and the method does network + DB; an unexpected throw in a detached promise is an `unhandledRejection` that crashes the entire Node process — taking down like-check and monitoring with it. (C1)

### D2. Cross-Component Pipeline — 1 clarity fix
The card said "preview via authed blob if needed" — a carry-over from `AccountAvatar` (which fetches SSI's `/accounts/:id/avatar`). The scraped `previewUrl` is a direct Instagram CDN URL, so it's a plain `<img>` with an `onError` placeholder; no authed fetch exists for it. Left uncorrected, ship-it might build a pointless/failing blob fetch. (M1)

## Critical Findings

### C1. Detached `runTask` can crash the whole backend
- **Dimension:** 6 — **Where:** Phase 1 outline step 4 + controller — **Problem:** fire-and-forget promise rejection → `unhandledRejection` → process crash (kills like-check/monitoring). **Recommendation:** `runTask` body fully wrapped (never rejects; error → `status='failed'`), detached call ends in `.catch()`. **Applied:** Yes.

## Missing Steps (applied)
- M1. Frontend card thumbnail = plain `<img src={previewUrl}>` (raw IG CDN) + `onError` placeholder; explicitly not an authed blob.

## Applied Fixes (summary)
- **[C1]** Crash-safety: `runTask` never rejects + detached `.catch()`.
- **[M1]** Corrected thumbnail rendering (plain img, IG CDN, no auth).

## Unresolved
- None.

## Verdict Rationale
No new BLOCK; iter1's architecture holds. One genuine Critical (a detached background job that could crash the entire app — the highest-blast-radius trap in this design) plus one grounding fix for the thumbnail. Both deterministic and applied.

## Next Action
Re-read the updated plan and run /ship-it Phase 1.
