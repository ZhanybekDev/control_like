# Plan Review — self-profile-edit (iteration 2)

**Timestamp:** 2026-07-20 15:48:03
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** MEDIUM
**Plan source:** .claude/plans/current-plan.md (patched by iter1)
**Files touched (по плану):** ~10
**Probed assumptions:** 3 new
**Failed assumptions:** 1 (hasAvatar contract)
**Applied fixes:** 3

---

## Focus of this pass

iter1 fixed the User→Account resolution (IS NULL guard) + endpoint semantics. This pass read the **consumer internals** — `AccountAvatar` and the frontend `Account` type — to check the render contract, the area most likely to hide a silent defect.

## Assumption Register (new this pass)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 10 | `AccountAvatar` renders the photo from just `account.id` | account-avatar.tsx:16 gates on `account.hasAvatar` | **FAILED** — needs `hasAvatar`, which the raw /me entity lacks |
| 11 | frontend `Account` type already exposes all rendered fields | entities/account/model/types.ts | OK — complete; `role?`/`hasAvatar?` optional; no type change |
| 12 | `avatarMime` is loaded by `findOne` (so hasAvatar is computable) | account.entity.ts:59 (no `select:false`; only the blob is) | OK |

## Findings by Dimension

### D2. Cross-Component Pipeline — 1 defect (C2)
`AccountAvatar` (account-avatar.tsx:16) returns early unless `account.hasAvatar` is truthy. `hasAvatar` is a **computed** field added only by `findAllWithRoles` (`Boolean(account.avatarMime)`); the raw entity from `findByLoginUsername`/`GET /me` has no `hasAvatar`. Result: a user *with* a photo would always see initials on their own profile — a silent render defect.

### D1. Domain Model Audit — Clean (clarified)
The frontend `Account` type already contains every field the page renders → no type change. `Account.role` is optional and absent on non-list responses → the role badge must come from `useMyProfile()`, not the account (clarified in plan to avoid ship-it wiring a wrong source).

## Critical Findings

### C2. Own photo never renders on the profile
- **Dimension:** 2 — **Where:** `GET /accounts/me` vs `AccountAvatar` — **Problem:** raw account lacks `hasAvatar`; AccountAvatar shows initials even when a photo exists. **Recommendation:** service enriches the /me response with `hasAvatar: Boolean(account.avatarMime)` (mirror `findAllWithRoles`). **Applied:** Yes.

## Missing Steps (applied)

- M6. Plan now states no frontend `Account` type change is needed (already complete).
- M7. Role badge sourced from `useMyProfile().role`, not `account.role`.

## Applied Fixes (summary)

- **[C2]** `GET /accounts/me` enriches with computed `hasAvatar` so the photo renders.
- **[M6]** Clarified: frontend `Account` type unchanged.
- **[M7]** Role badge from `useMyProfile`, not the account.

## Unresolved
- None.

## Verdict Rationale

No new failed assumptions beyond the `hasAvatar` render contract (C2), which is a genuine silent defect caught only by reading `AccountAvatar`'s internals — a single-line service enrichment. Everything else (type completeness, avatarMime loadability) confirmed clean. No BLOCK; the design holds.

## Next Action

Re-read the updated plan and run /ship-it.
