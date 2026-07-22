# Plan: Instagram auto-login

**Goal:** Store Instagram credentials in the backend and let the server obtain a valid session by itself — the admin presses one button, watches the login run step by step, and an expired session heals without a human.

**Context:** Today the only way to restore a session is pasting eight cookie values by hand, so every expiry blocks like/subscription checks until an admin is available. The design spec (`docs/superpowers/specs/2026-07-22-instagram-auto-login-design.md`) is approved.

**Research:** done — `.claude/research/instagram-auto-login.md` (2026-07-22). Node Instagram libraries are unmaintained since Aug 2024, so the login is written natively in TypeScript against the documented `enc_password` scheme and plugs into the `updateCookieValues()` / `checkConnection()` seam that already exists.

**Total estimate:** 4-5 hours / 1 session Claude Code

**Deployment note (read before Phase 1):** `deploy.sh` rsyncs code only — it never touches the server `.env`, and `docker-compose.yml` feeds the backend from the **root** `.env`. Because `INSTAGRAM_CRED_KEY` is read with `ConfigService.getOrThrow` at provider construction, the backend container will crash-loop after deploy unless the key is present in the server's root `.env` **first**. Order of operations for every environment: add the key → then deploy.

---

## Phase 1: Credentials vault

**Estimate:** 1 hour

**What changes:**
- `backend/src/instagram/credential-cipher.ts` — new. AES-256-GCM encrypt/decrypt, format `iv:tag:ciphertext` (base64 parts). Key read from `INSTAGRAM_CRED_KEY` via `ConfigService.getOrThrow`, rejected unless it decodes to exactly 32 bytes.
- `backend/src/instagram/instagram-credentials.service.ts` — new. `getSecrets()` → `{ username, password, totpSeed }` decrypted, `getStatus()` → `{ username, hasPassword, hasTotp }`, `update(dto)`. Settings keys `instagram.login.username`, `instagram.login.password`, `instagram.login.totp_seed`.
  - `SettingsService` has no `delete`, so "cleared" is stored as `''`. **Empty string means absent everywhere**: `getStatus()` reports `false`, `getSecrets()` returns `null` for that field. Never hand an empty password to the login flow.
  - Decryption failure (key rotated, ciphertext corrupted) throws `CredentialsUnreadableError` — it is **not** collapsed into "no credentials", because those two states need different admin actions.
- `backend/src/instagram/dto/update-credentials.dto.ts` — new. Three fields, `@IsOptional() @IsString() @MaxLength(512)`; an omitted field stays unchanged, an empty string clears it. The TOTP seed additionally gets `@Matches(/^[A-Za-z2-7=\s]*$/)` so a malformed base32 seed fails at save time instead of mid-login.
- `backend/src/instagram/instagram.controller.ts` — admin-only `GET /credentials` and `PATCH /credentials`.
- `backend/src/instagram/instagram.module.ts` — register the new providers.
- `.env.example` (root — the one `docker-compose.yml` reads) **and** `backend/.env.example` — `INSTAGRAM_CRED_KEY=` with `openssl rand -base64 32` in a comment. Both files, or prod boots without the key.
- `frontend/src/entities/instagram/{api,model}` — `credentials()` / `updateCredentials()`, `useInstagramCredentials()`, `useUpdateInstagramCredentials()`, types `InstagramCredentialsStatus`, `UpdateInstagramCredentials`.
- `frontend/src/features/instagram-connection/ui/instagram-credentials-form.tsx` — new. Username field; password and TOTP shown as «задан / не задан» with a change action; save button; error state. Secret inputs are `type="password"` with `autoComplete="new-password"`; the mutation sends only fields the admin actually touched.
- Tests: `credential-cipher.spec.ts`, `instagram-credentials.service.spec.ts`, `instagram-credentials-form.test.tsx`.

**Secret-handling rule (applies to every phase):** never log the DTO, the decrypted secrets, the login request body, or a raw Instagram response body. Logs carry the step name, the `reason`, and the HTTP status — nothing else. `credential-cipher` and the credentials service throw errors whose messages contain no plaintext.

