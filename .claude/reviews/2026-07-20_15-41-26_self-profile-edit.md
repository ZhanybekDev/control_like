# Plan Review — self-profile-edit

**Timestamp:** 2026-07-20 15:41:26
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** MEDIUM
**Plan source:** inline (saved to .claude/plans/current-plan.md)
**Files touched (по плану):** ~10 (dto, service, controller, entities/account api+mutations+queries+types, about-me page + test, service.spec)
**Probed assumptions:** 9
**Failed assumptions:** 1 (reverse-lookup fallback)
**Applied fixes:** 5

---

## Assumption Register

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | RolesGuard allows a route with no @Roles for any authed user | roles.guard.ts — `if (!required) return true` | OK |
| 2 | @Get('me') must precede @Get(':id') | controller: `:id` uses ParseIntPipe (400s on "me") | OK — ordering is mandatory |
| 3 | @CurrentUser available in accounts.controller | already imported | OK |
| 4 | Global pipe forbids extra fields | main.ts `whitelist+forbidNonWhitelisted` | OK — DTO is the boundary |
| 5 | AccountAvatar renders photo read-only by account id | account-avatar.tsx:24 `/accounts/${account.id}/avatar` | OK — reusable |
| 6 | AppUser has no account data → GET /accounts/me needed | entities/user/model/types.ts (id/username/role only) | OK |
| 7 | about-me test needs updating; admin = no-account case | about-me-page.test.tsx mocks /users/me only; admin has no Account | OK |
| 8 | Reverse lookup = telegram===login else username===login | loginUsernameFor precedence | **FAILED** — fallback must also require telegram IS NULL |
| 9 | No existing /accounts/me to reinvent | controller grep — none | OK |

---

## Findings by Dimension

### D1. Domain Model Audit — Clean
DTO field set maps to real Account columns (fullName/pssiName/position/pin/birthDate/phone). No schema change → no migration.

### D2. Cross-Component Pipeline — 1 correctness hole (C1)
The User→Account resolution is the load-bearing part. The naive "telegram===login else username===login" mis-resolves an account whose instagram===login but whose telegram is a different handle (its real login is the telegram handle). Stale logins from telegram renames (existing `update()` never removes old logins) make this reachable.

### D6. Failure Mode — Clean (with fixes)
`getMe` returns null (200) for unlinked = explicit state, UI-handled (not a NO-FALLBACKS violation). `PATCH /me` 404s when unlinked. Account id from JWT only → no IDOR. forbidNonWhitelisted blocks privilege-escalation fields at the boundary.

### D9. Existing Implementation — Clean
`AccountAvatar`, shared validators (isValidKgPhone/isValidPin/isValidBirthDate), `@CurrentUser`, RolesGuard-no-roles pattern all reused; nothing reinvented.

---

## Hard Rules Violations
None. (NO FALLBACKS respected: null is a real state + explicit 404; types enforced; tests specified.)

---

## Critical Findings

### C1. Reverse-lookup mis-resolves accounts with a differing telegram handle
- **Dimension:** 2 — **Where:** `findByLoginUsername` — **Problem:** instagram fallback without `telegramUsername IS NULL` returns an account that doesn't actually belong to that login (its login is the telegram handle). A stale login could then edit the wrong account's profile. **Recommendation:** fallback = `findOne({ where: { username: login, telegramUsername: IsNull() } })` (import `IsNull`). **Applied:** Yes.

---

## Missing Steps (applied)

- M1. Emphasize **route order** (me routes above `:id`) — added as critical, with the ParseIntPipe rationale.
- M2. DTO must carry the **same `@Transform` normalizers** (normalizePhone/Pin/BirthDate/trim), not just `@Matches` — added.
- M3. `getMe` returns `Account | null` (200) vs `PATCH` 404 — semantics pinned.
- M4. Dedicated `updateMyProfile` (not reuse admin `update()`), applies only 6 fields — pinned.
- M5. Test: add the mis-resolution guard case + update about-me test to mock `/accounts/me` (linked + no-account) + assert no photo control — added.

---

## Applied Fixes (summary)

- **[C1]** `IS NULL` guard on the instagram fallback (correctness).
- **[M1]** Route-order requirement made explicit.
- **[M2]** DTO normalizers, not just validators.
- **[M3]** getMe null(200) / PATCH 404 semantics.
- **[M4/M5]** Dedicated service method + concrete test cases incl. mis-resolution guard.

---

## Unresolved
- None. Reverse-lookup ambiguity (two accounts mapping to one login) noted as rare/pre-existing; telegram-first + IS-NULL guard is a deterministic, correct-for-common-case resolution — not blocking.

---

## Verdict Rationale

No hallucinated entities; every referenced guard/decorator/component/column verified against code. One genuine correctness hole in the User→Account resolution (C1) — the load-bearing logic of the whole feature — plus five clarifications, all deterministic and applied. No BLOCK: the architecture is sound and additive (no schema change, admin flow untouched, id from JWT prevents IDOR).

---

## Next Action

Re-read the updated plan and run /ship-it.
