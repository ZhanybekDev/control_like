# Plan: Employees log in by PIN

**Goal:** An employee logs in with their 14-digit passport PIN (ПИН) + password. Any account that has a PIN automatically gets a login (shared default password `123456`, forced change on first login); no PIN → no login. Admins keep username + password.

**Context:** Today a login `user` is created **only** for an account that has a Telegram username (`accounts.ensureLogin` → "No Telegram username → no login"), and login is by username. Employees have PINs, not Telegram, so on prod **zero regular employees can log in** (the only 3 logins are admins). This moves the login-provisioning trigger to "the account has a PIN" and adds the PIN as a login identifier — reusing the existing default-password / forced-change mechanism and the existing `account → user` mapping. No schema change.

**Research:** skipped — modification of existing auth + provisioning logic across existing modules; reuses `PIN_REGEX`, `loginUsernameFor`, `ensureLogin`, and the default-password provisioning already in `users.service`. No new dependency, no new pattern.

**Total estimate:** ~2 hours / single session Claude Code

---

## Phase 1: Employees log in by PIN

**Estimate:** ~2 hours

**What changes:**
- `backend/src/users/users.service.ts` — rename `ensureForTelegramUsername(username)` → `ensureLoginUser(username)`. It is already generic: it provisions a `user` with the given (lowercased) username, `DEFAULT_PASSWORD = '123456'`, `mustChangePassword = true`, idempotently (swallows the unique-violation race). Only the name is Telegram-specific; rename **every** reference: the production caller `accounts.service.ts:50`, the Jest mock `accounts.service.spec.ts:48` (`ensureForTelegramUsername: jest.fn()` → `ensureLoginUser: jest.fn()` — otherwise the mock stops stubbing the renamed method and the accounts spec throws `ensureLoginUser is not a function`), and the `describe` block + its three call sites in `users.service.spec.ts:124,133,149,155`.
- `backend/src/accounts/accounts.service.ts` —
  - `ensureLogin(account)` (already called after `create` `:144`, `linkTelegramChatByUsername` `:245`, and `update` `:285`) now provisions when the account has a Telegram username **or a PIN**: `if (account.telegramUsername || account.pin) await this.users.ensureLoginUser(this.loginUsernameFor(account))`. Because it already runs on those three write paths, setting a PIN through account creation (incl. **submission approval**, which calls `accounts.create` with `pin`), Telegram linking, or admin edit (`update`) creates the login with no further wiring. No PIN and no Telegram → still no login. **Note:** `updateMyProfile` (self-service profile edit) can set a PIN but does **not** call `ensureLogin` — this is intentionally left as-is, because reaching that endpoint requires an authenticated session, so the caller already has a login, and `loginUsernameFor` prefers their existing (Telegram) login username.
  - new `findLoginUsernameByPin(pin: string): Promise<string | null>` — `accountsRepository.find({ where: { pin } })`; exactly one match → `loginUsernameFor(account)`; 0 or ≥2 → `null` (fail-closed; a PIN must never resolve to an ambiguous login).
- `backend/src/auth/auth.service.ts` — `validateCredentials(identifier, password)`:
  - strip whitespace: `const cleaned = identifier.replace(/\s/g, '')`. **Required** — registration/account DTOs store the PIN with spaces stripped (`normalizePin`) and the UI teaches the spaced form `"1234 5678 9012 34"`, but the login DTO only trims the ends, so without this a spaced PIN would be misread as a username and fail.
  - if `PIN_REGEX.test(cleaned)` (import from `../common/pin.constants`) → `login = await accounts.findLoginUsernameByPin(cleaned)`; if `login === null` throw the generic error; else look it up.
  - else → treat the (trimmed, lowercased) `identifier` as the username.
  - then the existing `users.findByUsernameWithPassword(login)` + `bcrypt.compare`. Every failure — unknown/ambiguous PIN, unknown username, wrong password — throws the **same** `UnauthorizedException('Invalid username or password')`.
