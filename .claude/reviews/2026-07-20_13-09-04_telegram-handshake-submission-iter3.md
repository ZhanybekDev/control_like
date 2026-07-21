# Plan Review — telegram-handshake-submission (iteration 3)

**Timestamp:** 2026-07-20 13:09:04
**Verdict:** `APPROVE_WITH_CHANGES` (convergence — only nits left)
**Complexity:** HIGH
**Plan source:** .claude/plans/current-plan.md (patched by iter1 + iter2)
**Files touched (по плану):** ~14
**Probed assumptions:** 2 new
**Failed assumptions:** 0
**Applied fixes:** 2 (both minor)

---

## Focus of this pass

Iter1 = architecture (module exports, token-null race, NO FALLBACKS). Iter2 = spec-DI blast radius + column type. This pass targeted **runtime correctness of the frontend polling loop** and **capability/security semantics of the token** — the two areas neither prior pass exercised. No new failed assumptions; the plan's factual base is fully verified.

## Assumption Register (new this pass)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 15 | `@Public()` on the status route actually bypasses auth | app.module.ts:44 global `JwtAuthGuard` (APP_GUARD) + IS_PUBLIC_KEY | OK — confirmed, no finding |
| 16 | grammY `ctx.match` is `''` (falsy) for bare `/start` | grammY command semantics | OK — empty-string falls through to existing branch |

## Findings by Dimension

### D6. Failure Mode — frontend poll terminal condition
- Original TelegramStep text polled "until `pending`". If an admin rejects (or the row otherwise leaves `awaiting_telegram` without passing through a `pending` the client observes), a strict "wait for pending" loop **polls forever / hangs on the spinner**. **Applied:** terminal condition = `status !== 'awaiting_telegram'`; `refetchInterval` returns `false` there; `pending` → success, `rejected`/`approved` → neutral "обработана" message. Low probability, real correctness gap.

### D6/Security. Token as bearer capability
- The token is handed to an unauthenticated browser and grants "attach my Telegram to this submission" to anyone who opens the link. Inherent to the approved design; identity is anchored by IG/PIN/ФИО + mandatory admin approval. **Applied:** documented as accepted-risk so it reads as chosen, not overlooked. No code change — the user approved this flow.

## Critical Findings

### C6. Poll could hang on non-`pending` terminal states
- **Dimension:** 6 — **Where:** frontend TelegramStep — **Problem:** infinite poll / stuck spinner if status becomes `rejected`/`approved` without an observed `pending`. **Recommendation:** terminal = left `awaiting_telegram`. **Applied:** Yes.

## Missing Steps (applied)

- M10. Accepted-risk note on the capability token — added to Edge cases.

## Applied Fixes (summary)

- **[C6]** Poll terminal condition hardened (no infinite poll).
- **[M10]** Capability-token accepted-risk documented.

## Unresolved

- None.

## Verdict Rationale

Three passes have converged. No BLOCKING, no failed assumptions, no hallucinated entities — the entire factual base (files, methods, columns, guards, module graph, throttler, DI) is verified against the code. This pass produced only a low-probability poll-correctness fix and one documentation note. Continuing to review past this point is diminishing returns; the remaining risk is genuinely in implementation execution, which is ship-it's job.

## Next Action

Run /ship-it. Do not re-review again unless the plan itself changes materially — the plan is done.
