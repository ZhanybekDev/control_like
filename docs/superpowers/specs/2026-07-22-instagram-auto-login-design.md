# Instagram auto-login — design

Date: 2026-07-22
Research: [`.claude/research/instagram-auto-login.md`](../../../.claude/research/instagram-auto-login.md)

## Goal

Store Instagram credentials in the backend once, and let the server obtain a fresh
session by itself — no human pasting cookies. The admin opens the modal, presses one
button, and watches the login happen step by step.

## Non-goals

- Multiple Instagram accounts. One account, as today.
- Proxy support. If the host IP turns out to be challenged, that is a separate change.
- Automating SMS/email 2FA codes. Only TOTP can be automated (see Constraints).

## Constraints and risks

Stated plainly, because they shape the design:

- **Automated login violates Instagram's ToS.** The account carries a ban risk. The
  design therefore logs in as *rarely* as possible — only when the session is actually
  dead — rather than on a schedule.
- **`checkpoint_required` cannot be automated away.** When Instagram demands identity
  confirmation, a human must clear it in the Instagram app. The flow reports this
  explicitly and the manual cookie editor stays available as the escape hatch.
- **Only TOTP 2FA is automatable.** With a stored seed the backend generates codes
  forever. SMS/email 2FA makes human-free login impossible; the flow says so in plain
  language instead of hanging.
- **Device stability is the main lever on success.** Reusing `mid`, `ig_did`, `datr`
  and a constant User-Agent across logins is what keeps Instagram from treating each
  attempt as a new device.

## Architecture

Everything lands inside the existing `InstagramModule`. `InstagramService` is not
modified except for one new guarded call (see Auto re-login) — it keeps consuming
cookies exactly as it does now.

| File | Responsibility |
|---|---|
| `instagram/instagram-password.ts` (new) | Pure `enc_password` builder. No I/O, fully unit-testable. |
| `instagram/credential-cipher.ts` (new) | AES-256-GCM encrypt/decrypt of credentials at rest. |
| `instagram/instagram-login.service.ts` (new) | The login flow, attempt state, progress events. |
| `instagram/dto/update-credentials.dto.ts` (new) | Validation for the credentials form. |
| `instagram/instagram.controller.ts` | Four new routes (below). |
| `instagram/instagram.module.ts` | Registers the new providers. |

The contract between the new service and the old one is the one that already exists:

```
credentials → login → Record<cookieName, value>
                          ↓
              instagram.updateCookieValues()   ← unchanged
              instagram.checkConnection()      ← unchanged, verifies and returns @username
```

New dependencies: `tweetnacl` (NaCl sealed box — Node's `crypto` covers AES-GCM and
X25519 but not XSalsa20-Poly1305) and `otplib` (TOTP).

## Data model

Credentials live in the existing `app_setting` key/value table:

| Key | Contents |
|---|---|
| `instagram.login.username` | Plain text. |
| `instagram.login.password` | AES-256-GCM ciphertext, `iv:tag:data` base64. |
| `instagram.login.totp_seed` | AES-256-GCM ciphertext. Optional. |

The encryption key comes from a new env var `INSTAGRAM_CRED_KEY` (32 bytes, base64).
If a stored credential exists and the key is missing or the wrong length, the module
throws on boot with an explicit message — it does not fall back to plaintext and does
not silently skip the credential.

The eight cookie settings keep their current keys and their current meaning.

## API

| Route | Role | Behaviour |
|---|---|---|
| `GET /api/instagram/credentials` | admin | `{ username, hasPassword, hasTotp }`. Secrets are never returned. |
| `PATCH /api/instagram/credentials` | admin | Saves username / password / TOTP seed. Omitted fields stay unchanged; an empty string clears a field. |
| `POST /api/instagram/login` | admin | Starts an attempt, returns `202 { attemptId }`. Returns `409` if one is already running. |
| `GET /api/instagram/login/events` | admin | SSE stream for the current attempt. Every event carries the `attemptId`, so a client that reconnects can tell whether it is watching the attempt it started. |

The JWT already travels in an httpOnly cookie, so the browser's `EventSource` (with
`withCredentials`) authenticates against the SSE route with no extra work.

Attempt state is a single in-memory object on the service — one Instagram account, one
admin, no reason to persist it. A reopened modal re-subscribes and receives the steps
recorded so far, then continues live.

## Login flow

Each numbered step emits an SSE event `{ step, state: 'running' | 'done' | 'failed', message? }`,
which is exactly what the UI renders as a checklist.

1. **`credentials`** — read and decrypt username, password, TOTP seed. Missing username
   or password fails here with "Логин и пароль не заданы".
