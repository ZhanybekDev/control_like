# Code Review — instagram-auto-login (iteration 1)

**Timestamp:** 2026-07-22 22:40:00
**Verdict:** `NEEDS_FIX`
**Iteration:** 1 of max 2
**Files reviewed:** 24 (commits `12cc49e`, `e2c09b4`, `0b13ab0`; diff `ad91186..HEAD`)
**Lines changed:** +3710 / -34
**Blocking findings:** 0
**Critical findings:** 4
**Minor findings:** 4
**Hard Rules violations:** 1

---

## Files Reviewed

| File | Changes | Imports checked |
|---|---|---|
| `backend/src/instagram/instagram-login.service.ts` | +643 | ✅ controller + module |
| `backend/src/instagram/instagram-login.types.ts` | +78 | ✅ service, controller, frontend mirror |
| `backend/src/instagram/instagram-password.ts` | +74 | ✅ login service, spec |
| `backend/src/instagram/credential-cipher.ts` | +130 | ✅ credentials service; `isConfigured` grepped repo-wide |
| `backend/src/instagram/instagram-credentials.service.ts` | +95 | ✅ controller, login service |
| `backend/src/instagram/instagram.controller.ts` | +130 / -9 | ✅ read whole file |
| `backend/src/instagram/instagram.service.ts` | +19 / -8 | ✅ constants extraction, both header builders |
| `backend/src/instagram/device.constants.ts` | +21 | ✅ two consumers |
| `frontend/.../instagram-login-panel.tsx` | +156 | ✅ dialog |
| `frontend/.../instagram-credentials-form.tsx` | +231 | ✅ dialog |
| `frontend/nginx.conf` | +18 | ✅ validated syntax separately |

---

## Findings by Dimension

### D1. Correctness — C1, C2

### D2. Integration — C3

### D6. Failure Mode / Blast Radius — C1

### D5. Dead Code — M1, M2

### D11. Test Coverage — C4

### D12. Maintainability — C2 (comment describes behaviour that does not exist), M3

---

## Critical Findings

### C1. The attempt deadline releases the slot but never cancels the work

- **Dimension:** 1, 6
- **Severity:** Critical
- **Where:** `backend/src/instagram/instagram-login.service.ts:164-192`
- **Problem:** the 60s deadline marks the attempt failed, completes the stream and sets
  `running = false` — but `execute()` keeps going. Nothing aborts the in-flight fetches.
- **Evidence:**
  ```ts
  const deadline = setTimeout(() => {
    this.fail(attempt, 'verify', new InstagramLoginError('network', 'таймаут'));
    attempt.subject.complete();
    this.running = false;          // slot released, execute() still running
  }, LOGIN_ATTEMPT_TIMEOUT_MS);
  ```
- **Failure scenario:** each request carries its own 15s timeout, and the flow makes four
  sequential ones (shared_data → login → two_factor → verify), so 60s is reachable without
  anything pathological. Then:
  1. Attempt A trips the deadline; slot released; `consecutiveFailures += 1`.
  2. Admin presses «Войти»; attempt B runs, harvests a fresh session, verifies ok.
  3. A's `execute()` finally reaches its own harvest and calls
     `updateCookieValues(A)` — **overwriting B's working session with A's stale cookies**.
  4. A's `finally` then sets `running = false` while B may still be in flight, so a third
     attempt can start concurrently — the single-flight guarantee is gone.
  The feature exists to keep the session alive; this path can kill a healthy one.
- **Secondary:** `fail()` runs twice for the same attempt (deadline, then the real error),
  so `consecutiveFailures` double-counts and the 3-strike ceiling trips after 2 real failures.
- **Suggested fix:** give the attempt an `AbortController`, pass its signal to every fetch
  (combined with the per-request timeout), abort it in the deadline handler, and guard
  `execute()`'s post-abort work — including `updateCookieValues` — behind an
  "is this still the current attempt" check. Make `fail()` idempotent per attempt.

### C2. The panel never subscribes unless this browser started the attempt

- **Dimension:** 1, 12
- **Severity:** Critical
- **Where:** `frontend/src/features/instagram-connection/ui/instagram-login-panel.tsx:41-47, 55-57, 106`
- **Problem:** `subscribe()` is called from exactly one place — inside `start()`, after the POST.
  The mount effect only registers cleanup. So a modal opened while an attempt is already running
  shows an idle panel and no checklist.
- **Evidence:** the component's own doc comment claims the opposite:
  ```
  * A panel opened without starting an attempt (reopened modal, page reload
  * mid-login) adopts the first attemptId it sees and follows that one.
  ```
  and the adoption branch (`if (attemptRef.current === null) attemptRef.current = event.attemptId`)
  is unreachable for that purpose, because no subscription exists in that state.
- **Impact:** the plan's acceptance criterion *"Reopening the modal mid-attempt replays recorded
  steps, then continues live"* is not met, and the comment actively misleads the next reader.
  The backend side (recorded replay + synchronous `concat`) was built specifically to support this
  and is currently unused.
- **Suggested fix:** subscribe on mount (or when the dialog opens), not only on button press;
  keep the adoption branch, which then does what it says.

### C3. Phase 3's trigger cannot fire in production

- **Dimension:** 2
- **Severity:** Critical
- **Where:** `backend/src/instagram/instagram.controller.ts:50-72` (trigger),
  `backend/src/instagram/instagram.service.ts:200-247` (`checkConnection`)