- `backend/src/auth/auth.module.ts` — import `AccountsModule` (it `exports: [AccountsService]`) so `AuthService` can inject `AccountsService`. Verified no cycle: `AccountsModule` imports `InstagramModule`, `SettingsModule` and `UsersModule`, but **none** of those (nor anything transitively reachable from them) imports `AuthModule` — `AuthModule` is imported only by the root `app.module.ts`. So `AuthModule → AccountsModule` closes no loop.
- `backend/src/auth/auth.controller.ts` — unchanged; still passes `dto.username` (the raw typed value) to `validateCredentials`.
- `backend/src/auth/dto/login.dto.ts` — unchanged; the wire field stays `username` (now "the identifier you type"). Its `≤64` / lowercase transform is safe for a PIN.
- `frontend/src/features/login/ui/login-form.tsx` — relabel «Логин» → «ПИН», add a one-line hint that administrators enter their login here, `autoComplete="off"`, keep sending `{ username, password }`.
- Tests:
  - `backend/src/users/users.service.spec.ts` — the renamed `ensureLoginUser` still provisions a user with the default password + must-change, and is idempotent.
  - `backend/src/accounts/accounts.service.spec.ts` — `ensureLogin` provisions when the account has a PIN (no Telegram), and does **not** when it has neither; `findLoginUsernameByPin` returns the login for one match and `null` for zero/two matches.
  - `backend/src/auth/auth.service.spec.ts` — inject an `AccountsService` mock: a PIN (including the spaced form) resolves to a user and logs in; the username path still works; wrong password, unknown PIN, ambiguous PIN and unknown username all throw the identical message.
  - `frontend/src/features/login/ui/login-form.test.tsx` (new) — the field is labelled «ПИН»; submitting sends the typed value under `username`.

**Acceptance criteria:**
- [ ] An admin who sets a PIN on an account (or approves a submission that carries a PIN) causes a login `user` to be auto-created: role `user`, password `123456`, `mustChangePassword = true`.
- [ ] That employee logs in with **PIN + `123456`**, is forced to change the password, and thereafter logs in with **PIN + their own password**.
- [ ] A PIN entered with spaces (`1234 5678 9012 34`) logs in — the whitespace is stripped before detection.
- [ ] An account with no PIN (and no Telegram) has no login and cannot log in.
- [ ] `admin` still logs in with username + password.
- [ ] A PIN matching 0 accounts, or ≥2 accounts, → 401 with the generic message (fail-closed; never picks one).
- [ ] Wrong password → 401, byte-identical message to an unknown identifier.
- [ ] No migration; existing rows untouched. (Only 1 current account has a PIN and it is already a login; the other 40 gain logins when an admin gives them a PIN.)
- [ ] The login field reads «ПИН».
- [ ] Tests written and passing; lint + build green on backend and frontend.

**Implementation outline:**
1. Rename `ensureForTelegramUsername` → `ensureLoginUser`; update callers; extend its spec.
2. `accounts.ensureLogin` PIN-or-Telegram trigger + `findLoginUsernameByPin`; specs for provisioning-on-pin and the 1/0/2 lookup.
3. Import `AccountsModule` into `AuthModule`; add the PIN branch to `validateCredentials` (whitespace strip + `PIN_REGEX` + fail-closed + single generic error); auth spec for every path.
4. Relabel the login form; add its test.
5. Self-review + lint/build/test both sides.

**Test strategy:**
- Unit (Jest): `ensureLoginUser` provisioning + idempotency; `ensureLogin` triggers on pin, skips on neither; `findLoginUsernameByPin` for one/zero/duplicate; `validateCredentials` PIN path (incl. spaced input), username path, and each failure mode asserting the same message.
- Unit (Vitest/RTL): the login form renders «ПИН» and submits the entered value under `username`.
- Manual (post-deploy, live): on https://ssi-dev.com, set a PIN on a test account as admin, confirm the employee can log in with that PIN + `123456` and is forced to change it; confirm `admin` still logs in; confirm a spaced PIN works and a wrong PIN gives the generic error. Remove the test account afterwards.

