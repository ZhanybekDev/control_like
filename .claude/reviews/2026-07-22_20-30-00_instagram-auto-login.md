# Plan Review — instagram-auto-login

**Timestamp:** 2026-07-22 20:30:00
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** HIGH
**Plan source:** `.claude/plans/current-plan.md`
**Files touched (по плану):** ~18
**Probed assumptions:** 15
**Failed / corrected assumptions:** 3
**Applied fixes:** 14

---

## Assumption Register

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | `updateCookieValues()` / `checkConnection()` exist, unchanged seam | `instagram.service.ts:168-247` | ✅ |
| 2 | `app_setting` = arbitrary key/value, no migration | `app-setting.entity.ts` (PrimaryColumn key, text value) | ✅ |
| 3 | JWT in httpOnly cookie → `EventSource` authenticates | `jwt.strategy.ts` cookieExtractor | ✅ |
| 4 | `tweetnacl` / `otplib` absent | `backend/package.json` | ✅ |
| 5 | No crypto-at-rest helper to reuse | `grep createCipheriv\|scryptSync` → only `randomBytes` in submissions | ✅ |
| 6 | No Tabs, `radix-ui` installed | `ls shared/ui`, `radix-ui@^1.4.3` | ✅ |
| 7 | No SSE anywhere | `grep @Sse\|EventSource` → 0 hits | ✅ |
| 8 | `INSTAGRAM_CRED_KEY` absent from env template | `backend/.env.example` | ✅ |
| 9 | Dialog mounts `InstagramCookiesEditor` | `instagram-connection-dialog.tsx:24` mounts **`InstagramCookiesForm`** | ❌ corrected |
| 10 | `backend/.env.example` is the file to update | compose reads the **root** `.env`; `deploy.sh` never writes it | ❌ corrected |
| 11 | `Headers.getSetCookie()` available | Node v22.19.0 | ✅ |
| 12 | `rxjs` present for `@Sse` | `rxjs@^7.8.1` | ✅ |
| 13 | Global JwtAuthGuard + ThrottlerGuard(120/min) | `app.module.ts:44-49` | ✅ |
| 14 | `GET /instagram/status` is admin-gated | **No `@Roles`** — open to any authenticated user | ❌ corrected (flagged) |
| 15 | Global ValidationPipe whitelist/forbidNonWhitelisted | `main.ts:12-18` | ✅ |

No hallucinated file, class, table or column. Nothing rose to BLOCK.

---

## Findings by Dimension

### D1. Domain Model Audit
- **F1.** Plan puts `InstagramCookiesEditor` in the «Вручную» tab. The dialog actually mounts `InstagramCookiesForm`, the wrapper that fetches cookies and feeds `initial` to the editor. Mounting the editor directly would break — it has a required `initial` prop. *Applied.*
- **F2.** `SettingsService` has no `delete()`; "empty string clears it" therefore stores `''`, and `''` must be normalised to "absent" in both `getStatus()` and `getSecrets()`. The plan never said so, so an empty password could have been sent to Instagram. *Applied.*

### D2. Cross-Component Pipeline
- **F3 (Critical).** `fetch` keeps **no cookie jar**. The plan describes `GET /data/shared_data/` then `POST …/login/ajax/` without saying how `csrftoken` travels between them, and never mentions the `X-CSRFToken` header — which the existing `webHeaders()` sends on every other call. Without it Instagram answers 403 and the flow would misclassify it. *Applied: explicit in-attempt cookie jar + `X-CSRFToken` + the header set the service already uses.*
- **F4 (Critical).** "Parse `Set-Cookie` into the eight known fields" — with undici, `headers.get('set-cookie')` returns all cookies folded into one comma-joined string. Only `headers.getSetCookie()` returns them as an array. Silent data corruption of the harvested session. *Applied.*
- **F5.** The plan does not say the login request omits the dead `sessionid` / `ds_user_id`. Sending an expired session on a login POST is a known checkpoint trigger and contradicts the design's device-stability argument. *Applied.*

### D3. Cost / Resource Profile
- **F6.** No timeouts specified for the login fetches, and no overall attempt deadline. Since Phase 3 makes `GET /status` **await** the attempt, one hung socket pins the single attempt slot and blocks every status poll behind it. *Applied: 15 s per fetch (matching the service) + `LOGIN_ATTEMPT_TIMEOUT_MS = 60_000` releasing the slot.*

