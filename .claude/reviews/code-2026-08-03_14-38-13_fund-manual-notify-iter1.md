# Code Review — fund-manual-notify (iteration 1)

**Timestamp:** 2026-08-03 14:38:13
**Verdict:** `NEEDS_FIX`
**Iteration:** 1 of max 2
**Files reviewed:** 9 code files (+2 docs)
**Lines changed:** +452 / -90 (including MEMORY.md / STRUCTURE.md)
**Blocking findings:** 0
**Critical findings:** 1
**Minor findings:** 5
**Hard Rules violations:** 1 (borderline, low practical impact)

---

## Scope

Manual "send notification" trigger for the birthday-fund collection, plus a change of
recipient semantics: notifications now go only to employees who have not yet paid for
the period.

| File | Changes | Callers / context checked |
|---|---|---|
| `backend/src/fund/fund-collection.service.ts` | +76 / -20 | ✅ only 2 callers of `notifyForPeriod` (cron + new endpoint), verified by grep |
| `backend/src/fund/fund.controller.ts` | +14 | ✅ class-level `@UseGuards(RolesGuard) @Roles('admin')` inherited by new route |
| `backend/src/fund/fund-collection.service.spec.ts` | +232 / -80 | ✅ rewritten around new outcome type |
| `frontend/src/entities/fund/*` (4 files) | +36 / -8 | ✅ `apiPost` signature verified in `shared/api/client.ts:99` |
| `frontend/src/features/manage-fund-settings/ui/fund-settings-editor.tsx` | +80 / -8 | ✅ rendered by `widgets/fund-status/fund-panel.tsx:135` → `monitoring-page.tsx` |
| `frontend/src/features/.../fund-settings-editor.test.tsx` | +100 | — |

---

## Findings by Dimension

### D1. Correctness
**C1 below** — the send button ignores unsaved draft state, so the amount on screen can
differ from the amount actually sent.

### D2. Integration
Clean. `notifyForPeriod`'s return type changed from `{sent, failed}` to `NotifyOutcome`;
grep confirms exactly two callers, both updated. No cycle introduced by
`FundCollectionService → FundContributionsService` (the latter imports only the entity;
`FundReceiptsService` imports `periodOf` as a module-level function, not the class).

### D3. Performance
Clean. Concern investigated and dismissed: `unpaidRecipients` calls `listForPeriod`,
which does `find({where:{period}})` on `fund_contribution` — but `receipt` is
`@Column({type:'bytea', select: false})` (`fund-contribution.entity.ts:35`), so receipt
bytes are **not** loaded. At ~40 accounts the in-JS filter is irrelevant.

### D4. Error Handling
Clean, and improved. Replacing `{sent: 0, failed: 0}` with a discriminated
`NotifyOutcome` removes three indistinguishable silent-zero paths — this moves the code
*toward* NO FALLBACKS, not away from it.

### D5. Dead Code / Bloat
**M2** — `outcomeText`'s `not-configured` branch is effectively unreachable from the UI
(the button is disabled in exactly that state); it survives only as a race guard.
Acceptable, but it is untested code.

### D6. Failure Mode / Blast Radius
See Blast Radius section.

### D10. Security
Clean. New route inherits admin-only. CSRF is mitigated by the existing
`sameSite: 'lax'` cookie (`auth.controller.ts:69`) — a cross-site POST does not carry
the session cookie. No secrets, no injection surface, no user input reaches the query.

### D11. Test Coverage
**M4, M5** — see Minor. The unpaid filter, all four outcomes, and both cron paths are
covered (backend 431 tests green, frontend 224 green), but Playwright e2e was not re-run
and two frontend outcome branches are unexercised.

---

## Critical Findings

### C1. Send uses the saved amount while the field shows an unsaved draft
- **Dimension:** 1 (Correctness) / 12 (Maintainability)
- **Severity:** Critical
- **Where:** `frontend/src/features/manage-fund-settings/ui/fund-settings-editor.tsx:58-64, 185-188`
- **Problem:** The amount input is draft-owned once touched (`amount = draft ?? setting.amount`),
  but the send button is gated only on the *saved* setting:

  ```tsx
  const amount = draft ?? (setting ? String(setting.amount) : '')   // :58
  const canNotify = setting !== null && setting.hasQr               // :64
  ...
  disabled={!canNotify || busy}                                     // :188
  ```

  An admin who types `500` over the saved `300` and clicks «Отправить рассылку»
  *without* clicking «Сохранить» sends the collection notice quoting **300 сом**, while
  the screen reads 500. Nothing warns them. The messages are already delivered to every
  unpaid employee by the time the divergence could be noticed, and the button is
  deliberately repeatable, so the recovery path is a second blast with the corrected
  amount.
- **Why it matters:** This is a money figure sent to the whole organization, and the
  failure is silent and plausible — editing the amount and announcing it is precisely
  the workflow the two controls sit next to each other for.
- **Suggested fix:** Treat unsaved edits as blocking for send:
  ```tsx
  const amountDirty = draft !== null && draft !== String(setting?.amount ?? '')
  const canNotify = setting !== null && setting.hasQr && !amountDirty
  ```
  with the `title` explaining «Сначала сохраните сумму». Add a test: type a new amount,
  do not save, assert the send button is disabled.

---

## Hard Rules Violations

### H1. No research document for a new feature
- **Rule source:** `CLAUDE.md` §0 "Не изобретай велосипед — сначала research" + `.claude/rules/self-review.md` §0
- **Where:** `.claude/research/` — no `fund-manual-notify.md`
- **Violation:** The rule lists "Новых фич с UI / бизнес-логикой" as research-mandatory
  and its skip-list does not cover this case. No research file was written.
