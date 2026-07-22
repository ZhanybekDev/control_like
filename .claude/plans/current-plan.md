# Plan: Instagram auto-login

**Goal:** Store Instagram credentials in the backend and let the server obtain a valid session by itself — the admin presses one button, watches the login run step by step, and an expired session heals without a human.

**Context:** Today the only way to restore a session is pasting eight cookie values by hand, so every expiry blocks like/subscription checks until an admin is available. The design spec (`docs/superpowers/specs/2026-07-22-instagram-auto-login-design.md`) is approved.

**Research:** done — `.claude/research/instagram-auto-login.md` (2026-07-22). Node Instagram libraries are unmaintained since Aug 2024, so the login is written natively in TypeScript against the documented `enc_password` scheme and plugs into the `updateCookieValues()` / `checkConnection()` seam that already exists.

**Total estimate:** 4-5 hours / 1 session Claude Code

**Deployment note (read before Phase 1):** `deploy.sh` rsyncs code only — it never touches the server `.env`, and `docker-compose.yml` feeds the backend from the **root** `.env`. `INSTAGRAM_CRED_KEY` is therefore read **lazily, at the moment credentials are read or written** — never at provider construction (settled decision D2 below). A boot-time `getOrThrow` would crash-loop the backend on the first deploy, because the key cannot be in the server `.env` before the code that documents it is there. The key must be added to the server's root `.env` (and the container restarted) before an admin saves credentials; until then the feature is simply unusable and says so out loud.

**Settled decisions (made by the operator after review pass 1 — do not re-litigate):**
- **D1.** `GET /instagram/status` stays open to any authenticated user, and any user's poll may trigger the automatic re-login. The 10-minute cooldown, the 3-failure ceiling and the sticky checkpoint block are the safeguards.
- **D2.** `INSTAGRAM_CRED_KEY` is validated **lazily**, when credentials are actually read or written — not at provider construction. A missing key with stored credentials fails loudly at that moment (`CredentialsKeyMissingError`); a missing key on save fails the `PATCH` rather than storing plaintext.
- **D3.** `GET /instagram/cookies` gains `@Roles('admin')` as part of this work. Today any authenticated user can read the raw `sessionid`; that hole is closed here, not deferred.

---

## Phase 1: Credentials vault

**Estimate:** 1 hour

**What changes:**
- `backend/src/instagram/credential-cipher.ts` — new. AES-256-GCM encrypt/decrypt, format `iv:tag:ciphertext` (base64 parts). The key comes from `INSTAGRAM_CRED_KEY` and is resolved **lazily inside `encrypt()` / `decrypt()`** (settled decision D2) — `ConfigService.get`, then validate: absent or not exactly 32 bytes after base64-decoding → throw `CredentialsKeyMissingError` / `CredentialsKeyInvalidError` with an explicit message naming the env var and the expected length. Never at construction, never a silent default, never a plaintext write when the key is unusable.
- `backend/src/instagram/instagram-credentials.service.ts` — new. `getSecrets()` → `{ username, password, totpSeed }` decrypted, `getStatus()` → `{ username, hasPassword, hasTotp }`, `update(dto)`. Settings keys `instagram.login.username`, `instagram.login.password`, `instagram.login.totp_seed`.
  - `SettingsService` has no `delete`, so "cleared" is stored as `''`. **Empty string means absent everywhere**: `getStatus()` reports `false`, `getSecrets()` returns `null` for that field. Never hand an empty password to the login flow.
  - Decryption failure (key rotated, ciphertext corrupted) throws `CredentialsUnreadableError` — it is **not** collapsed into "no credentials", because those two states need different admin actions.
- `backend/src/instagram/dto/update-credentials.dto.ts` — new. Three fields, `@IsString() @MaxLength(512)`; an omitted field stays unchanged, an empty string clears it. The TOTP seed additionally gets `@Matches(/^[A-Za-z2-7=\s]*$/)` so a malformed base32 seed fails at save time instead of mid-login.
  - **Do not use `@IsOptional()` here.** It skips validation for an explicit `null` as well as for an absent field, so `{"password": null}` would pass the global `ValidationPipe`, reach `update()` (which distinguishes present from absent by `!== undefined`), and be handed to `encrypt()` as a non-string. This is not hypothetical: the identical defect shipped in the task-board work and was fixed in commit `43b2ece`. The guard already exists in this repo as `WhenPresent()` — **move `backend/src/tasks/dto/when-present.ts` to `backend/src/common/validation.ts`** (a DTO helper imported across feature modules does not belong to `tasks/`), update the three `tasks` DTOs that import it, and use it here. Do not write a second copy.
  - Explicit `null` on any of the three fields must therefore fail validation with a 400, not clear the field — clearing is `''`, which is a distinct, tested behaviour.
  - `backend/src/common/` already exists (`instagram.constants.ts`, `birth-date.constants.ts`, `phone.constants.spec.ts`), so `common/validation.ts` follows the established convention rather than inventing a directory.

