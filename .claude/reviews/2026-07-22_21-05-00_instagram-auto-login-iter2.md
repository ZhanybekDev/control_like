# Plan Review — instagram-auto-login (pass 2)

**Timestamp:** 2026-07-22 21:05:00
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** HIGH
**Plan source:** `.claude/plans/current-plan.md`
**Previous pass:** `.claude/reviews/2026-07-22_20-30-00_instagram-auto-login.md` (14 fixes applied)
**Pre-edit snapshot:** `.claude/plans/2026-07-22_instagram-auto-login.md` (byte-identical to the plan as pass 1 left it)
**Files touched (по плану):** ~20 (was ~18; `frontend/nginx.conf` and the dialog's admin gate are new)
**Probed assumptions:** 24 (9 newly probed this pass)
**Failed / corrected assumptions:** 4 new (16, 17, 19, 20)
**Applied fixes:** 21

---

## Scope of this pass

Two jobs: (a) verify pass 1's 14 fixes are actually correct against the codebase rather than plausible-sounding, (b) find what pass 1 missed, with the three operator decisions treated as settled.

---

## Part A — Verification of pass 1's fixes

Every fix from pass 1 was re-checked against the real files. Results:

| Pass-1 fix | Verdict this pass |
|---|---|
| F1 manual tab mounts `InstagramCookiesForm` | ✅ correct — `instagram-connection-dialog.tsx:24` |
| F2 `''` = absent | ✅ correct — `SettingsService` has `get/getMany/set/setMany`, no `delete` |
| F3 cookie jar + `X-CSRFToken` | ✅ correct — `webHeaders()` sends `X-CSRFToken` on every existing call |
| F4 `getSetCookie()` | ✅ correct — Node 22, undici folding is real |
| F5 omit `sessionid` on login POST | ✅ correct, **but incomplete** → see C6 (empty device cookies) |
| F6 15 s / 60 s timeouts | ⚠️ **correct but harmful as wired** → see C4: 60 s == nginx's default `proxy_read_timeout` |
| F7 `unknown_response` | ✅ correct |
| F8 HTTP-200 throttle | ✅ correct and complete — 429 + the "wait a few minutes" 200 body both covered |
| F9 `user:false` before `authenticated:false` | ✅ correct |
| F10 `device_failed` / `two_factor_failed` / `harvest_failed` / `credentials_unreadable` | ✅ taxonomy complete, **but** `harvest_failed` was under-specified → see C7 |
| F11 guard state in `app_setting` | ✅ right call, **but** the read/write race was unaddressed → see C8 |
| F12 root `.env.example` + rollout note | ✅ file exists; the *rationale* was invalidated by decision D2 → rewritten |
| F13 synchronous slot claim | ✅ correct, **but** the manual-vs-cooldown interaction was missing → see C9 |
| F14 SSE subject lifecycle | ✅ all three sub-fixes correct, **but** transport-level buffering was never considered → see C3, and `attemptId` was dropped → see C10 |

No pass-1 fix was wrong. Four were incomplete in ways that would have surfaced only in production.

---

## Part B — Operator decisions

### D1 — `GET /status` stays open, any user's poll may trigger re-login
Plan had this as Unresolved #1 with a "see Unresolved" pointer in Phase 3 and in assumption 14. **Applied:** promoted to a settled-decisions block at the top, Phase 3 note rewritten to state it as policy, assumption 14 flipped from ⚠️ to ✅. D1 also *raised* the severity of C4 (a blocking status route is far worse when every user hits it), which is why C4's fix is part of honouring D1 rather than a separate nicety.

### D2 — lazy `INSTAGRAM_CRED_KEY` validation
Plan specified `ConfigService.getOrThrow` **at provider construction** in two places (deployment note, Phase 1 cipher bullet) and asked for confirmation in Unresolved #3. **Applied:** the key is now resolved inside `encrypt()`/`decrypt()`; `CredentialsKeyMissingError` / `CredentialsKeyInvalidError` at that moment; `PATCH /credentials` fails with a 503 naming the env var rather than storing plaintext; boot is unaffected. Acceptance criteria and the Jest strategy updated to assert *both* halves — it throws on read/write, and it throws **nothing** at construction.

### D3 — `@Roles('admin')` on `GET /instagram/cookies`
Plan had this as Unresolved #2 ("out of this plan's scope"). **Applied** into Phase 1's change list, plus the two consequences pass 1 would not have caught:
1. The controller's class-level comment ("Reads (status/cookies) are open to any authenticated user") becomes false and must change.
2. **The dialog is reachable by non-admins.** `InstagramConnectionDialog` is mounted app-wide in `router-provider.tsx:65` and `AccountSubscription` opens it from an `INSTAGRAM_SESSION_EXPIRED` error handler. Once `/cookies` is admin-only, a non-admin who trips that handler gets a 403 error state inside the modal. Fix applied: gate the dialog body on `useIsAdmin()` (exists at `@/entities/session`) and keep the cookie/credential queries `enabled: open && isAdmin`.

---

## Part C — New findings (what pass 1 missed)

### C1 (Critical, security + spec divergence). `POST /login` and the SSE stream were not admin-gated
- **Dimension:** D6 / Hard Rules.
- **Evidence:** `instagram.controller.ts:13` has `@UseGuards(RolesGuard)` but **no class-level `@Roles`** — `RolesGuard` returns `true` for any handler without the decorator (`roles.guard.ts:25-27`). The plan's Phase 2 listed `POST /login` and `@Sse('login/events')` with no `@Roles`. The design spec (`…-design.md:85-86`) says both are **admin**.
- **Impact:** any authenticated user could start an Instagram login against the shared account (bypassing the whole cooldown rationale, which only governs the *automatic* path) and subscribe to the step stream, which carries the account username.
- **Applied:** `@Roles('admin')` on both, with an explicit note that this is orthogonal to D1, plus an acceptance criterion and a controller test.

### C2 (Critical, dependency does not exist as described). `tweetnacl` cannot do `crypto_box_seal`
- **Dimension:** D12 Prior Art / Build vs Adopt.
- **Evidence:** the plan says "seal the AES key with `tweetnacl` sealed box" and lists `tweetnacl` in `backend/package.json` changes. tweetnacl implements `crypto_box` (`nacl.box`) but not `crypto_box_seal`. A sealed box derives its nonce as `BLAKE2b-24(ephemeral_pk ‖ recipient_pk)`; tweetnacl ships no BLAKE2b, and Node's `createHash('blake2b512')` cannot substitute — BLAKE2b's digest length is a parameter-block input, so a truncated 512-bit digest is a *different* hash. The research doc got this right ("`tweetnacl` **+ a sealedbox helper**, or `libsodium-wrappers`"); the plan dropped the helper.
- **Why it matters beyond a missing package:** the failure mode is silent. An implementer reaching for `nacl.box` with an invented nonce produces a payload Instagram rejects with a generic failure — which now lands on `unknown_response`, sending the debugger to the branch logic instead of the crypto.
- **Applied:** mandate `libsodium-wrappers` + `@types/libsodium-wrappers`, note the `await sodium.ready` requirement, name `tweetnacl-sealedbox-js` as the fallback with its maintenance caveat, require a version check per `.claude/rules/mcp-search.md`, and add an acceptance criterion that the payload round-trips through `crypto_box_seal_open` with a locally generated keypair.

### C3 (Critical, the feature's headline behaviour is broken in production only). SSE through nginx
- **Dimension:** D2 Cross-Component Pipeline.
- **Evidence:** `frontend/nginx.conf:10-17` proxies `/api/` with nginx defaults — `proxy_buffering on`, `proxy_read_timeout 60s`. The frontend container is the only thing exposed (`docker-compose.yml`, `80:80`).
- **Impact:** "the admin watches the login run step by step" — the entire selling point — degrades to one dump of events after the attempt ends. And an SSE stream idle longer than 60 s is cut by nginx. The Vite dev proxy streams fine, so this would pass every local test and fail on deploy.
- **Applied:** `frontend/nginx.conf` added to Phase 2's file list with a concrete `location = /api/instagram/login/events` block (`proxy_buffering off; proxy_cache off; proxy_read_timeout 300s;`), plus `@Header('X-Accel-Buffering', 'no')` on the `@Sse` handler as the belt-and-braces that works even against an unreloaded config, plus an acceptance criterion demanding verification **against the built image**.

### C4 (Critical). `GET /status` awaiting the login collides with nginx's 60 s read timeout
- **Dimension:** D3 Cost / Resource Profile, D6 Failure Modes.
- **Evidence:** Phase 3 said the route "runs `attemptAutomatic()` before re-checking and answering", bounded by `LOGIN_ATTEMPT_TIMEOUT_MS = 60_000` — **exactly** nginx's default `proxy_read_timeout`. Under D1 every authenticated user's dashboard takes this path (`queries.ts:5`, 5-minute poll).
- **Impact:** the poll that trips the deadline races nginx to the same 60 s mark and can return a 504 instead of a status; every other open dashboard blocks behind the in-flight attempt for up to a minute; `retry: 0` on the status query means the user just sees a failure.
- **Applied:** the route now **starts the attempt without awaiting it** and answers with the status it already has; recovery lands on the next poll. The promise is `.catch()`-ed on the spot and logged at `error` level, so nothing is swallowed and no unhandled rejection reaches the process. Acceptance criteria and tests updated. The alternative (await + retune both timeouts) is recorded in Unresolved #2 with its costs, since the trade-off is a genuine product call — but the defect in the original wiring was not, which is why the safe version is what is in the plan.

### C5 (High). 2FA cannot work as specified — `two_factor_identifier` was never carried
- **Dimension:** D1 Domain Model / D2 Pipeline.
- **Evidence:** the plan describes step 5 as "generate a TOTP code and POST to `…/two_factor/`". Instagram's two-factor endpoint requires the `two_factor_info.two_factor_identifier` returned by the *first* login response, alongside `username`, `verificationCode` and `queryParams`, on the same cookie jar and CSRF token. Pass 1 tightened the transport for the login POST but never revisited step 5.
- **Applied:** the exact payload, the "capture it in step 4 and carry it" instruction, "generate the code immediately before the POST" (30-second window; a code minted at step 3 can expire in transit), the code added to the never-log list, and a test that asserts the identifier is forwarded.

### C6 (Medium, NO FALLBACKS). Empty device cookies sent as `name=`
- **Evidence:** the plan says `/data/shared_data/` is sent "with the stored device cookies (`mid`, `ig_did`, `datr`)". On a first-ever login those settings are `''` (`instagram.service.ts:704-720` returns `''` for unset). The existing `cookieString()` filters falsy values; a new hand-rolled jar has no such guarantee.
- **Applied:** an unset device cookie is omitted from the header entirely, never sent as an empty pair.

### C7 (Medium/High). `harvest_failed` under-specified — a "successful" login could store an unusable session
- **Evidence:** `checkConnection()` (`instagram.service.ts:204`) requires `sessionid` **and** `csrftoken` **and** `ds_user_id`. The plan's criterion only required `sessionid`. A harvest missing `ds_user_id` would pass step 6, then fail step 7 as `verify_failed` — pointing the admin at the session rather than at the harvest.
- **Also:** `updateCookieValues()` writes only the eight names in `INSTAGRAM_COOKIE_FIELDS`; `shbid`/`shbts` are dropped silently. And Instagram's `rur` value arrives quoted — stripping the quotes corrupts it.
- **Applied:** all three, with the dropped-cookie names logged at `debug` so a contract change is visible rather than silent.

### C8 (Medium). Persisted guard state vs. the synchronous slot claim
- **Evidence:** pass 1 moved `lastAttemptAt` / `consecutiveFailures` / `checkpointBlocked` into `app_setting` (correct — `restart: unless-stopped` would otherwise reset the ban guard on every boot) but `SettingsService.set` is `async`. Awaiting the write before claiming the slot re-opens the exact race F13 closed.
- **Applied:** in-memory values are the authority during the process's life; stamp and claim synchronously, persist without awaiting; cooldown reads never `await`. Plus the scaling caveat: `SettingsService` caches per process and refreshes only on its own writes (`settings.service.ts:14-52`), so **a second backend replica breaks single-flight entirely** — to be recorded in `MEMORY.md`.

### C9 (Medium). The manual button was inside the automatic path's guards
- **Evidence:** Phase 3 said the checkpoint block "only a manual `POST /login` clears" but never exempted the manual path from the 10-minute cooldown or the 3-failure ceiling. Read literally, an admin who has just fixed the password is told to wait ten minutes.
- **Applied:** cooldown / ceiling / checkpoint block apply to `attemptAutomatic()` only; a manual attempt ignores and resets all three, and respects only the single slot. Criterion + test added.

### C10 (Medium). SSE events carried no `attemptId`, and the reopened-modal case contradicted itself
- **Evidence:** the design spec requires `attemptId` on every event precisely so a reconnecting client can tell which attempt it is watching; the plan's SSE section omitted it. Once added, the naive rule "ignore events whose id isn't mine" breaks the plan's own criterion "reopening the modal mid-attempt replays recorded steps" — a reopened panel has no id of its own.
- **Applied:** every event carries `attemptId`; a panel that started the attempt follows that id, a panel that did not **adopts the first id it sees**.

### C11 (Low). Module wiring
- `InstagramModule` is imported by five feature modules, never by `AppModule`. Providers must be declared once, in `InstagramModule` — re-declaring `InstagramLoginService` in an importing module would give Nest two instances and two attempt slots. Noted in Phase 1.

### C12 (Low). `EventSource` URL construction
- `ENV.apiBaseUrl` (`shared/config/env.ts`) defaults to the relative `/api`, which is what the nginx image serves. **Applied:** the panel must build the SSE URL from `ENV.apiBaseUrl`, not hardcode a path.

### C13 (Low). Stale rationale left by D2
- "Both files, or prod boots without the key" was pass 1's phrasing under the `getOrThrow` design. Under D2 a missing key does not affect boot. **Applied:** rewritten so the templates are justified by the routes failing loudly, not by a boot crash.

---

## Hard Rules Check (CLAUDE.md + .claude/rules/)

- **NO FALLBACKS** — one new violation this pass: empty device-cookie values sent as `name=` (C6). Fixed. The lazy-key design (D2) is *not* a fallback: it fails loudly at the point of use with a message naming the env var; it declines to fail at a point where nothing is being asked of it.
- **Error handling (`code-quality.md` §5)** — C4's fire-and-forget is `.catch()`-ed and logged at `error`; no silent swallow, no unhandled rejection.
- **`mcp-search.md`** — the plan named a dependency (`tweetnacl`) that cannot do the job, which is what that rule exists to prevent. Fix now carries an explicit "verify the current stable version with Exa + Context7 before installing".
- **Secrets** — extended the never-log list with the generated TOTP code, and pinned validation messages to class-validator defaults (which name the property but never echo the value).
- **Golden Rule / estimation** — clean. Hours, vertical slices, tests inside each phase, no stub→real. Unchanged from pass 1.

### Credential-leak audit (requested explicitly)
Walked every route, log and error path the plan creates:
- `GET /credentials` → booleans only. `PATCH` → returns the same booleans, never echoes input (made explicit).
- `GET /cookies` → the actual leak, and the biggest one, since `sessionid` is what an attacker wants. Closed by D3 — plus the frontend gate, without which the fix produces a 403 in a non-admin's face.
- SSE events → step name + reason + HTTP status; password/seed/code excluded by criterion and test.
- Validation errors → class-validator defaults do not interpolate values; the plan now forbids custom messages that would.
- Logs → logger-spy test from pass 1 retained; TOTP code added to its scope.
- No other route reads `instagram.login.*`.

---

## BLOCKING Findings

None. C2 (the sealed box) is the closest call — a stated dependency that cannot perform the stated operation — but the correction is a determinate package swap the research doc had already identified, so it is patchable rather than a re-think.

---

## Applied Fixes (summary)

- **[D1]** Settled-decisions block; Phase 3 note rewritten as policy; assumption 14 flipped to ✅.
- **[D2]** Lazy key resolution inside `encrypt()`/`decrypt()`; `CredentialsKeyMissingError` / `CredentialsKeyInvalidError`; 503 on the credential routes; boot unaffected; deployment note rewritten; criteria + tests both halves.
- **[D3]** `@Roles('admin')` on `GET /cookies`; controller comment; dialog gated on `useIsAdmin()`; queries `enabled: open && isAdmin`; criteria + 403 tests.
- **[C1]** `@Roles('admin')` on `POST /login` and the SSE route + criterion + test.
- **[C2]** `libsodium-wrappers` replaces `tweetnacl`; `await sodium.ready`; fallback named; round-trip criterion.
- **[C3]** `frontend/nginx.conf` location block + `X-Accel-Buffering: no` + verify-against-the-image criterion.
- **[C4]** `GET /status` fires the automatic attempt without awaiting; `.catch()` + `error` log; criteria + tests.
- **[C5]** `two_factor_identifier` captured and carried; full 2FA payload; code generated immediately before the POST; test.
- **[C6]** Unset device cookies omitted, never sent empty.
- **[C7]** Harvest requires `sessionid` + `csrftoken` + `ds_user_id`; verbatim values; dropped cookie names logged at `debug`.
- **[C8]** In-memory guard state is authoritative; persist without awaiting; single-replica limitation to `MEMORY.md`.
- **[C9]** Manual login bypasses and resets cooldown / ceiling / checkpoint block; criterion + test.
- **[C10]** `attemptId` on every event; adopt-first-id rule for a panel that did not start the attempt.
- **[C11]** Providers declared once in `InstagramModule`.
- **[C12]** SSE URL built from `ENV.apiBaseUrl`.
- **[C13]** Stale "prod boots without the key" rationale rewritten.
- Assumption table extended from 15 to 24 rows.
- Unresolved list rewritten: pass 1's items 1-3 folded in as D1/D2/D3; two new items added.

---

## Unresolved (требует решения человека)

- **U1. Phase 1 shipped alone** (carried over from pass 1, still open) — credentials nobody can use yet vs. the spec's "one vertical slice". Ship 1+2 together, or keep auto-login out of the Phase 1 copy.
- **U2. The first poll after an expiry still answers `expired`.** Consequence of C4's fix: recovery is visible on the following poll (≤5 min), not in the triggering request. The alternative is awaiting the attempt, which requires retuning both `LOGIN_ATTEMPT_TIMEOUT_MS` and nginx's `proxy_read_timeout` and reintroduces per-poll blocking for every user. The manual button gives instant step-by-step feedback, which is why the non-blocking version is in the plan — but if "the admin must see it heal in that same request" is a hard requirement, say so.
- **U3. Datacenter IP.** Untouched by this plan and the single biggest `checkpoint_required` driver per the research. If the first real attempt checkpoints, the choice is a proxy vs. staying on the manual paste path. Not a plan defect — a fact to be ready for.

---

## Verdict Rationale

Pass 1's fixes hold up: nothing it asserted about the codebase was wrong, and its architecture calls (persisted guard state, synchronous slot claim, `unknown_response`, the HTTP-200 throttle) were the right ones. What it missed clusters at the boundaries it did not cross — the transport *below* the app (nginx buffering and its 60 s read timeout, which silently defeat both the SSE checklist and the awaiting status route), the crypto *inside* the one library call it delegated by name (`tweetnacl` cannot seal), the second half of the 2FA handshake, and the authorization on the two routes the design spec had already marked admin. The three operator decisions were correctly reflected nowhere — all three sat in the Unresolved list — and D3 in particular carried a frontend consequence that would have shipped a 403 into non-admin users' faces. All of it was mechanically fixable against the plan text; nothing required re-architecting. `APPROVE_WITH_CHANGES`.

---

## Next Action

Read U1 and U2, then `/ship-it`. No third pass needed — the fourth-pass budget is unspent.
