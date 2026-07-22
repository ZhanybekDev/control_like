# Plan Review — instagram-auto-login (pass 3)

**Timestamp:** 2026-07-22 21:30:00
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** HIGH
**Plan source:** `.claude/plans/current-plan.md`
**Probed assumptions:** 30 (6 new this pass)
**Failed assumptions:** 3 new (25, 26, 27)
**Applied fixes:** 7

---

## Scope of this pass

Passes 1 and 2 applied 14 and 21 fixes respectively. This pass re-probed the
plan against the codebase **as it is now** — which matters, because the
task-board work landed between pass 2 and this one and changed what "already
exists in this repo" means.

---

## Assumption Register (new this pass)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 25 | `@IsOptional()` is safe for the credentials DTO | class-validator skips validation for explicit `null` | ❌ failed |
| 26 | The login response re-sends every cookie the harvest needs | `csrftoken` comes from the `device` step | ❌ failed |
| 27 | An `=` location must precede the prefix block in nginx | exact match wins regardless of order | ⚠️ inaccurate |
| 28 | Vite proxies `/api` in dev | `vite.config.ts:22-24` | ✅ |
| 29 | Root `.env.example` exists; compose reads `.env` | `ls`, `docker-compose.yml:27` | ✅ |
| 30 | CORS is origin-locked | `main.ts:19-22` | ✅ |

---

## Findings by Dimension

### D1. Domain Model Audit — C1 (Critical)

`UpdateInstagramCredentialsDto` was specified with `@IsOptional()`. class-validator
treats an explicit `null` as "absent" and skips every subsequent validator, so
`{"password": null}` passes the global `ValidationPipe` (`whitelist` +
`forbidNonWhitelisted` do not help — the property carries metadata). It then
reaches `update()`, which distinguishes present from absent with `!== undefined`,
and hands `null` to `encrypt()`.

**This is not speculative.** The identical defect shipped in the task-board work
three commits ago and was fixed in `43b2ece` after code review found
`{"deadline": null}` silently storing 1970-01-01 and `{"title": null}` reaching
Postgres. Repeating it here, in the *credentials* path, would be worse.

### D9/D12. Existing Implementation / Prior Art — C1 continued

The guard already exists in the repo: `WhenPresent()` in
`backend/src/tasks/dto/when-present.ts`. The anti-reinvent rule in `CLAUDE.md`
requires reusing it rather than writing a second copy — but a DTO helper imported
by two feature modules does not belong to `tasks/`. Fix applied: move it to
`backend/src/common/validation.ts`, re-point the three `tasks` DTOs, import it here.

### D2. Cross-Component Pipeline — C2 (Critical)

The harvest criterion (widened in pass 2 to require `sessionid` + `csrftoken` +
`ds_user_id`, correctly matching `checkConnection()`) did not say **where** those
cookies come from. `csrftoken` is set by the `device` step
(`GET /data/shared_data/`); the login response re-sends `sessionid`, `ds_user_id`
and `rur` but has no reason to re-send a `csrftoken` it did not change.

A harvest reading only the login response's `Set-Cookie` would therefore fail a
**successful** login as `harvest_failed`. The failure mode is nasty: a unit test
that stubs each response with a full cookie set passes, and only the real
Instagram exposes it. Fix applied: the harvest snapshots the attempt's
accumulated jar, and a test asserts a login response carrying no `csrftoken`
still harvests.

### D6. Failure Mode Analysis — M1 (Missing step)

The new nginx exact-match location omitted `X-Real-IP` / `X-Forwarded-For` /
`X-Forwarded-Proto`, which the sibling `/api/` block sets. An `=` location
inherits nothing from a prefix location, and the global `ThrottlerGuard`
(120 req/min, `app.module.ts:44-49`) keys on client IP — every SSE connection
would have appeared to come from the nginx container. Headers added.

### D3, D4, D5, D7, D8, D10, D11 — clean

---

## Hard Rules Violations

### H1. NO FALLBACKS — `.claude/rules/no-fallbacks.md`

`@IsOptional()` on the credentials DTO is a silent default: a `null` password is
accepted and acted upon instead of being rejected. Fixed as C1.

### H2. Anti-reinvent — `CLAUDE.md` §"Не изобретай велосипед"

Writing a second null-guard when `WhenPresent()` exists. Fixed as C1 (moved to a
shared location and reused).

---

## Applied Fixes

- **[C1/H1/H2]** Credentials DTO drops `@IsOptional()`; reuses `WhenPresent()`,
  moved to `backend/src/common/validation.ts`; explicit `null` → 400.
- **[C1]** Acceptance criterion: `null` rejected, `''` clears, one copy of the helper.
- **[C1]** Test strategy: DTO spec against the real `ValidationPipe` options.
- **[C2]** Harvest reads the accumulated cookie jar, with the reasoning spelled out.
- **[C2]** Acceptance criterion: a login response without `csrftoken` still harvests.
- **[C2]** Test strategy: that exact case.
- **[M1]** nginx block gains the three forwarding headers; the misleading
  "before the generic block" instruction corrected to note `=` wins on precedence.
- Assumption register extended to 30 rows.

---

## Unresolved (carried, unchanged)

1. Phase 1 alone vs Phases 1+2 together.
2. Recovery visible on the following poll, not the triggering request.
3. Datacenter IP as the biggest `checkpoint_required` driver.

---

## Verdict Rationale

Two Critical findings, both concrete and both fixable by patching the plan; no
hallucinated entities, no failed assumption the plan cannot proceed from. C2 in
particular would have produced a login that works in every unit test and fails
against the real service — the kind of defect that costs a debugging session to
find. Not a BLOCK: the architecture is sound and unchanged.

---

## Next Action

Plan updated. Ready for `/ship-it`.