**Acceptance criteria:**
- [ ] Saving credentials writes ciphertext to `app_setting` — the plaintext password never appears in the table.
- [ ] `GET /credentials` returns booleans only; no route or log emits the password or seed.
- [ ] A missing or wrong-length `INSTAGRAM_CRED_KEY` throws with an explicit message instead of storing plaintext.
- [ ] Omitted field preserves the stored value; empty string clears it, and a cleared field reads back as absent (`hasPassword: false`, `getSecrets().password === null`).
- [ ] A stored credential that fails to decrypt raises `CredentialsUnreadableError` — it never silently reads as "not configured".
- [ ] Non-admin gets 403 on both routes.
- [ ] `INSTAGRAM_CRED_KEY` is present in both `.env.example` files and in the server `.env` before deploy.
- [ ] Tests written and passing; lint + build green.

**Implementation outline:**
1. Cipher module with its round-trip and tamper tests.
2. Credentials service over `SettingsService`, then controller routes and DTO.
3. Frontend entity functions and the form, mounted in the existing modal.
4. Self-review + tests + verification.

**Test strategy:**
- Unit (Jest): round-trip, tampered ciphertext rejected, wrong key length rejected, partial-update semantics, cleared field reads as absent, decrypt-with-wrong-key raises `CredentialsUnreadableError`, `getStatus` never leaks secrets, and a spy on the Nest `Logger` is never called with the password or seed.
- Unit (Vitest/RTL): form submits only changed fields, shows «задан» for an existing password, surfaces API errors.
- Manual: save credentials, confirm ciphertext in `psql` and booleans in the response.

---

## Phase 2: One-button login with live progress

**Estimate:** 2-2.5 hours

**What changes:**
- `backend/src/instagram/instagram-password.ts` — new, pure. `buildEncPassword({ password, publicKey, keyId, version, timestamp })`: random 32-byte AES key → AES-256-GCM over the password with a zero 12-byte nonce and the timestamp as AAD → seal the AES key with `tweetnacl` sealed box → `version(1) ‖ keyId ‖ len(sealed) LE16 ‖ sealed ‖ tag ‖ ciphertext` → base64 → `#PWD_INSTAGRAM_BROWSER:{version}:{timestamp}:{payload}`.
- `backend/src/instagram/instagram-login.service.ts` — new. Runs the seven steps (`credentials`, `device`, `encrypt`, `authenticate`, `two_factor`, `harvest`, `verify`), holds the single in-memory attempt (`attemptId`, recorded events, terminal result) and an RxJS `Subject` for SSE. Fails with `InstagramLoginError` carrying `reason` ∈
  `no_credentials | credentials_unreadable | device_failed | checkpoint | bad_password | unknown_user | two_factor_unavailable | two_factor_failed | rate_limited | harvest_failed | network | verify_failed | unknown_response`.

  **HTTP transport (must be explicit — `fetch` keeps no cookie jar):**
  - The flow maintains its own in-memory cookie jar for the attempt. `GET /data/shared_data/` is sent with the stored device cookies (`mid`, `ig_did`, `datr`) and **without** `sessionid` / `ds_user_id` — a dead session on a login request is what invites a challenge.
  - The login `POST` carries `Cookie: csrftoken=…; mid=…; ig_did=…; datr=…` **and** the `X-CSRFToken` header with the fresh token from step `device`, plus the same `DESKTOP_UA`, `X-IG-App-ID`, `Origin`, `Referer` the service already sends. Without `X-CSRFToken` Instagram answers 403 and the flow would misread it.
  - `Set-Cookie` is read with `response.headers.getSetCookie()` (undici, Node 22 — the repo runs v22). `headers.get('set-cookie')` folds multiple cookies into one comma-joined string and would corrupt the harvest.
  - Every fetch gets `AbortSignal.timeout(15000)`, and the whole attempt gets a hard deadline (`LOGIN_ATTEMPT_TIMEOUT_MS = 60_000`) after which it fails with `network` and releases the attempt slot. A hung login must never pin the slot or hang `GET /status` (Phase 3).

  **Response branches (order matters):** check `user === false` → `unknown_user` **before** `authenticated === false` → `bad_password`, because Instagram returns both keys on an unknown user. `two_factor_required` → step 5. `checkpoint_required` (in `message` or in a `checkpoint_url` field) → `checkpoint`. HTTP 429 **or** a 200 body whose `message` is the "Please wait a few minutes before you try again" spam notice → `rate_limited` — that response is not a wrong password and must never be reported as one. Anything that matches none of the branches → `unknown_response` with the HTTP status in the message; no silent mapping to an existing reason (NO FALLBACKS).