### D6. Failure Mode Analysis — the heaviest cluster
- **F7 (Critical, NO FALLBACKS).** The taxonomy has no catch-all. Any response not matching a listed branch falls into `authenticated: false` → «Неверный пароль». That is a silent mis-degradation with a real cost: the admin goes and changes a password that was never wrong. *Applied: `unknown_response` reason carrying the HTTP status.*
- **F8 (Critical).** Instagram's most common throttle is **HTTP 200** with `{"message": "Please wait a few minutes before you try again.", "status": "fail"}` — not 429. The plan only handles 429, so the real-world rate limit would read as a bad password. *Applied: both routes map to `rate_limited`.*
- **F9.** Branch order bug. Instagram returns `{"user": false, "authenticated": false}` for an unknown username. The plan lists `authenticated: false` before `user: false`, so every unknown user would report «Неверный пароль». *Applied: `user === false` checked first.*
- **F10.** Missing reasons for whole steps: `device_failed` (shared_data unreachable / no `encryption` block — the contract-change signal the Risks section itself anticipates), `two_factor_failed` (Instagram rejects the generated code — clock skew or stale seed; currently would land on bad-password), `harvest_failed` (200 + `authenticated: true` but no `sessionid` in `Set-Cookie`), `credentials_unreadable` (key rotated / ciphertext corrupt — must not read as "no credentials", the two need different admin actions). *Applied.*
- **F11 (Critical).** Guard state (`lastAttemptAt`, `consecutiveFailures`, `checkpointBlocked`) is in-memory only. `restart: unless-stopped` in compose means a crash-looping or redeployed backend resets the checkpoint block and the failure ceiling on every boot — and resumes hammering a checkpointed account, which is precisely the escalation path to a ban that the ceiling exists to prevent. *Applied: persist in `app_setting`, reload on boot.*
- **F12 (Critical, deployment blast radius).** `INSTAGRAM_CRED_KEY` via `getOrThrow` at construction + `deploy.sh` rsyncs code but **never touches the server `.env`** + compose reads the **root** `.env` (the plan only edits `backend/.env.example`). Deploying Phase 1 as written crash-loops the production backend until someone SSHs in. *Applied: both `.env.example` files, plus an explicit "add the key, then deploy" rollout note at the top of the plan.*

### D2/D6. Concurrency — the SSE + attempt-slot cluster
- **F13 (Critical).** "Holds the single in-memory attempt" with a 409 on `POST /login` is not a lock. Phase 3's `attemptAutomatic()` is reached from `GET /status`, which several dashboard tabs poll concurrently; if `running` is set or `lastAttemptAt` stamped after an `await`, two polls both pass the cooldown check and two logins run against one Instagram account. *Applied: one slot shared by manual and automatic paths, claimed synchronously before the first `await`, cooldown stamped at start; a concurrent automatic caller awaits the in-flight promise; a manual `POST` during an automatic attempt gets 409 with a message that says so.*
- **F14 (Critical).** SSE subject lifecycle is unspecified. Three concrete failures: (a) a plain `Subject` gives a late subscriber nothing, so "replays recorded steps then continues live" needs `concat(of(...recorded), subject)` built **synchronously** in the handler or events slip through the gap; (b) the subject must **complete** on the terminal event, and a new one must be created per attempt, otherwise a finished attempt leaves the connection hanging forever; (c) when Nest closes a completed SSE stream the browser's `EventSource` **auto-reconnects** by spec — the panel must call `close()` on the terminal event or it reopens the endpoint in a loop. *Applied, all three.*

### D7. Code Health Impact
- Clean. New code lands in new files; `instagram.service.ts` (889 lines, already the heaviest file) gains only the one guarded call in the controller. Good call by the plan.

### D9 / D12. Existing Implementation, Build vs Adopt
- Clean. Research checked the Node ecosystem (`instagram-private-api` unmaintained since Aug 2024), rejected Playwright on size, and correctly identified that only the sealed box (`tweetnacl`) and TOTP (`otplib`) are not covered by Node's `crypto`. `rxjs` and `radix-ui` are already present — no gratuitous dependencies.

### D11. Output Verification
- **F15.** Acceptance criterion "no route or log emits the password or seed" had no mechanism behind it. *Applied: an explicit secret-handling rule (never log the DTO, decrypted secrets, login request body or raw response body) plus a test that spies on the Nest `Logger` and asserts it is never called with the secret.*
- **F16.** Frontend test would fail on arrival: jsdom has no `EventSource`. *Applied: the strategy now says to stub it on `globalThis`.*
- **F17.** No validation of the TOTP seed shape, so a mistyped base32 seed fails deep inside a login attempt instead of at save time. *Applied: `@Matches` on the DTO.*

---

## Hard Rules Violations

### H1. NO FALLBACKS — unrecognised response silently mapped to an existing reason
- **Rule:** `.claude/rules/no-fallbacks.md` — "Не подставляй дефолты молча", "Падай явно с понятной ошибкой".
- **Where:** Phase 2, response-branch list.
- **Fix applied:** `unknown_response` branch with the HTTP status; explicit statement that no branch falls through to another reason.

### H2. NO FALLBACKS — empty string treated as a value
- **Rule:** same; `if not x: x = "..."` self-check.
- **Where:** Phase 1, "empty string clears it".
- **Fix applied:** `''` normalised to absent in `getStatus()` and `getSecrets()`; the login fails with `no_credentials` rather than posting an empty password.

