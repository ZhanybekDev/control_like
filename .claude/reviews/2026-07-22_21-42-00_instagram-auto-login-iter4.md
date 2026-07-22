# Plan Review — instagram-auto-login (pass 4)

**Timestamp:** 2026-07-22 21:42:00
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** HIGH
**Plan source:** `.claude/plans/current-plan.md`
**Probed assumptions:** 32 (2 new this pass)
**Failed assumptions:** 1 new (31)
**Applied fixes:** 4

---

## Scope of this pass

Passes 1-3 covered the credential vault, the login taxonomy, SSE transport, the
nginx layer and DTO null-handling. This pass targeted the one seam none of them
opened: **how the new login service actually talks to Instagram given what
`InstagramService` already is** — its visibility modifiers and module-scoped
constants — plus whether the nginx change reaches the running container at all.

---

## Assumption Register (new this pass)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 31 | The login can reuse the service's header builder / constants | `instagram.service.ts:16-20` consts not exported; `:740` `webHeaders()` private and injects stored `sessionid` | ❌ failed |
| 32 | `nginx.conf` is baked into the image and a deploy rebuilds it | `frontend/Dockerfile:13`, `deploy.sh:57` (`up -d --build`) | ✅ |

---

## Findings by Dimension

### D1 / D2. Domain Model + Cross-Component Pipeline — C1 (Critical)

The plan instructed the login POST to carry "the same `DESKTOP_UA`,
`X-IG-App-ID`, `Origin`, `Referer` the service already sends" without saying how.
Reading the code, neither route to that outcome works as written:

- `DESKTOP_UA` (`:20`), `WEB_APP_ID` (`:18`) and `WEB_API_BASE` (`:16`) are
  module-scoped **and not exported** — only `INSTAGRAM_SESSION_EXPIRED` (`:34`)
  is. A login service in a sibling file cannot import them.
- `webHeaders()` (`:740`) is `private`, and it builds `Cookie` from
  `cookieString()`, which includes the stored `sessionid`. Making it public and
  reusing it would send a dead session on the login request — precisely the
  "invites a challenge" condition the plan's own transport section warns about.

So an implementer following the plan literally would copy the UA string into the
new file. That is the quiet failure: the plan's entire checkpoint-avoidance
argument rests on the login and the subsequent API calls presenting **one**
device. A second copy of the UA drifts the first time either is bumped, and
nothing fails loudly — the symptom is a rise in `checkpoint_required` weeks later,
with no obvious cause.

**Fix applied:** extract `WEB_API_BASE`, `DESKTOP_UA`, `WEB_APP_ID` and the
`X-ASBD-ID` value into `backend/src/instagram/instagram.constants.ts`; import in
both `instagram.service.ts` (replacing the locals, no behaviour change) and the
login service. The login service builds its own header set mirroring
`webHeaders()` field for field **minus** the session cookies and
`X-IG-WWW-Claim` — a claim minted for the old session does not belong on a login
request. Acceptance criterion and a test assert one copy of each constant.

### D7. Code Health Impact — noted, not patched

`instagram.service.ts` is 889 lines. The constants extraction shaves a little and
gives the new module a clean seam; no further split is in scope for this plan.

### D3, D4, D5, D6, D8, D9, D10, D11, D12 — clean this pass

---

## Hard Rules Violations

None new. (C1 is adjacent to the anti-reinvent rule but is really a visibility
and single-source-of-truth problem, not a duplicated-library problem.)

---

## Applied Fixes

- **[C1]** Phase 2 transport section rewritten: shared `instagram.constants.ts`,
  explicit prohibition on reusing `webHeaders()`, and the exact header set the
  login builds.
- **[C1]** Acceptance criterion: UA/App-ID come from the shared constant, one
  copy in the repo, no `sessionid` and no `X-IG-WWW-Claim` on the login request.
- **[C1]** Test strategy extended to assert the shared constant is used.
- Assumption register extended to 32 rows (adds the Dockerfile/deploy finding,
  which confirms no manual nginx reload step is needed).

---

## Unresolved (carried, unchanged)

1. Phase 1 alone vs Phases 1+2 together.
2. Recovery visible on the following poll, not the triggering request.
3. Datacenter IP as the biggest `checkpoint_required` driver.

---

## Verdict Rationale

One Critical finding, concrete and cleanly patchable: the plan named the right
headers but not the mechanism, and every literal reading of it produced either a
split device fingerprint or a session cookie on a login request. No hallucinated
entities, no failed assumption that invalidates the architecture. Everything else
probed clean this pass — which, after four passes and 42 applied fixes, is the
expected shape of diminishing returns.

---

## Next Action

Plan updated. Ready for `/ship-it`.