- `backend/src/instagram/instagram.controller.ts` — `POST /login` (202 `{ attemptId }`, 409 while one runs — including while an *automatic* attempt runs, with a message saying so) and `@Sse('login/events')`.

  **Attempt slot (single-flight):** one slot serves both manual and automatic logins. It is claimed **synchronously** — set `running = true` and stamp `lastAttemptAt` before the first `await` — so two concurrent callers cannot both pass the check. A second caller either gets 409 (manual) or awaits the in-flight promise (automatic, Phase 3). A fresh `Subject` is created per attempt; the previous one is already completed.

  **SSE lifecycle:** `login/events` returns `concat(of(...recorded), subject)` built synchronously in the handler, so no event can slip between reading the snapshot and subscribing. The subject **completes** right after the terminal (`done`/`failed`) event. When Nest closes a completed stream the browser's `EventSource` auto-reconnects, so the panel calls `close()` on receiving a terminal event. Subscribing while no attempt is running, or after one finished, replays the recorded events and completes immediately instead of hanging the connection open.
- `backend/package.json` — add `tweetnacl`, `otplib`.
- `frontend/src/shared/ui/tabs.tsx` + export — new, built on the already-installed `radix-ui` package.
- `frontend/src/features/instagram-connection/ui/instagram-login-panel.tsx` — new. «Войти» button plus the live checklist fed by `EventSource(.../login/events, { withCredentials: true })`, one row per step with spinner / check / cross and the failure text.
- `frontend/src/features/instagram-connection/ui/instagram-connection-dialog.tsx` — two tabs: «Автовход» (credentials form + login panel) and «Вручную» (the existing `InstagramCookiesForm` — the fetching wrapper the dialog already mounts; `InstagramCookiesEditor` stays its child and is not touched).
- Tests: `instagram-password.spec.ts`, `instagram-login.service.spec.ts`, `instagram-login-panel.test.tsx`.

**Acceptance criteria:**
- [ ] With valid credentials the button ends with a green session and the `@username` resolved by `checkConnection()`.
- [ ] Stored `mid`, `ig_did`, `datr` are sent on the `/data/shared_data/` request, and values Instagram does not re-send are preserved on save.
- [ ] TOTP 2FA completes without human input; without a stored seed the attempt fails with the SMS/email message; a code Instagram rejects fails as `two_factor_failed`, not as a wrong password.
- [ ] Every reason in the taxonomy has its own Russian message; an unrecognised response fails as `unknown_response` carrying the HTTP status; no step retries silently and no branch falls through to another reason.
- [ ] The "wait a few minutes" 200-body and HTTP 429 both land on `rate_limited`.
- [ ] A harvest without a `sessionid` fails as `harvest_failed`; a harvest that verifies as `expired` marks the attempt failed — a green checklist cannot end on a dead session.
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
- Unit (Jest): `enc_password` prefix, version byte, key id, sealed-key length, decryptable payload; **every** reason in the taxonomy including `unknown_response`, `two_factor_failed`, `harvest_failed`, `device_failed` and the "wait a few minutes" body; `user:false` wins over `authenticated:false`; the login POST carries `X-CSRFToken` and omits `sessionid`; multi-cookie `getSetCookie()` harvest; device-cookie reuse; harvest merge; verify-fails path; 409 on a concurrent attempt with the slot claimed before any `await`; the attempt deadline releases the slot; SSE replay for a running and for a finished attempt.
- Unit (Vitest/RTL): checklist renders running/done/failed rows from a stubbed `EventSource` (jsdom has none — stub it on `globalThis`); the panel closes the stream on a terminal event; a checkpoint failure points the user at the manual tab.
- Manual: press «Войти» with real credentials, watch the checklist, confirm the indicator turns green.