**Naming note (do not skip):** `backend/src/common/instagram.constants.ts` **already exists** and holds the shared validation regexes (`INSTAGRAM_USERNAME_REGEX`, `INSTAGRAM_POST_URL_REGEX`), imported by six files across `likes`, `monitoring`, `accounts`, `submissions` and `telegram`. The new fingerprint constants must therefore **not** be called `instagram.constants.ts` — two modules with the same basename in one repo is how an IDE auto-import silently picks the wrong one. They go in `backend/src/instagram/device.constants.ts`, whose name also says what they are: the device identity the login and the API calls must share.
- `backend/src/instagram/instagram.controller.ts` — `@Roles('admin')` on `GET /credentials` and `PATCH /credentials`. **Also add `@Roles('admin')` to the existing `GET /cookies`** (settled decision D3) and update the class-level comment, which currently states that reads are open to any authenticated user — it stops being true. `PATCH /credentials` answers with the same boolean status object as `GET`; it never echoes the submitted values. When the key is missing/invalid both routes fail with a 503 whose message names `INSTAGRAM_CRED_KEY` — no plaintext is ever stored.
- `backend/src/instagram/instagram.module.ts` — register the new providers **here only**. `InstagramModule` is not imported by `AppModule` directly; five feature modules import it (`accounts`, `likes`, `monitoring`, `scraper`, `submissions`). Nest keeps one instance per module, so the providers must never be re-declared in an importing module — Phase 2's single attempt slot depends on there being exactly one `InstagramLoginService`.
- `.env.example` (root — the one `docker-compose.yml` reads, it exists) **and** `backend/.env.example` — `INSTAGRAM_CRED_KEY=` with `openssl rand -base64 32` in a comment. Both files: the root one is what the compose stack copies from, the backend one is what a local dev run reads. Under D2 a missing key no longer breaks boot — it breaks the credentials routes, loudly, which is why the templates matter.
- `frontend/src/entities/instagram/{api,model}` — `credentials()` / `updateCredentials()`, `useInstagramCredentials()`, `useUpdateInstagramCredentials()`, types `InstagramCredentialsStatus`, `UpdateInstagramCredentials`.
- `frontend/src/features/instagram-connection/ui/instagram-credentials-form.tsx` — new. Username field; password and TOTP shown as «задан / не задан» with a change action; save button; error state. Secret inputs are `type="password"` with `autoComplete="new-password"`; the mutation sends only fields the admin actually touched.
- `frontend/src/features/instagram-connection/ui/instagram-connection-dialog.tsx` — **gate the whole dialog body on `useIsAdmin()`** (the hook already exists in `@/entities/session`), showing a short «Обновление сессии доступно администратору» line otherwise. Required by D3: the dialog is mounted app-wide in `router-provider.tsx` and is opened from non-admin-reachable error handlers (`AccountSubscription` opens it on an `INSTAGRAM_SESSION_EXPIRED` error), so once `GET /cookies` is admin-only a non-admin would otherwise land on a 403 error state. Same reason the `useInstagramCookies` / `useInstagramCredentials` queries must stay `enabled: open && isAdmin`.
- Tests: `credential-cipher.spec.ts`, `instagram-credentials.service.spec.ts`, `instagram-credentials-form.test.tsx`.

**Secret-handling rule (applies to every phase):** never log the DTO, the decrypted secrets, the login request body, the generated TOTP code, or a raw Instagram response body. Logs carry the step name, the `reason`, and the HTTP status — nothing else. `credential-cipher` and the credentials service throw errors whose messages contain no plaintext. Validation messages stay at class-validator's defaults, which name the property but never echo its value — do not add custom `message` strings that interpolate the input.

**Acceptance criteria:**
- [ ] Saving credentials writes ciphertext to `app_setting` — the plaintext password never appears in the table.
- [ ] `GET /credentials` returns booleans only; no route or log emits the password or seed.
- [ ] A missing or wrong-length `INSTAGRAM_CRED_KEY` throws with an explicit message instead of storing plaintext — and it throws **only when credentials are read or written**, so a backend with no key and no stored credentials boots and serves every other route normally.
- [ ] `GET /cookies` returns 403 for a non-admin (D3), and a non-admin who triggers the session-expired modal sees the «доступно администратору» message instead of a 403 error state.
- [ ] Omitted field preserves the stored value; empty string clears it, and a cleared field reads back as absent (`hasPassword: false`, `getSecrets().password === null`).
- [ ] A stored credential that fails to decrypt raises `CredentialsUnreadableError` — it never silently reads as "not configured".
- [ ] `PATCH /credentials` with an explicit `null` for any field returns 400 and changes nothing; `''` clears the field. The shared `WhenPresent()` guard lives in `backend/src/common/validation.ts` and the `tasks` DTOs import it from there — there is exactly one copy in the repo.
- [ ] Non-admin gets 403 on `GET /credentials`, `PATCH /credentials` and `GET /cookies`.
- [ ] `INSTAGRAM_CRED_KEY` is present in both `.env.example` files, and in the server root `.env` before an admin saves credentials.
- [ ] Tests written and passing; lint + build green.

**Implementation outline:**
1. Cipher module with its round-trip and tamper tests.
2. Credentials service over `SettingsService`, then controller routes and DTO.
3. Frontend entity functions and the form, mounted in the existing modal.
4. Self-review + tests + verification.