- **Problem:** the automatic re-login is gated on `status.status === 'expired'`, but
  `checkConnection()` probes `/api/v1/users/{ds_user_id}/info/`, which returns public profile
  data. Verified twice: writing a junk session through `PATCH /instagram/cookies` still yields
  `{"status":"ok","username":"ssi.gp.bot"}`, and a direct curl to Instagram with
  `sessionid=dead-session` returns **HTTP 200 with the username**.
- **Impact:** the entire self-healing phase is inert — cooldown, failure ceiling, sticky
  checkpoint block and persistence are all correct and tested, and nothing can start them.
  The dashboard indicator is also unreliable, independently of this feature.
- **Pre-existing:** the weak probe predates this work; what is new is shipping a feature whose
  only trigger depends on it. Already recorded in `MEMORY.md`.
- **Suggested fix:** probe an endpoint that genuinely requires a session
  (`/api/v1/accounts/current_user/`) and treat a missing `logged_in_user` as expired — but
  `checkConnection()` also backs like-checks and monitoring, so the change needs its own
  verification pass rather than being folded in silently.

### C4. No test covers the controller wiring

- **Dimension:** 11
- **Severity:** Critical
- **Where:** `backend/src/instagram/` — no `instagram.controller.spec.ts`
- **Problem:** every behaviour introduced in Phase 3 lives in the controller and none of it is
  tested: that `GET /status` fires `attemptAutomatic()` **without awaiting** (the entire rationale
  for the non-blocking design), that the rejection is caught and logged rather than becoming an
  unhandled rejection, that `POST /login` returns 409 while one runs, and that a manual login calls
  `resetGuards()` first.
- **Evidence:** service-level guard tests exist and pass; the wiring that invokes them does not
  appear in any spec. Live curl covered 409 and the 403s, but nothing regression-guards them.
- **Suggested fix:** a controller spec with a mocked `InstagramLoginService` asserting: status
  resolves without waiting on a never-settling attempt promise; a rejecting attempt produces a
  logged error and no unhandled rejection; 409 on concurrent start; `resetGuards` called before
  `start` on the manual path.

---

## Hard Rules Violations

### H1. Silent default for a missing CSRF token — `.claude/rules/no-fallbacks.md`

- **Rule source:** `.claude/rules/no-fallbacks.md` — "Есть ли хоть один `if not x: x = "..."`?"
- **Where:** `backend/src/instagram/instagram-login.service.ts` — `headers()`,
  `'X-CSRFToken': jar.get('csrftoken') ?? ''`
- **Violation:** if the `device` step returned no `csrftoken` cookie, the login proceeds with an
  empty CSRF header instead of failing. Instagram answers 403, which the response reader maps to
  `unknown_response` with a status code — a confusing symptom for a knowable cause. The step
  already validates the encryption key and could validate this in the same place.
- **Suggested fix:** assert the token after the `device` step and fail with `device_failed`
  naming the missing cookie; keep the header non-optional afterwards.

---

## Minor Findings

- **M1** `backend/src/instagram/credential-cipher.ts:107` — `isConfigured()` has no caller
  anywhere in the repo (grepped; the other hits are Telegram's unrelated method). It is covered by
  two spec cases, which makes it look alive. Either wire it into the credentials route to report
  "not configured" without provoking an exception, or delete it with its tests.
- **M2** `backend/src/instagram/instagram-login.types.ts:1` — `LOGIN_STEPS` is exported but only
  consumed in the same file to derive `LoginStep`; the frontend keeps its own copy. Not wrong, but
  the duplication between the two lists is unguarded — a step added on one side will not fail
  anything on the other.
- **M3** `backend/src/instagram/instagram-login.service.ts:117-119` — `start()` throws
  `InstagramLoginError('unknown_response', 'вход уже выполняется')`. `unknown_response` means
  "Instagram sent something we do not recognise"; reusing it for a local concurrency refusal
  muddies the taxonomy the rest of this work is careful about. The controller checks `isRunning()`
  first so the path is normally unreachable, which is also why it will not be noticed if it ever is.
- **M4** `frontend/.../instagram-login-panel.tsx` — the checkpoint hint is matched by substring
  (`error.includes('подтверждения входа')`) although the event already carries
  `reason: 'checkpoint'`. Rewording the Russian message silently breaks the hint.

---

## Blast Radius Analysis

`InstagramService` is imported by five feature modules (accounts, likes, monitoring, scraper,
submissions), and this work changed its constants and made `GET /cookies` admin-only. The constant
extraction is behaviour-preserving (verified: no literal survives in either header builder). The
admin gating is a deliberate break, covered by the dialog change.

C1 is the dangerous one: it writes to the shared cookie settings, so a stale attempt can degrade
the single Instagram session every one of those five modules depends on. C3 means the feature is
currently inert rather than harmful. Nothing else reaches outside the Instagram module.

---

## Verdict Rationale

Four Critical findings and one Hard Rules violation, no BLOCKING. The cryptography, the response
taxonomy, the transport details and the credential handling are sound and were verified against
real Instagram end to end. What is missing is lifecycle discipline around the deadline (C1), a
frontend subscription that matches its own documentation (C2), a trigger that can actually fire
(C3), and tests for the layer where Phase 3 lives (C4).

---

## Next Action

**NEEDS_FIX** → ship-it iteration 2 with C1, C2, C4 and H1 as the work list.

C3 needs a human decision first: changing `checkConnection()`'s probe affects like-checks and
monitoring, and a probe that starts returning false `expired` would begin triggering logins on its
own. Recommend treating it as its own planned change rather than folding it into this iteration.