---

## Phase 3: Self-healing session

**Estimate:** 45 minutes

**What changes:**
- `backend/src/instagram/instagram-login.service.ts` — `attemptAutomatic()`: logs in only when credentials exist, `LOGIN_COOLDOWN_MS = 10 * 60 * 1000` has elapsed since the last attempt, and `consecutiveFailures < MAX_CONSECUTIVE_FAILURES = 3`. A `checkpoint` reason sets a sticky block that only a manual `POST /login` clears. Success resets both counters.
  - It uses the **same single attempt slot** as `POST /login`. If an attempt is already in flight, `attemptAutomatic()` awaits it instead of starting a second one. The cooldown is stamped when the attempt *starts*, not when it ends, so concurrent status polls cannot slip past it.
  - The guard state (`lastAttemptAt`, `consecutiveFailures`, `checkpointBlocked`) is **persisted in `app_setting`** (`instagram.login.last_attempt_at`, `instagram.login.failures`, `instagram.login.blocked_reason`) and reloaded on boot. In-memory-only state resets on every restart, and a restarting container would resume hammering a checkpointed account — the exact behaviour the ceiling exists to prevent.
- `backend/src/instagram/instagram.controller.ts` — `GET /status` calls `checkConnection()` and, on `expired`, runs `attemptAutomatic()` before re-checking and answering. `checkConnection()` keeps its never-throws contract; the controller wraps `attemptAutomatic()` in a `try/catch` that logs the failure at `error` level with its `reason` and turns it into the status `message` — the error is surfaced, never swallowed. The 60 s attempt deadline bounds how long a status poll can block.
  - **Note:** `GET /instagram/status` carries no `@Roles`, so *any* authenticated user's poll can trigger an automatic login. The cooldown, the failure ceiling and the checkpoint block cap the blast radius, but see «Unresolved» below.
- `frontend/src/features/instagram-connection/ui/instagram-connection-body.tsx` — the expired copy says an automatic re-login is attempted, so the admin knows why the indicator may recover on its own.
- Tests: extend `instagram-login.service.spec.ts`.
- `MEMORY.md`, `STRUCTURE.md` — record the new module layout and the auto-relogin policy.

**Acceptance criteria:**
- [ ] An expired session with valid credentials recovers on the next status poll.
- [ ] At most one automatic attempt per 10 minutes regardless of poll frequency, including when several status polls arrive simultaneously.
- [ ] Automatic attempts stop after 3 consecutive failures and immediately on `checkpoint_required`; a manual login resets them.
- [ ] The block and the counters survive a backend restart (read back from `app_setting`).
- [ ] `GET /status` never throws, whatever the login does, and a failed automatic attempt is logged at `error` level with its reason.
- [ ] Tests written and passing; lint + build green.

**Implementation outline:**
1. Cooldown and failure-counter logic with fake timers.
2. Wire the guard into the status route.
3. Update the expired copy, `MEMORY.md`, `STRUCTURE.md`.
4. Self-review + tests + verification.

**Test strategy:**
- Unit (Jest): a second call inside the cooldown does not hit the network; two `attemptAutomatic()` calls started in the same tick produce exactly one login; the fourth consecutive failure is skipped; checkpoint blocks immediately; the block reloads from `app_setting` on a fresh service instance; a manual login resets the counters; status stays a valid object when login throws.
- Manual: invalidate `instagram.sessionid` in the DB, reload the dashboard, watch the session restore itself.

---

