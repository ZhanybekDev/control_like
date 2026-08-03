# Code Review — monitoring-remind-comments (iteration 1)

**Timestamp:** 2026-08-03 15:10:40
**Verdict:** `NEEDS_FIX`
**Iteration:** 1 of max 2
**Files reviewed:** 10 (monitoring + telegram + frontend monitoring entity)
**Lines changed:** +464 / -22
**Blocking findings:** 0
**Critical findings:** 2
**Minor findings:** 4
**Hard Rules violations:** 1 (borderline, same category as the fund review)

Scope of this review is the **monitoring** change only. The fund change was reviewed
separately in `code-2026-08-03_14-38-13_fund-manual-notify-iter1.md`.

---

## Files Reviewed

| File | Changes | Callers / context checked |
|---|---|---|
| `backend/src/monitoring/monitoring.service.ts` | +79 / -16 | ✅ `nonCommenterAccounts` used by `getNonCommenters` (bot `/comments`) and `remindNonCommenters` |
| `backend/src/monitoring/monitoring.controller.ts` | +12 | ✅ per-method `@Roles('admin')`, matches siblings |
| `backend/src/monitoring/monitoring.service.spec.ts` | +145 | ✅ mock-leak beforeEach verified against the shared `telegram` mock |
| `backend/src/telegram/telegram-reminder.util.ts` | +10 | ✅ `buildTelegramReminder` untouched; `/notify` unaffected |
| `frontend/src/entities/monitoring/*` (5 files) | +130 | ✅ card rendered by `widgets/monitored-posts`, `readOnly` path preserved |

---

## Findings by Dimension

### D1. Correctness
**C1** — an already-checked post where nobody from the org commented is misreported as
"no data", making the button permanently unusable in its most important case.

### D2. Integration
Clean. `nonCommenterAccounts` is genuinely shared, so `/comments` and the button cannot
drift. Verified the risky assumption behind it: `Account.username` is stored normalized
(`accounts.service.ts:43` `normalizeUsername`, applied on create `:130` and update `:288`;
the public submission path goes through `accounts.create()` at `submissions.service.ts:289`,
so it does not bypass normalization). The `!commenters.has(account.username)` comparison
against lowercased snapshot usernames is therefore correct.

### D3. Performance
Clean. No Instagram call, one `accounts.findAll()`, in-JS set lookup at ~40 accounts.
Verified `comments` is a plain `jsonb` column with `default '[]'` — **not** `select:false` —
so `getOrThrow` loads it and the feature is not silently reading `undefined`. This one
matters because every backend test mocks the repository and would pass either way.

### D4. Error Handling
**C2** — `failed` from the sender is discarded.

### D6. Failure Mode / Blast Radius
See below.

### D9. Reuse / DRY
Clean on the backend (the shared filter is the right call). **M1** on the frontend — the
outcome formatters bypass the slice's existing `lib/format.ts`.

### D10. Security
Clean. `@Roles('admin')` on the new route, consistent with `remind`/`refresh`/`remove`.
No user input reaches a query; the id goes through `ParseIntPipe`.

### D11. Test Coverage
7 new backend cases and 5 new frontend cases cover every outcome branch. **M2** — no case
for partial delivery failure, which is the C2 path.

---

## Critical Findings

### C1. "Checked, and nobody commented" is indistinguishable from "never checked"
- **Dimension:** 1 (Correctness) / 6 (Failure Mode)
- **Severity:** Critical
- **Where:** `backend/src/monitoring/monitoring.service.ts:349-351`
- **Problem:** The empty-snapshot guard uses the comment array as a proxy for "the post has
  never been checked":

  ```ts
  if ((post.comments ?? []).length === 0) {
    return { status: 'snapshot-empty' };
  }
  ```

  But `collectAccountComments` keeps **only comments authored by active accounts**
  (`monitoring.service.ts:519`, `.filter((comment) => active.has(comment.username))`).
  So a post that *has* been checked, where strangers commented but **no colleague did**,
  also stores `comments: []`.

  That is precisely the case the feature exists for — nobody from the org has commented,
  everyone needs a nudge — and the button refuses it. The UI then tells the admin
  «Нет данных о комментариях — сначала нажмите «Обновить»», they refresh, the snapshot is
  still `[]`, and the button refuses again. A permanent dead end with misleading advice.