- **Practical impact:** Low, and worth saying plainly. The stated *purpose* of the rule
  is to avoid hand-rolling what a maintained library already solves. This change adds no
  dependency, no integration, and no new pattern — it extends an existing service and
  adds one endpoint on the existing stack. The rule's letter was broken; its intent was
  not engaged.
- **Suggested fix:** Either write a short `.claude/research/fund-manual-notify.md`
  recording "no external solution applicable, extends existing FundCollectionService",
  or amend the rule's skip-list to cover features that add no new technology.

---

## Minor Findings

- **M1** `fund-settings-editor.tsx:76-85` — the confirm dialog does not say **how many
  people** will be messaged. The admin confirms a blast blind; the API does not expose a
  recipient count, so this would need a new field. Given the design consciously accepted
  repeatability, it is the one guardrail that is missing.
- **M2** `fund-settings-editor.tsx:27-28` — `not-configured` branch is unreachable from
  the UI and untested; `telegram-disabled` **is** reachable (amount + QR set, empty
  `TELEGRAM_BOT_TOKEN` — exactly the documented local setup) and is also untested.
- **M3** `fund-settings-editor.tsx:196-207` — `notify.data` is never reset. After a send,
  the result line («Отправлено. Получателей: 1.») stays on screen while the admin goes on
  to change the amount or replace the QR, describing a state that no longer holds.
  Suggest `notify.reset()` in `onPickFile` / on successful save.
- **M4** Playwright `e2e/fund.spec.ts` was not re-run. Inspection says it should still
  pass — it asserts on tile text and the two list headings, never on editor buttons, and
  its catch-all `route.fulfill({json: []})` (`fund.spec.ts:90`) absorbs an unstubbed
  `/fund/notify` — but this is reasoned, not observed.
- **M5** `fund-collection.service.ts:90-98` — `nobody-to-notify` still stamps the period
  marker. Pre-existing behaviour, but the unpaid filter **widens** when it triggers: it
  now fires when everyone has paid, not only when nobody has a Telegram chat. Narrow
  residual risk: if every linked employee has already paid for a period at the moment the
  cron fires, the month is marked announced and employees who link Telegram later that
  month get nothing. Rare (requires prepayment before 09:30 on the 1st) but no longer
  impossible.

---

## Blast Radius Analysis

Contained to the fund module. The recipient-semantics change touches the daily cron, so a
defect here is silent (nobody notices a notification that never arrived) rather than loud.
The unpaid filter can only ever *reduce* the recipient set, so the worst cron regression is
an under-send, never a duplicate blast at 09:30. The manual endpoint is admin-only and
guarded by class-level `@Roles('admin')`; the C1 defect is bounded to a wrong *amount* in
an announcement, not to data corruption or an auth hole — no persisted state is written by
a send except the period marker.

---

## Verdict Rationale

One Critical: a silent divergence between the amount shown and the amount sent, in a
money-facing broadcast, reachable through the normal edit-then-announce workflow. Nothing
blocking — architecture, integration, security, and error handling are sound, and the
`NotifyOutcome` refactor genuinely improves the module. The Hard Rules item is a
letter-not-intent miss and does not by itself justify another iteration.

---

## Next Action

**NEEDS_FIX** → ship-it iteration 2: fix C1 (gate send on unsaved draft + test). M2/M3 are
cheap enough to fold into the same pass; M1, M4, M5 are the user's call.

---

## Resolution (applied 2026-08-03 14:42, same session)

| # | Status | What was done |
|---|---|---|
| **C1** | ✅ fixed | `amountDirty` gates the send button (`fund-settings-editor.tsx:71-73`). Comparison is **numeric**, not string — a retyped `0500` is the same saved amount, and a string compare would have locked the button forever. Tooltip explains «Сначала сохраните изменённую сумму». Two tests added: unsaved edit → disabled; `0500` over `500` → still enabled. |
| **H1** | ✅ fixed | `.claude/research/fund-manual-notify.md` written — grep table of what already existed in the codebase, plus the one real decision (where the period-marker check lives) with its rejected alternatives. |
| **M2** | ✅ fixed | Test added for the `telegram-disabled` branch (reachable locally with an empty `TELEGRAM_BOT_TOKEN`). `not-configured` left untested — genuinely unreachable while the button is gated on `hasQr`. |
| **M3** | ✅ fixed | `notify.reset()` on save, on QR upload, and on QR removal, so a stale «Отправлено» line cannot outlive the state it describes. Test asserts the result disappears after a QR replace. |
| **M4** | ✅ closed | `npx playwright test e2e/fund.spec.ts` → **3 passed**. The earlier reasoning was correct, but it is now observed rather than inferred. |
| **M1** | ⏸ deferred | Recipient count in the confirm dialog needs a new API field. User's call. |
| **M5** | ⏸ deferred | `nobody-to-notify` stamping the period marker is pre-existing behaviour; the residual window is narrow (all linked employees prepaid before 09:30 on the 1st). User's call. |

**Gates after fix:** backend 37 suites / 431 tests ✅ · frontend 48 files / **228** tests ✅ (+4) · e2e 3 ✅ · lint 0 errors both sides · build ✅ both sides.

**Post-fix verdict:** `APPROVE` — the Critical is closed with regression tests, the Hard Rules item is closed, and the two deferred Minors are documented decisions rather than oversights.