### H3. NO FALLBACKS — decrypt failure collapsing into "not configured"
- **Rule:** same.
- **Fix applied:** `CredentialsUnreadableError` + the `credentials_unreadable` reason.

### H4. Error handling — swallowed exception on the status route
- **Rule:** `.claude/rules/code-quality.md` §5 "Не глуши".
- **Where:** Phase 3, "a failed automatic attempt becomes the status `message`".
- **Fix applied:** the `try/catch` must log at `error` level with the reason before converting it to a message. The conversion itself stays — `checkConnection()`'s never-throws contract is a documented design decision, which the rule explicitly permits.

### Golden Rule / estimation
- Clean. Estimates are in hours (1 + 2.5 + 0.75 ≈ the stated 4-5 h), phases are vertical slices, tests live inside each phase, no stub→real or MVP→polish pattern. No human-scale language anywhere.

---

## BLOCKING Findings

None. Every entity referenced by the plan exists with the claimed shape; the three inaccuracies were corrections, not hallucinations, and each was patchable in place.

---

## Applied Fixes (summary)

- **[H1]** `unknown_response` reason + "no branch falls through" rule.
- **[H2]** `''` = absent across status and secrets.
- **[H3]** `credentials_unreadable` reason and `CredentialsUnreadableError`.
- **[H4]** Auto-attempt failure logged at `error` level before becoming a status message.
- **[F3/F5]** Explicit cookie jar, `X-CSRFToken`, and "do not send `sessionid` on the login POST".
- **[F4]** `headers.getSetCookie()` mandated over `.get('set-cookie')`.
- **[F6]** 15 s per-request timeout + 60 s attempt deadline that releases the slot.
- **[F8]** 200-body "wait a few minutes" mapped to `rate_limited` alongside 429.
- **[F9]** `user === false` evaluated before `authenticated === false`.
- **[F10]** `device_failed`, `two_factor_failed`, `harvest_failed` added to the taxonomy.
- **[F11]** Guard state persisted in `app_setting` and reloaded on boot.
- **[F12]** Root `.env.example` added; rollout note "key into the server `.env` before `deploy.sh`".
- **[F13]** Single attempt slot shared by manual + automatic, claimed synchronously, cooldown stamped at start.
- **[F14]** SSE: fresh subject per attempt, synchronous `concat(of(...recorded), subject)`, completion on terminal event, client-side `close()`.
- **[F1]** Manual tab mounts `InstagramCookiesForm`.
- **[F15/F16/F17]** Secret-handling rule + logger-spy test; `EventSource` stub noted; base32 validation on the seed DTO.
- Assumption table extended with 7 newly probed entries.
- Acceptance criteria and test strategies in all three phases updated to match.

---

## Unresolved (требует решения пользователя)

- **U1. Who may trigger an automatic login.** `GET /instagram/status` has no `@Roles`, so Phase 3 lets any authenticated user's dashboard poll start an Instagram login against the single shared account. Not patched — the choice between (a) leave it, bounded by cooldown/ceiling, (b) trigger only on an admin's poll, (c) move to a scheduled job, is a product call with different ban-risk profiles.
- **U2. Pre-existing: `GET /instagram/cookies` is not admin-only** and hands the raw `sessionid` to any authenticated user. Out of scope for this plan, but it caps the value of encrypting credentials at rest — the session cookie is the thing an attacker actually wants.
- **U3. `INSTAGRAM_CRED_KEY` mandatory always vs only when credentials exist.** Plan (`getOrThrow`, hard boot failure) and design spec ("throws if a stored credential exists") disagree. The strict reading is what got documented, since it matches NO FALLBACKS — but it makes the key a required env var in every environment from Phase 1, so it needs an explicit yes.
- **U4. Phase 1 alone** ships a credentials form that nothing consumes, while the approved spec calls the whole feature "one vertical slice, single phase". Either deploy 1+2 together or make sure Phase 1's copy does not promise auto-login.

---

## Verdict Rationale

The plan's architecture is sound and its research is real — the seam it plugs into exists exactly as described, the dependency choices are justified, and nothing was hallucinated. What it under-specified is everything that fails in production: HTTP transport details that `fetch` does not do for you, an error taxonomy with a fall-through that would mislabel Instagram's most common throttle response as a wrong password, a "single attempt" that is not actually single once Phase 3 lets concurrent status polls in, an SSE stream with no completion story, and ban-guard state that resets on every container restart. All of it was mechanically fixable against the plan text, so `APPROVE_WITH_CHANGES` rather than `BLOCK` — but four decisions genuinely belong to a human.

---

## Next Action

Read the four Unresolved items and decide U1 and U3 before starting Phase 1 (U3 gates the rollout, U1 gates Phase 3). Then `/ship-it`.