- **Evidence that a correct discriminator exists:** `runCheck` sets
  `post.lastCheckedAt = new Date()` (`monitoring.service.ts:472`), and `sync()` creates
  posts *without* a like-check, so freshly imported posts genuinely have
  `lastCheckedAt === null`. The guard stays meaningful under the fix.
- **Suggested fix:**
  ```ts
  if (post.lastCheckedAt === null) {
    return { status: 'snapshot-empty' };
  }
  ```
  Add a test: `lastCheckedAt` set + `comments: []` + one active account with a chat →
  expect `sent`, not `snapshot-empty`. Consider renaming the status to `never-checked`,
  since that is what it now means.

### C2. Delivery failures are silently dropped
- **Dimension:** 4 (Error Handling) — also `.claude/rules/no-fallbacks.md`
- **Severity:** Critical
- **Where:** `backend/src/monitoring/monitoring.service.ts:369-378`
- **Problem:** The sender returns `{sent, failed}` (`telegram-sender.ts:12-15`), and 429s
  are counted into `failed` rather than thrown. The new code destructures only `sent`:

  ```ts
  const { sent } = await this.telegram.sendReminders(...)
  return { status: 'sent', recipients: sent, unreachable: nonCommenters.length - reachable.length };
  ```

  With 5 reachable non-commenters and 2 rate-limited, the admin sees
  «Отправлено: 3. Без чата с ботом: 0.» — the 2 undelivered people are unrecoverable from
  the response, and nothing suggests a retry is needed. The count is not a lie, but the
  failure is invisible.
- **Why this is inconsistent, not just imperfect:** the fund button, added in the same
  session, deliberately surfaces this — `NotifyOutcome.failed` renders as
  «Не доставлено сообщений: N». Two broadcast buttons in one product should not disagree
  about whether failed delivery is worth mentioning.
- **Suggested fix:** carry `failed` into the `sent` variant and render it in
  `commentsOutcomeText`, mirroring the fund. Note `remind()` (`:337`) has the same flaw —
  pre-existing, but it is three lines away and worth fixing in the same pass.

---

## Hard Rules Violations

### H1. No research document for the new feature
- **Rule source:** `CLAUDE.md` §0 "Не изобретай велосипед — сначала research"
- **Where:** `.claude/research/` — no `monitoring-remind-comments.md`
- **Violation:** Same category as the fund review's H1, which *was* closed with a written
  doc. Applying the standard consistently means this one is open.
- **Practical impact:** Low. No new dependency, no new integration; the change reuses
  `TelegramSender`, `getNonCommenters`, and the existing card. The grep-the-codebase step
  the rule really asks for did happen — it is what found that the "new post" button
  already existed and prevented building a duplicate. Only the write-up is missing.
- **Suggested fix:** a short `.claude/research/monitoring-remind-comments.md` recording
  that finding, since "the feature already exists" is exactly the kind of result the rule
  is meant to capture.

---

## Minor Findings

- **M1** `frontend/src/entities/monitoring/ui/monitored-post-card.tsx:17-52` —
  `commentsOutcomeText` / `commentsOutcomeIsProblem` are pure formatters declared inside a
  UI component, while the slice already has `entities/monitoring/lib/format.ts` for exactly
  this (`formatCheckedAt`, `formatCount`). Moving them keeps the component to rendering and
  makes them unit-testable without React.
- **M2** No backend test for `sent < reachable.length` (the C2 path). Once `failed` is
  carried through, that case needs an assertion.
- **M3** The card now stacks two full-width buttons plus up to two result lines, and its
  height changes as results appear. There is no e2e spec for monitoring (only
  `calendar`, `fund`, `smoke`), and no browser verification was run, so the layout is
  unverified visually — only asserted through jsdom.