2. **`device`** — `GET /data/shared_data/` for `public_key`, `key_id`, `version`, and the
   fresh `csrftoken`. Any of `mid`, `ig_did`, `datr` we already hold are sent back on
   this request so Instagram sees the returning device.
3. **`encrypt`** — build `enc_password`: random 32-byte AES key, AES-256-GCM over the
   password with a zero 12-byte nonce and the unix timestamp as AAD, seal the AES key
   with `crypto_box_seal` against Instagram's public key, assemble
   `version(1) ‖ key_id ‖ len(sealed) ‖ sealed ‖ tag ‖ ciphertext`, base64, and prefix
   `#PWD_INSTAGRAM_BROWSER:{version}:{timestamp}:`.
4. **`authenticate`** — `POST /api/v1/web/accounts/login/ajax/` with the same
   `DESKTOP_UA` the service already uses. Response branches:
   - `authenticated: true` → step 6
   - `two_factor_required` → step 5
   - `checkpoint_required` → fail: "Instagram требует подтверждения входа — подтверди вход в приложении, затем вставь cookie вручную"
   - `authenticated: false` → fail: "Неверный пароль"
   - `user: false` → fail: "Пользователь не найден"
   - `429` → fail: "Instagram временно блокирует вход — попробуй позже"
5. **`two_factor`** — with a stored seed, generate a TOTP code and `POST
   /api/v1/web/accounts/login/ajax/two_factor/`. Without a seed, fail with "Аккаунт
   требует код из SMS или почты — автоматический вход невозможен".
6. **`harvest`** — parse `Set-Cookie` into the eight known fields, keeping previously
   stored device values for anything Instagram did not re-send, then
   `updateCookieValues()`.
7. **`verify`** — `checkConnection()`. `ok` closes the attempt as successful and the
   stream emits the resolved `@username`; anything else fails the attempt so a green
   checklist can never end on a dead session.

Errors are typed (`InstagramLoginError` with a `reason` field) and mapped to those
messages at the controller boundary. No step retries silently.

## Auto re-login

This is what makes the flow human-free after setup. `GET /api/instagram/status`
gains a guard: when `checkConnection()` reports `expired`, credentials are configured,
and the cooldown has elapsed, it runs a login attempt and re-checks before answering.
The dashboard already polls status, so a dead session heals on its own.

Guard rails, as named constants:

- `LOGIN_COOLDOWN_MS = 10 * 60 * 1000` — at most one automatic attempt per 10 minutes.
- `MAX_CONSECUTIVE_FAILURES = 3` — after three failures in a row, automatic attempts
  stop until an admin presses the button manually. This prevents hammering Instagram
  with a wrong password and getting the account flagged.
- A `checkpoint_required` failure disables automatic attempts immediately — retrying a
  checkpoint is exactly what escalates to a ban.

`checkConnection()` keeps its "never throws" contract; a failed automatic login turns
into the status message the UI already knows how to display.

## Frontend

The existing modal (`InstagramConnectionDialog`) becomes two tabs:

- **Автовход** (default) — `InstagramLoginPanel`: username / password / TOTP seed
  fields showing whether each is already set, a "Войти" button, and
  `InstagramLoginProgress` underneath: the live checklist driven by `EventSource`,
  one row per step with a spinner, a check, or a cross plus the error text.
- **Вручную** — the current `InstagramCookiesEditor`, untouched. It stays because a
  checkpoint makes it the only way through.

New API/query/mutation functions go in `entities/instagram` alongside the existing
ones. Loading, error and empty states are handled per the existing pattern.

## Testing

Backend (Jest, extending `instagram.service.spec.ts` conventions):

- `instagram-password.spec.ts` — `enc_password` structure against a fixed key, nonce
  and timestamp: prefix, version byte, key id, sealed-key length, decryptable payload.
- `credential-cipher.spec.ts` — round-trip, tampered ciphertext rejected, wrong-length
  key rejected.
- `instagram-login.service.spec.ts` — mocked `fetch` for each branch: success, TOTP,
  TOTP-required-without-seed, checkpoint, bad password, unknown user, 429; device
  cookies reused on the shared-data request; harvest merges stored device values;
  verify-fails-after-harvest marks the attempt failed.
- Cooldown and failure-count logic, including checkpoint disabling auto attempts.

Frontend (Vitest + RTL): credentials form validation and submit, progress checklist
rendering from a mocked event source, checkpoint error surfacing the manual tab.

## Rollout

- `INSTAGRAM_CRED_KEY` added to `backend/.env.example` with a generation command.
- No migration: `app_setting` already stores arbitrary keys.
- Manual cookie entry keeps working throughout, so there is no cutover moment.

## Scope

One vertical slice, single phase — backend login + credentials storage + modal with
live progress, shipped together. Nothing is deferred to a later pass.