---

## Assumptions (проверено)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | `ensureLogin` runs after `create` (144), `linkTelegramChatByUsername` (245), `update` (285) — **not** `updateMyProfile` — and today only provisions on Telegram | `accounts.service.ts:48-52, 144, 245, 285`; `updateMyProfile:198-225` has no `ensureLogin` | ✅ (the three account-write paths that matter enable provisioning; self-edit path needs no login creation) |
| 2 | `ensureForTelegramUsername` is generic (default pw + must-change + idempotent) | `users.service.ts:106-127` | ✅ (rename only) |
| 3 | `loginUsernameFor = telegramUsername ?? username` covers the pin-only (Instagram-handle) case | `accounts.service.ts:57-59` | ✅ |
| 4 | `account.pin` exists, nullable, **not** unique | `account.entity.ts:38-39`; no unique/index on pin | ✅ (drives fail-closed) |
| 5 | Registration & account DTOs store the PIN whitespace-stripped; the login DTO does **not** strip inner spaces | `pin.constants.ts:8-9` vs `login.dto.ts` `normalizeUsername` | ✅ (drives the whitespace fix) |
| 6 | `PIN_REGEX = /^\d{14}$/` reusable | `pin.constants.ts` | ✅ |
| 7 | `AuthModule` doesn't import `AccountsModule`; `AccountsModule` exports the service; no cycle | `auth.module.ts` (imports UsersModule only); `accounts.module.ts:10-20` (imports Instagram/Settings/Users, exports AccountsService); `grep -rn AuthModule src` → only `app.module.ts` imports it | ✅ (AuthModule→AccountsModule closes no loop) |
| 8 | Only admins can log in today (3 users, all admin, 1 with a pin) | prod DB query | ✅ (this plan is what lets employees log in) |
| 9 | `admin` has no account/pin → keeps the username path | prod: `admin` has_pin=f | ✅ |
| 10 | Controller passes `dto.username` (raw typed value) | `auth.controller.ts:33-36` | ✅ |

---

## Out of scope (явно не делаем)

- Renaming the wire field `username` → `login`/`identifier` — no functional gain, ripples through the frontend api/types.
- A `UNIQUE` index on `account.pin` — existing data may hold duplicate/null pins; ambiguity is handled at query time (fail-closed). A unique index can come later once data is validated.
- A dedicated admin "set password" per employee — the shared default + forced change is the chosen onboarding.
- Backfilling logins for the 40 pin-less accounts — by design they have no login until an admin gives them a PIN.
- Changing how PINs are collected — registration/account schema untouched.

---

## Risks / Unknowns

- **`account.pin` not unique** — two accounts could share a PIN. Mitigation: `findLoginUsernameByPin` returns null on ≥2 matches, so an ambiguous PIN fails rather than logging into an arbitrary account.
- **Login-username collision** — account A (Telegram `x`) and account B (Instagram `x`, no Telegram) both map to login `x`. `ensureLoginUser` is idempotent (no duplicate row), and `findByLoginUsername` already guards reads with `telegramUsername IS NULL`. Pre-existing latent edge, not introduced here; noted, not solved in this slice.
- **Timing enumeration** — an unknown PIN returns before bcrypt runs, a wrong password after; a PIN could be probed by timing. This is the **same** pattern the code already has for unknown usernames, so no new class of leak. The plan claims only an identical *message*, not timing-safety; a dummy-bcrypt equaliser is a possible later hardening, out of scope here.
- **Circular dependency** — verified absent (`AccountsModule` imports only `UsersModule`).

---

## Golden Rule compliance

- ✅ Одна production-ready вертикальная фаза (весь сценарий «сотрудник входит по ПИН»: провижининг логина + auth + frontend + тесты)
- ✅ Нет stub/MVP/placeholder
- ✅ Vertical slice, не горизонтальные слои
- ✅ Тесты внутри фазы
- ✅ Claude-scale эстимация (~2 часа, одна сессия)