**Test strategy:**
- Unit (Jest): round-trip, tampered ciphertext rejected, wrong key length rejected, **absent key raises `CredentialsKeyMissingError` on read/write and nothing at construction**, partial-update semantics, cleared field reads as absent, decrypt-with-wrong-key raises `CredentialsUnreadableError`, `getStatus` never leaks secrets, a save attempted without a key stores nothing, and a spy on the Nest `Logger` is never called with the password or seed.
- Unit (Jest, controller/e2e): a non-admin gets 403 from `GET /cookies`, `GET /credentials` and `PATCH /credentials`.
- Unit (Jest, DTO): `{"password": null}` and `{"totpSeed": null}` fail validation; `{"password": ""}` passes and clears; an omitted field passes and preserves. Run against the real `ValidationPipe` options (`whitelist`, `forbidNonWhitelisted`), the same way `update-task.dto.spec.ts` does.
- Unit (Vitest/RTL): form submits only changed fields, shows «задан» for an existing password, surfaces API errors.
- Manual: save credentials, confirm ciphertext in `psql` and booleans in the response.

---

## Phase 2: One-button login with live progress

**Estimate:** 2-2.5 hours

**What changes:**
- `backend/src/instagram/instagram-password.ts` — new, pure. `buildEncPassword({ password, publicKey, keyId, version, timestamp })`: random 32-byte AES key → AES-256-GCM over the password with a zero 12-byte nonce and the timestamp as AAD → seal the AES key with NaCl `crypto_box_seal` against Instagram's public key → `version(1) ‖ keyId ‖ len(sealed) LE16 ‖ sealed ‖ tag ‖ ciphertext` → base64 → `#PWD_INSTAGRAM_BROWSER:{version}:{timestamp}:{payload}`.

  **Sealed box — the dependency is not `tweetnacl` alone.** `tweetnacl` implements `nacl.box` but **not** `crypto_box_seal`, and a sealed box needs the ephemeral-nonce derivation `nonce = BLAKE2b-24(ephemeral_pk ‖ recipient_pk)`. tweetnacl exposes no BLAKE2b, and Node's `createHash('blake2b512')` cannot produce a correct 24-byte digest (BLAKE2b's output length is a parameter-block input, not a truncation). So use **`libsodium-wrappers`** (+ `@types/libsodium-wrappers`), which ships `crypto_box_seal` directly; it initialises asynchronously, so the login service must `await sodium.ready` before the `encrypt` step. Verify the current stable version with Exa + Context7 before installing, per `.claude/rules/mcp-search.md`. `tweetnacl-sealedbox-js` is the smaller alternative but has been unmaintained for years — take it only if `libsodium-wrappers` turns out not to build in the backend image.
