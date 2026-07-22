# Plan Review — instagram-auto-login (pass 6)

**Timestamp:** 2026-07-22 22:02:00
**Verdict:** `APPROVE`
**Complexity:** HIGH
**Plan source:** `.claude/plans/current-plan.md`
**Probed assumptions:** 39 (4 new this pass)
**Failed assumptions:** 0
**Applied fixes:** 0

---

## Scope of this pass

Passes 1-5 applied 46 fixes across the credential vault, the login taxonomy, SSE
transport, the nginx layer, DTO null-handling, the device-fingerprint seam and
the plan's own file naming. Pass 5's only finding was in pass 4's output rather
than in the plan.

This pass deliberately targeted the remaining claims that had been *asserted by a
previous pass but never independently verified* — the frontend integration points
that D3's dialog gating and Phase 2's tab restructure depend on, plus the one
framework capability the whole SSE design rests on.

---

## Assumption Register (new this pass)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 36 | `useIsAdmin` exists and is exported from `@/entities/session` | `index.ts:2`, `model/queries.ts:31` | ✅ |
| 37 | The Instagram dialog is opened from a non-admin-reachable path | `features/account-subscription/ui/*.tsx:51` — `if (isInstagramSessionExpired(error)) openInstagramModal(true)` | ✅ — D3's dialog gating is genuinely required, not defensive |
| 38 | `InstagramCookiesForm` takes `{ open, onSuccess }` and owns the prefill fetch | `instagram-cookies-form.tsx:5-12` | ✅ — the Phase 2 tab restructure keeps it intact |
| 39 | `@Sse` ships in the installed Nest | `@nestjs/common` 11.1.24; `decorators/http/sse.decorator.d.ts` present | ✅ |

---

## Findings by Dimension

All twelve dimensions clean this pass.

Per the skill's mandate ("молчи если dimension чистый"), no per-dimension prose is
recorded. What was examined and found unchanged since pass 5: the plan's file
list against the repo tree, the three settled decisions against the routes they
touch, the acceptance criteria against the behaviours they claim to pin, and the
frontend seams above.

---

## Hard Rules Violations

None. `CLAUDE.md` and all five `.claude/rules/*.md` re-checked against the current
plan text:

- **NO FALLBACKS** — the `unknown_response` branch, the required `box`-style
  explicitness on every taxonomy reason, the `WhenPresent()` null guard and the
  lazy-key `CredentialsKeyMissingError` all satisfy it; no silent default remains
  in the plan.
- **Golden Rule** — three vertical slices, tests inside each, no stub/MVP phase.
- **Anti-reinvent** — `WhenPresent()` reused rather than rewritten; `libsodium-wrappers`
  adopted rather than hand-rolling a sealed box.
- **mcp-search** — the plan still carries the instruction to verify package versions
  via Exa + Context7 before installing.
- **git-branch** — a feature branch off `main` is implied by the current workflow;
  no violation in the plan text.

---

## Applied Fixes

None. Zero findings.

---

## Unresolved (carried, unchanged — these are decisions, not defects)

1. Phase 1 shipped alone vs Phases 1+2 together.
2. Recovery visible on the following status poll, not the triggering request.
3. Datacenter IP as the biggest `checkpoint_required` driver.

---

## Verdict Rationale

Four newly probed assumptions, all confirmed; no finding in any dimension and no
hard-rule violation. Notably, assumption 37 turned a previously-asserted
justification into a verified one: the dialog really is opened from a code path a
non-admin reaches, so D3's gating is load-bearing rather than belt-and-braces.

Six passes: 14, 21, 7, 4, 4, 0 fixes. The curve has reached zero. Continuing to
review this document cannot find defects that only running the code will reveal —
the sealed-box output against the real Instagram public key, the SSE stream
through the built nginx image, and Instagram's actual response bodies are all
beyond what static review can reach.

---

## Next Action

Stop reviewing. Run `/ship-it`.