- **M4** `remindNonCommenters` has no rate limit and no "already reminded" concept, so an
  admin can nudge the same non-commenters repeatedly. Consistent with the fund button's
  accepted design (repeatable by intent), recorded here only so it is a decision on the
  record rather than an oversight.

---

## Blast Radius Analysis

Confined to the monitoring slice and the Telegram sender it already used. The new endpoint
is additive — `remind`, `/notify`, and `/comments` all keep their previous behaviour, and
`buildTelegramReminder` was not modified. The one shared edit is `nonCommenterAccounts`,
which `getNonCommenters` now delegates to; its logic is byte-equivalent to what was
inlined, and the `/comments` bot output is covered by four existing tests that still pass.
Worst case in production is a broadcast that under-sends (C1 refuses when it should send;
C2 hides partial failure) — never an over-send to people who already commented.

---

## Verdict Rationale

C1 makes the feature unusable in its primary scenario and gives the admin advice that
cannot work, and it is invisible to the test suite because every backend test mocks the
repository. C2 is a smaller loss but contradicts the sibling feature shipped an hour
earlier. Nothing blocking: security, integration, and the shared-filter design are sound,
and the two riskiest assumptions (jsonb `select`, username normalization) were verified
against the source rather than assumed.

---

## Next Action

**NEEDS_FIX** → ship-it iteration 2: fix C1 (`lastCheckedAt` discriminator + test) and C2
(carry `failed` through, render it, cover with a test). M1/M2 fold naturally into the same
pass; M3/M4 are the user's call.

---

## Resolution (applied 2026-08-03 15:16, same session)

| # | Status | What was done |
|---|---|---|
| **C1** | ✅ fixed | Guard now keys on `post.lastCheckedAt === null` (`monitoring.service.ts:352`), not on an empty comment array. Status renamed `snapshot-empty` → **`never-checked`**, since that is what it actually means; UI text became «Пост ещё не проверялся — сначала нажмите «Обновить»». New test `should_remind_everyone_when_a_checked_post_has_no_colleague_comments` pins the exact case that was broken: `lastCheckedAt` set + `comments: []` → `sent`, not a refusal. |
| **C2** | ✅ fixed | `failed` is destructured from the sender and carried into the `sent` variant (`monitoring.service.ts:373-384`). Rendered as «не доставлено: N», and `isCommentsOutcomeProblem` now treats it as a problem. Backend test `should_report_undelivered_messages` + frontend test `reports undelivered comment reminders`. |
| **H1** | ✅ fixed | `.claude/research/monitoring-remind-comments.md` written. It records the finding that actually mattered — the "new post" button already existed — which is precisely the outcome the research rule exists to capture, even though the ready-made solution was in this repo rather than in npm. |
| **M1** | ✅ fixed | Formatters moved out of the component into the slice's `lib/format.ts` as `formatCommentsOutcome` / `isCommentsOutcomeProblem`, alongside `formatCheckedAt` / `formatCount`. The `sent` line is now composed from parts, so failures and unreachable people can appear together instead of one hiding the other. |
| **M2** | ✅ fixed | Partial-delivery covered on both sides (see C2). |
| **M3** | ⏸ deferred | Card layout still unverified in a real browser; there is no e2e spec for monitoring. |
| **M4** | ⏸ deferred | No rate limit on repeat nudges — consistent with the fund button's accepted design. |

**`remind()` — fixed too, on the user's explicit instruction (15:19).** It shared the
dropped-`failed` flaw. `RemindResult` gained a `failed` field on both sides, the card renders
«Отправлено: 3, не доставлено: 2.» in destructive colour via a new `formatRemindResult`, and
two tests were added (`should_report_undelivered_reminders`, `reports undelivered post
reminders`). Scope was safe to widen: grep confirmed the only consumer is the controller —
the `/notify` bot command does not call `MonitoringService.remind()`.

**Gates after fix:** backend 37 suites / **441** tests ✅ · frontend 48 files / **234** tests ✅ ·
lint 0 errors both sides · build ✅ both sides · route verified live (401 guarded).

**Post-fix verdict:** `APPROVE` — both Criticals closed with tests that would have caught them,
Hard Rules item closed, deferred items are recorded decisions.