- `backend/src/instagram/instagram-login.service.ts` — new. Runs the seven steps (`credentials`, `device`, `encrypt`, `authenticate`, `two_factor`, `harvest`, `verify`), holds the single in-memory attempt (`attemptId`, recorded events, terminal result) and an RxJS `Subject` for SSE. Fails with `InstagramLoginError` carrying `reason` ∈
  `no_credentials | credentials_unreadable | device_failed | checkpoint | bad_password | unknown_user | two_factor_unavailable | two_factor_failed | rate_limited | harvest_failed | network | verify_failed | unknown_response`.

  **HTTP transport (must be explicit — `fetch` keeps no cookie jar):**
  - The flow maintains its own in-memory cookie jar for the attempt. `GET /data/shared_data/` is sent with the stored device cookies (`mid`, `ig_did`, `datr`) and **without** `sessionid` / `ds_user_id` — a dead session on a login request is what invites a challenge. A device cookie that is not stored yet (first-ever login) is **omitted from the `Cookie` header entirely**, never sent as `name=` with an empty value.
  - The login `POST` carries `Cookie: csrftoken=…; mid=…; ig_did=…; datr=…` **and** the `X-CSRFToken` header with the fresh token from step `device`. Without `X-CSRFToken` Instagram answers 403 and the flow would misread it.

  **The fingerprint constants must be shared, and `webHeaders()` must not be reused.** `DESKTOP_UA` (`instagram.service.ts:20`), `WEB_APP_ID` (`:18`) and `WEB_API_BASE` (`:16`) are module-scoped and **not exported**, and `webHeaders()` (`:740`) is `private` — so the login service can neither import the values nor call the builder. Both obvious workarounds are wrong:
  - Copying the UA string into the login file splits the device fingerprint the moment either copy is bumped. The entire checkpoint-avoidance rationale of this plan rests on the login and the subsequent API calls looking like **one** device; a drifted UA quietly destroys it, and nothing fails loudly when it happens.
  - Making `webHeaders()` public and calling it is worse: it builds `Cookie` from `cookieString()`, which includes the stored `sessionid` — exactly the dead-session-on-a-login-request this plan says invites a challenge.

  So: extract `WEB_API_BASE`, `DESKTOP_UA`, `WEB_APP_ID` and the `X-ASBD-ID` value into a new `backend/src/instagram/device.constants.ts`, import them in `instagram.service.ts` (replacing the local consts — no behaviour change) and in the login service. The login service builds its **own** header set from those shared constants: `User-Agent`, `Accept`, `Accept-Language`, `X-IG-App-ID`, `X-ASBD-ID`, `X-Requested-With`, `Origin`, `Referer`, `X-CSRFToken` and its own attempt-scoped `Cookie` — mirroring `webHeaders()` field for field **except** the session cookies and `X-IG-WWW-Claim` (a claim minted for the old session has no business on a login request). A test asserts the login request's `User-Agent` is the same value the shared constant holds.
  - `Set-Cookie` is read with `response.headers.getSetCookie()` (undici, Node 22 — the repo runs v22). `headers.get('set-cookie')` folds multiple cookies into one comma-joined string and would corrupt the harvest.
  - Every fetch gets `AbortSignal.timeout(15000)`, and the whole attempt gets a hard deadline (`LOGIN_ATTEMPT_TIMEOUT_MS = 60_000`) after which it fails with `network` and releases the attempt slot. A hung login must never pin the slot or hang `GET /status` (Phase 3).

  **Two-factor step (step 5) — the carried datum:** the `two_factor_required` response body contains `two_factor_info.two_factor_identifier`. That identifier, the username and a freshly generated TOTP code go to `POST /api/v1/web/accounts/login/ajax/two_factor/` as `username`, `identifier`, `verificationCode`, `queryParams: {}`, `trust_signal: true` — on the **same cookie jar** and with the same `X-CSRFToken`. Without the identifier Instagram rejects the call outright, so it must be captured in step 4 and carried, not re-derived. Generate the TOTP immediately before the POST (30-second window; a code minted earlier in the flow can expire in transit) and never log it. A rejected code → `two_factor_failed`, whose Russian message mentions server clock skew and a stale seed as the two causes.

  **Harvest step (step 6) — what "harvested" means:** `checkConnection()` treats a session as configured only when `sessionid`, `csrftoken` **and** `ds_user_id` are all present, so the harvest must require all three, not just `sessionid`; any missing one → `harvest_failed`.

  **The harvest reads the attempt's accumulated cookie jar, not the login response alone.** `csrftoken`, `mid`, `ig_did` and `datr` are set by the `device` step (`GET /data/shared_data/`); the login response re-sends `sessionid`, `ds_user_id` and `rur` but has no reason to re-send a `csrftoken` it did not change. Harvesting only from the login response's `Set-Cookie` would therefore fail a **successful** login as `harvest_failed` — the flow would work in a test that stubs every response with a full cookie set and break against the real Instagram. Each step merges its `Set-Cookie` into the jar; the harvest snapshots the jar, falls back to nothing, and requires the three names there. Cookie values are stored verbatim (Instagram's `rur` arrives as a quoted string — do not strip the quotes). `updateCookieValues()` writes only the names in `INSTAGRAM_COOKIE_FIELDS`; cookies outside that list (`shbid`, `shbts`, …) are dropped by design — log at `debug` which harvested names were ignored so a future contract change is visible rather than silent.

  **Response branches (order matters):** check `user === false` → `unknown_user` **before** `authenticated === false` → `bad_password`, because Instagram returns both keys on an unknown user. `two_factor_required` → step 5. `checkpoint_required` (in `message` or in a `checkpoint_url` field) → `checkpoint`. HTTP 429 **or** a 200 body whose `message` is the "Please wait a few minutes before you try again" spam notice → `rate_limited` — that response is not a wrong password and must never be reported as one. Anything that matches none of the branches → `unknown_response` with the HTTP status in the message; no silent mapping to an existing reason (NO FALLBACKS).

- `backend/src/instagram/instagram.controller.ts` — `@Roles('admin')` `POST /login` (202 `{ attemptId }`, 409 while one runs — including while an *automatic* attempt runs, with a message saying so) and `@Roles('admin')` `@Sse('login/events')` + `@Header('X-Accel-Buffering', 'no')`. **Both routes are admin-only**, as the design spec states — the controller carries no class-level `@Roles`, so leaving them bare would let any authenticated user start a login against the shared account and watch the step stream (which carries the Instagram username). This is separate from D1: D1 settles only who may *implicitly* trigger the automatic path via `GET /status`.

  **Attempt slot (single-flight):** one slot serves both manual and automatic logins. It is claimed **synchronously** — set `running = true` and stamp `lastAttemptAt` before the first `await` — so two concurrent callers cannot both pass the check. A second caller either gets 409 (manual) or awaits the in-flight promise (automatic, Phase 3). A fresh `Subject` is created per attempt; the previous one is already completed.

  **SSE lifecycle:** `login/events` returns `concat(of(...recorded), subject)` built synchronously in the handler, so no event can slip between reading the snapshot and subscribing. **Every event carries its `attemptId`** (as the design spec requires) so a panel that reconnects, or one opened after a different attempt finished, can tell whether the replayed steps belong to the attempt it started — without it, stale steps from a previous attempt render as if they were the current one. The subject **completes** right after the terminal (`done`/`failed`) event. When Nest closes a completed stream the browser's `EventSource` auto-reconnects, so the panel calls `close()` on receiving a terminal event. Subscribing while no attempt is running, or after one finished, replays the recorded events and completes immediately instead of hanging the connection open.
- `backend/package.json` — add `libsodium-wrappers` (+ `@types/libsodium-wrappers`) and `otplib`.
- `frontend/nginx.conf` — **required, not optional.** The SPA image proxies `/api/` to the backend with nginx defaults, which means `proxy_buffering on` and `proxy_read_timeout 60s`: the SSE checklist would arrive buffered (all at once, at the end) and an idle stream would be cut at 60 s. Add a dedicated exact-match location (an `=` match wins over the `/api/` prefix match regardless of where it sits in the file, so placement is a readability choice, not a correctness one):
  `location = /api/instagram/login/events { proxy_pass http://backend:3000; proxy_http_version 1.1; proxy_buffering off; proxy_cache off; proxy_read_timeout 300s; proxy_set_header Host $host; proxy_set_header X-Real-IP $remote_addr; proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for; proxy_set_header X-Forwarded-Proto $scheme; proxy_set_header Connection ''; }`
  The three forwarding headers are copied from the existing `/api/` block deliberately: an exact-match location inherits nothing from it, and `ThrottlerGuard` (global, 120 req/min) keys on the client IP — dropping them would make every SSE connection appear to come from the nginx container.
  and belt-and-braces set `@Header('X-Accel-Buffering', 'no')` on the `@Sse` handler, which disables buffering for that response even where the nginx config has not been reloaded. The Vite dev proxy streams without extra config, so this only bites in Docker — i.e. only in production.
- `frontend/src/shared/ui/tabs.tsx` + export — new, built on the already-installed `radix-ui` package.
- `frontend/src/features/instagram-connection/ui/instagram-login-panel.tsx` — new. «Войти» button plus the live checklist fed by `new EventSource(`${ENV.apiBaseUrl}/instagram/login/events`, { withCredentials: true })` — the URL must be built from `ENV.apiBaseUrl` (`@/shared/config`), which defaults to the relative `/api` the nginx image serves; the panel calls `close()` on the terminal event. `attemptId` handling: if the panel started the attempt it follows that id and ignores any other; if it was opened without starting one (a reopened modal, a page reload mid-attempt) it **adopts the first `attemptId` it receives** and follows that — otherwise the "reopen mid-attempt and see the replay" criterion below cannot hold.
- `frontend/src/features/instagram-connection/ui/instagram-connection-dialog.tsx` — two tabs: «Автовход» (credentials form + login panel) and «Вручную» (the existing `InstagramCookiesForm` — the fetching wrapper the dialog already mounts; `InstagramCookiesEditor` stays its child and is not touched).
- Tests: `instagram-password.spec.ts`, `instagram-login.service.spec.ts`, `instagram-login-panel.test.tsx`.

**Acceptance criteria:**
- [ ] With valid credentials the button ends with a green session and the `@username` resolved by `checkConnection()`.
- [ ] Stored `mid`, `ig_did`, `datr` are sent on the `/data/shared_data/` request, and values Instagram does not re-send are preserved on save.
- [ ] The login request's `User-Agent` and `X-IG-App-ID` come from `instagram/device.constants.ts` — the same values `InstagramService` sends — and the repo contains exactly one copy of each. The login request carries no `sessionid` and no `X-IG-WWW-Claim`.
- [ ] TOTP 2FA completes without human input; without a stored seed the attempt fails with the SMS/email message; a code Instagram rejects fails as `two_factor_failed`, not as a wrong password.
- [ ] Every reason in the taxonomy has its own Russian message; an unrecognised response fails as `unknown_response` carrying the HTTP status; no step retries silently and no branch falls through to another reason.
- [ ] The "wait a few minutes" 200-body and HTTP 429 both land on `rate_limited`.
- [ ] A login whose final response re-sends only `sessionid`, `ds_user_id` and `rur` still harvests successfully, taking `csrftoken` from the jar the `device` step filled — the success path must not depend on Instagram re-sending a cookie it did not change.
- [ ] A harvest missing any of `sessionid` / `csrftoken` / `ds_user_id` fails as `harvest_failed`; a harvest that verifies as `expired` marks the attempt failed — a green checklist cannot end on a dead session.
- [ ] `POST /login` and the SSE stream return 403 for a non-admin.
- [ ] Through the production nginx image the checklist rows appear **one by one as they happen**, not all at once when the attempt ends (verified manually against the built image, since the Vite dev proxy hides this).
- [ ] The `enc_password` payload decrypts back to the original password in a test using a locally generated NaCl keypair — proving the sealed box is a real `crypto_box_seal`, not `nacl.box` with an invented nonce.
- [ ] Reopening the modal mid-attempt replays recorded steps, then continues live; reopening after it finished replays and closes without a reconnect loop.
- [ ] Two `POST /login` in flight cannot both start an attempt (synchronous slot claim), and a hung attempt is released by the 60 s deadline.
- [ ] No log line, error message or SSE event contains the password, the TOTP seed or the generated code.
- [ ] Tests written and passing; lint + build green.

**Implementation outline:**
1. `instagram-password.ts` against a fixed key/nonce/timestamp vector, decrypting the payload back in the test.
2. Login service step machine with mocked `fetch` per branch.
3. Controller routes, then the tabs and the panel with its event stream.
4. Self-review + tests + verification.

**Test strategy:**
- Unit (Jest): `enc_password` prefix, version byte, key id, sealed-key length, payload decrypted back with `crypto_box_seal_open` + AES-GCM using a test keypair; the 2FA POST carries the `two_factor_identifier` captured in step 4; **every** reason in the taxonomy including `unknown_response`, `two_factor_failed`, `harvest_failed`, `device_failed` and the "wait a few minutes" body; `user:false` wins over `authenticated:false`; the login POST carries `X-CSRFToken`, omits `sessionid` and `X-IG-WWW-Claim`, and reuses the shared `DESKTOP_UA` constant rather than a literal; multi-cookie `getSetCookie()` harvest; **a login response carrying no `csrftoken` still harvests it from the jar**; device-cookie reuse; harvest merge; verify-fails path; 409 on a concurrent attempt with the slot claimed before any `await`; the attempt deadline releases the slot; SSE replay for a running and for a finished attempt.
- Unit (Vitest/RTL): checklist renders running/done/failed rows from a stubbed `EventSource` (jsdom has none — stub it on `globalThis`); the panel closes the stream on a terminal event; a checkpoint failure points the user at the manual tab.
- Manual: press «Войти» with real credentials, watch the checklist, confirm the indicator turns green.

---

## Phase 3: Self-healing session

**Estimate:** 45 minutes

**What changes:**
- `backend/src/instagram/instagram-login.service.ts` — `attemptAutomatic()`: logs in only when credentials exist, `LOGIN_COOLDOWN_MS = 10 * 60 * 1000` has elapsed since the last attempt, and `consecutiveFailures < MAX_CONSECUTIVE_FAILURES = 3`. A `checkpoint` reason sets a sticky block that only a manual `POST /login` clears. Success resets both counters.
  - It uses the **same single attempt slot** as `POST /login`. If an attempt is already in flight, `attemptAutomatic()` awaits it instead of starting a second one. The cooldown is stamped when the attempt *starts*, not when it ends, so concurrent status polls cannot slip past it.
  - **The cooldown, the failure ceiling and the checkpoint block apply to `attemptAutomatic()` only.** A manual `POST /login` ignores all three and resets them — an admin who has just fixed the password or cleared the checkpoint in the Instagram app must not be told to wait ten minutes. The only thing a manual attempt still respects is the single slot (409 while one is running).
  - The guard state (`lastAttemptAt`, `consecutiveFailures`, `checkpointBlocked`) is **persisted in `app_setting`** (`instagram.login.last_attempt_at`, `instagram.login.failures`, `instagram.login.blocked_reason`) and reloaded on boot. In-memory-only state resets on every restart, and a restarting container would resume hammering a checkpointed account — the exact behaviour the ceiling exists to prevent.
  - **Read/write discipline for that state:** `SettingsService.set` is `async`, so the guard must hold the values **in memory as the authority during the process's life** — stamp `lastAttemptAt` and claim the slot synchronously, then persist without awaiting the write before the claim. Reading the cooldown must never `await` anything either. `SettingsService` caches the table per process and refreshes only on its own writes, so this is correct for the single backend container the compose stack runs; **a second replica would break single-flight entirely** — record that limitation in `MEMORY.md`.
- `backend/src/instagram/instagram.controller.ts` — `GET /status` calls `checkConnection()` and, on `expired`, **kicks off `attemptAutomatic()` without awaiting it** and answers with the status it already has. The healed session shows up on the following poll. Rationale: awaiting would make an ordinary dashboard poll hang for up to `LOGIN_ATTEMPT_TIMEOUT_MS` (60 s) — which is exactly nginx's default `proxy_read_timeout`, so the polling browser would get a 504 at the boundary instead of a status — and under D1 *every* user's poll takes that path, so one slow login stalls every open dashboard at once. The fire-and-forget promise is `.catch()`-ed on the spot and the failure logged at `error` level with its `reason`; nothing is swallowed and no unhandled rejection can reach the process. `checkConnection()` keeps its never-throws contract.
  - **D1 in force:** `GET /instagram/status` carries no `@Roles`, so any authenticated user's poll can trigger an automatic login. That is the settled decision; the cooldown, the failure ceiling and the checkpoint block are the safeguards, and the non-blocking trigger above removes the one shared-resource cost the openness would otherwise have.
- `frontend/src/features/instagram-connection/ui/instagram-connection-body.tsx` — the expired copy says an automatic re-login has been started and the indicator may recover within a few minutes on its own (the status query refetches every 5 minutes), so nobody reads the still-red indicator as "the auto-login did nothing".
- Tests: extend `instagram-login.service.spec.ts`.
- `MEMORY.md`, `STRUCTURE.md` — record the new module layout and the auto-relogin policy.

**Acceptance criteria:**
- [ ] An expired session with valid credentials recovers by the following status poll, and the poll that triggered the attempt returns promptly (it does not wait for the login).
- [ ] At most one automatic attempt per 10 minutes regardless of poll frequency, including when several status polls arrive simultaneously.
- [ ] Automatic attempts stop after 3 consecutive failures and immediately on `checkpoint_required`; a manual login resets them.
- [ ] A manual `POST /login` runs even while the automatic path is inside its cooldown, over its failure ceiling, or checkpoint-blocked — and clears all three.
- [ ] The block and the counters survive a backend restart (read back from `app_setting`).
- [ ] `GET /status` never throws and never blocks on a login, whatever the login does; a failed automatic attempt is logged at `error` level with its reason and produces no unhandled promise rejection.
- [ ] Tests written and passing; lint + build green.

**Implementation outline:**
1. Cooldown and failure-counter logic with fake timers.
2. Wire the guard into the status route.
3. Update the expired copy, `MEMORY.md`, `STRUCTURE.md`.
4. Self-review + tests + verification.

**Test strategy:**
- Unit (Jest): a second call inside the cooldown does not hit the network; two `attemptAutomatic()` calls started in the same tick produce exactly one login; the cooldown holds even when the `app_setting` write is still pending (the in-memory stamp is the authority); the fourth consecutive failure is skipped; checkpoint blocks immediately; the block reloads from `app_setting` on a fresh service instance; a manual login runs inside the cooldown and past the ceiling and resets both; `GET /status` resolves without waiting for a login promise that never settles, and a rejecting attempt produces a logged error rather than an unhandled rejection.
- Manual: invalidate `instagram.sessionid` in the DB, reload the dashboard, watch the session restore itself.

---

## Assumptions (проверено)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | `updateCookieValues()` / `checkConnection()` exist and need no change | `Read backend/src/instagram/instagram.service.ts:154-247` | ✅ |
| 2 | `app_setting` stores arbitrary keys, so no migration is needed | `Read backend/src/settings/entities/app-setting.entity.ts` | ✅ |
| 3 | JWT rides in an httpOnly cookie, so `EventSource` can authenticate | `Read backend/src/auth/strategies/jwt.strategy.ts:10-14` | ✅ |
| 4 | The sealed-box and TOTP packages are not installed yet | `backend/package.json` dependencies | ✅ (absent — see 16 for which package) |
| 5 | No crypto-at-rest helper exists to reuse | `Grep "createCipheriv\|scrypt" backend/src` | ✅ (no hits) |
| 6 | No Tabs component exists, but `radix-ui` is installed | `ls frontend/src/shared/ui`, `frontend/package.json` | ✅ |
| 7 | No SSE anywhere yet — `@Sse` is a new pattern here | `Grep "@Sse\|EventSource" backend/src frontend/src` | ✅ (no hits) |
| 8 | `INSTAGRAM_CRED_KEY` is not in the env template | `Grep "INSTAGRAM" backend/.env.example` | ✅ (absent) |
| 9 | The dialog mounts `InstagramCookiesForm`, not `InstagramCookiesEditor` | `Read instagram-connection-dialog.tsx:24` | ⚠️ corrected in Phase 2 |
| 10 | `docker-compose.yml` feeds the backend from the **root** `.env`; `deploy.sh` never writes it | `Read docker-compose.yml:27`, `deploy.sh` | ⚠️ rollout step added |
| 11 | Node 22 is in use, so `Headers.getSetCookie()` is available | `node -v` → v22.19.0 | ✅ |
| 12 | `rxjs` is already a backend dependency, so `@Sse` needs no new package | `backend/package.json` | ✅ (7.8.1) |
| 13 | A global `JwtAuthGuard` + `ThrottlerGuard` (120 req/min) already cover every route | `Read backend/src/app.module.ts:44-49` | ✅ |
| 14 | `GET /instagram/status` has no `@Roles` — every authenticated user can call it | `Read backend/src/instagram/instagram.controller.ts:19-22` | ✅ settled as D1 (stays open) |
| 15 | Global `ValidationPipe` runs with `whitelist` + `forbidNonWhitelisted` | `Read backend/src/main.ts:12-18` | ✅ |
| 16 | `tweetnacl` provides `crypto_box_seal` | tweetnacl exposes `nacl.box` only; sealed boxes need BLAKE2b-24, which it does not ship and Node's `blake2b512` cannot emulate | ❌ corrected — `libsodium-wrappers` |
| 17 | The SPA image proxies `/api/` with nginx defaults | `Read frontend/nginx.conf:10-17` — no `proxy_buffering off`, no `proxy_read_timeout` | ❌ SSE would be buffered; location block added |
| 18 | `ENV.apiBaseUrl` is relative (`/api`) so `EventSource` is same-origin in prod | `Read frontend/src/shared/config/env.ts` | ✅ |
| 19 | `POST /login` + SSE are admin-only per the design spec | `Read docs/…-design.md:85-86` — plan had omitted `@Roles` | ❌ corrected |
| 20 | The Instagram dialog is reachable by non-admins | `Read router-provider.tsx:65`, `account-subscription.tsx:50` — opened from a session-expired error handler | ⚠️ dialog gated on `useIsAdmin()` (needed by D3) |
| 21 | `InstagramModule` is imported by five feature modules, not by `AppModule` | `Grep InstagramModule backend/src` | ✅ — providers stay declared once |
| 22 | `SettingsService` caches the table in-process and refreshes only on its own writes | `Read settings.service.ts:14-52` | ✅ — single-replica assumption recorded |
| 23 | `checkConnection()` needs `sessionid` + `csrftoken` + `ds_user_id` | `Read instagram.service.ts:200-206` | ⚠️ harvest criterion widened |
| 24 | The status query polls every 5 min with `refetchOnWindowFocus: false` | `Read queries.ts:5-23`, `query-client.ts` | ✅ |
| 25 | `@IsOptional()` is safe for the credentials DTO | class-validator skips validation for an explicit `null`, so `{"password": null}` reaches the service; the identical defect shipped and was fixed in `43b2ece` | ❌ corrected — reuse `WhenPresent()`, moved to `common/validation.ts` |
| 26 | The login response re-sends every cookie the harvest needs | `csrftoken` is set by the `device` step and is not re-sent by a login that did not change it | ❌ corrected — harvest reads the accumulated jar |
| 27 | An `=` location must precede the prefix block in `nginx.conf` | nginx resolves exact matches before prefix matches irrespective of order; the real gap was the missing `X-Forwarded-*` headers, which `ThrottlerGuard` keys on | ⚠️ corrected |
| 28 | `frontend/vite.config.ts` proxies `/api` in dev, so SSE is same-origin locally | `Read vite.config.ts:22-24` — `proxy: { '/api': … }` | ✅ (confirms the "only bites in Docker" claim) |
| 29 | Root `.env.example` exists for the compose stack | `ls .env.example` → present; `docker-compose.yml:27` `env_file: .env` | ✅ |
| 30 | CORS is origin-locked, so a cross-origin `EventSource` would fail | `Read main.ts:19-22` — `origin: FRONTEND_ORIGIN, credentials: true` | ✅ — same-origin `/api` is the only supported shape |
| 31 | The login can reuse the service's headers | `DESKTOP_UA`/`WEB_APP_ID`/`WEB_API_BASE` are module-scoped and **not exported**; `webHeaders()` is `private` and injects the stored `sessionid` via `cookieString()` | ❌ corrected — constants extracted to `instagram.constants.ts`, login builds its own header set |
| 32 | `nginx.conf` is baked into the SPA image, so editing it needs a rebuild | `Read frontend/Dockerfile:13` — `COPY nginx.conf /etc/nginx/conf.d/default.conf`; `deploy.sh:57` runs `up -d --build` | ✅ — no manual reload step needed |
| 33 | `backend/src/common/` must be created for `validation.ts` | `ls backend/src/common` — already exists with three files | ✅ — convention confirmed, no new directory |
| 34 | `instagram.constants.ts` is a free filename | `backend/src/common/instagram.constants.ts` already exists (validation regexes) and is imported by 6 files | ❌ corrected — new file named `instagram/device.constants.ts` |
| 35 | `libsodium-wrappers` / `otplib` load under the backend's module resolution | `backend/tsconfig.json:3,6` — `module: nodenext`, `esModuleInterop: true`, no `"type": "module"` in `package.json` → CJS emit; both packages ship CJS | ✅ |

---

## Out of scope (явно не делаем)

- Multiple Instagram accounts — one account, as today.
- Proxy support for the outbound login.
- Automating SMS/email 2FA codes — only TOTP is automatable.
- Removing the manual cookie editor; it stays as the escape hatch for checkpoints.

---

## Risks / Unknowns

- **Instagram returns `checkpoint_required` from the server IP** — reuse the stored device cookies and the constant User-Agent, log in only on expiry, keep the manual tab working, and stop automatic attempts the moment a checkpoint appears.
- **The account uses SMS/email 2FA**, making human-free login impossible — the flow says so explicitly; switching the account to TOTP is the fix.
- **Instagram changes the login contract** (private API) — `enc_password` is isolated in a pure module with its own tests, and the branch handling is one `switch` to amend.
- **ToS and ban risk** — the cooldown and failure ceiling cap attempt volume by design.
- **Instagram rotates the login contract more often than the read endpoints** — the `unknown_response` branch exists so an unrecognised body is reported as such instead of being mislabelled a wrong password, which would send an admin off changing credentials that are fine.

---

## Unresolved — требует решения человека

Review pass 1's items 1-3 have been **settled by the operator** and are now folded into the plan as D1 / D2 / D3 at the top. What remains:

1. **Phase 1 shipped alone** stores credentials that nothing can use yet, and the approved spec calls the whole thing "one vertical slice, single phase". If Phase 1 is deployed on its own, the credentials form must not promise auto-login in its copy — otherwise ship Phases 1+2 together.
2. **The first poll after an expiry still answers `expired`.** Phase 3 now starts the automatic attempt without blocking the response, so recovery is visible on the *following* poll (up to 5 minutes later) rather than in the same request. If an admin must see the healed status in the very request that triggered the login, the alternative is to await the attempt — but then `LOGIN_ATTEMPT_TIMEOUT_MS` has to drop below nginx's `proxy_read_timeout` **and** that timeout has to be raised for `/api/instagram/status`, and every dashboard poll blocks behind the login for as long as it runs. The manual «Войти» button already gives instant, step-by-step feedback, which is why the non-blocking version is the one in the plan.
3. **Datacenter IP.** Nothing in this plan changes the fact that the login originates from the server's IP, which the research flags as the single biggest `checkpoint_required` driver. If the first real attempt checkpoints, the decision to make is proxy vs. logging in from an admin's machine and pasting cookies — the manual tab stays as the escape hatch either way.

---

## Golden Rule compliance

- ✅ Каждая фаза production-ready и деплоится отдельно
- ✅ Нет stub/MVP/placeholder паттернов
- ✅ Vertical slices (vault → login → self-healing), не горизонтальные слои
- ✅ Тесты внутри каждой фазы, не отдельной фазой
- ✅ Claude-scale эстимация (часы, одна сессия)