## Assumptions (проверено)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | `updateCookieValues()` / `checkConnection()` exist and need no change | `Read backend/src/instagram/instagram.service.ts:154-247` | ✅ |
| 2 | `app_setting` stores arbitrary keys, so no migration is needed | `Read backend/src/settings/entities/app-setting.entity.ts` | ✅ |
| 3 | JWT rides in an httpOnly cookie, so `EventSource` can authenticate | `Read backend/src/auth/strategies/jwt.strategy.ts:10-14` | ✅ |
| 4 | `tweetnacl` and `otplib` are not installed yet | `backend/package.json` dependencies | ✅ (absent) |
| 5 | No crypto-at-rest helper exists to reuse | `Grep "createCipheriv\|scrypt" backend/src` | ✅ (no hits) |
| 6 | No Tabs component exists, but `radix-ui` is installed | `ls frontend/src/shared/ui`, `frontend/package.json` | ✅ |
| 7 | No SSE anywhere yet — `@Sse` is a new pattern here | `Grep "@Sse\|EventSource" backend/src frontend/src` | ✅ (no hits) |
| 8 | `INSTAGRAM_CRED_KEY` is not in the env template | `Grep "INSTAGRAM" backend/.env.example` | ✅ (absent) |
| 9 | The dialog mounts `InstagramCookiesForm`, not `InstagramCookiesEditor` | `Read instagram-connection-dialog.tsx:24` | ⚠️ corrected in Phase 2 |
| 10 | `docker-compose.yml` feeds the backend from the **root** `.env`; `deploy.sh` never writes it | `Read docker-compose.yml:27`, `deploy.sh` | ⚠️ rollout step added |
| 11 | Node 22 is in use, so `Headers.getSetCookie()` is available | `node -v` → v22.19.0 | ✅ |
| 12 | `rxjs` is already a backend dependency, so `@Sse` needs no new package | `backend/package.json` | ✅ (7.8.1) |
| 13 | A global `JwtAuthGuard` + `ThrottlerGuard` (120 req/min) already cover every route | `Read backend/src/app.module.ts:44-49` | ✅ |
| 14 | `GET /instagram/status` has no `@Roles` — every authenticated user can call it | `Read backend/src/instagram/instagram.controller.ts:19-22` | ⚠️ see Unresolved |
| 15 | Global `ValidationPipe` runs with `whitelist` + `forbidNonWhitelisted` | `Read backend/src/main.ts:12-18` | ✅ |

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

These are deliberately **not** patched into the plan; each is a product/security call, not a mechanical fix.

1. **Who may trigger an automatic login.** `GET /instagram/status` is open to every authenticated user (assumption 14), so Phase 3 lets any logged-in user's dashboard poll start an Instagram login. Options: (a) leave it — the cooldown/ceiling bound it; (b) trigger `attemptAutomatic()` only when the caller is an admin; (c) move the trigger to a scheduled job so it is not user-reachable at all. Pick before Phase 3.
2. **Pre-existing leak: `GET /instagram/cookies` is not admin-only** and returns the raw `sessionid` to any authenticated user. Out of this plan's scope, but it undercuts the point of encrypting credentials at rest — decide whether to fix it here or open a separate task.
3. **`INSTAGRAM_CRED_KEY` mandatory always vs only when credentials exist.** The plan uses `ConfigService.getOrThrow` (hard boot failure, matches NO FALLBACKS); the design spec says the module throws "if a stored credential exists". The strict reading is implemented — confirm it, since it makes the key a required env var for every environment from Phase 1 onward.
4. **Phase 1 shipped alone** stores credentials that nothing can use yet, and the approved spec calls the whole thing "one vertical slice, single phase". If Phase 1 is deployed on its own, the credentials form must not promise auto-login in its copy — otherwise ship Phases 1+2 together.

---

## Golden Rule compliance

- ✅ Каждая фаза production-ready и деплоится отдельно
- ✅ Нет stub/MVP/placeholder паттернов
- ✅ Vertical slices (vault → login → self-healing), не горизонтальные слои
- ✅ Тесты внутри каждой фазы, не отдельной фазой
- ✅ Claude-scale эстимация (часы, одна сессия)
