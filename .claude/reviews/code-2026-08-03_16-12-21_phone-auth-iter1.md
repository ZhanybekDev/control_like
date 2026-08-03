# Code Review — phone-auth (iteration 1)

**Timestamp:** 2026-08-03 16:12:21
**Verdict:** `NEEDS_FIX`
**Iteration:** 1 of max 2
**Files reviewed:** 15 code files (+664 / -51), 2 new
**Blocking findings:** 0
**Critical findings:** 3
**Minor findings:** 4
**Hard Rules violations:** 1

Scope: sign-in by WhatsApp number + first-login wizard (PIN / Telegram / password).
The fund and monitoring changes were reviewed separately and are already fixed.

---

## Files Reviewed

| File | Callers / context checked |
|---|---|
| `backend/src/auth/auth.service.ts` | ✅ `validateCredentials` called only by `AuthController.login`; `toSessionUser` by login + me |
| `backend/src/auth/auth.controller.ts` | ✅ `/setup` sits behind the global JwtAuthGuard (no `@Public`) |
| `backend/src/auth/auth.types.ts` | ✅ `AuthenticatedUser` still built by `JwtStrategy`; `SessionUser` only on login/me |
| `backend/src/auth/dto/complete-setup.dto.ts` | ✅ mirrors `create-account.dto.ts` normalisation |
| `backend/src/accounts/accounts.service.ts` | ✅ all 4 `ensureLogin`/`syncLogin` sites inspected |
| `backend/src/users/users.service.ts` | ✅ `renameLogin` new; `ensureLoginUser` unchanged |
| `frontend/.../login-form.tsx`, `account-setup-dialog.tsx`, session entity, `env.ts` | ✅ dialog mounted once, in `router-provider.tsx` |

---

## Findings by Dimension

### D1. Correctness
**C2** — the wizard can lock a user out of the app entirely.

### D2. Integration
Clean, and the risky part was verified rather than assumed: renaming a login does **not**
break the live session, because `JwtStrategy.validate` resolves by `payload.sub` (id), not
by username (`jwt.strategy.ts:31`). Ordering in `completeSetup` is correct — the PIN is set
before the Telegram handle, since the rename invalidates lookups by the old key.

### D3. Performance
`ensureLoginUser` now runs on **every** login attempt, including PIN logins whose login
already exists — one extra indexed SELECT per sign-in. Negligible at this scale; noted only
so it is a known cost rather than an accident.

### D4. Error Handling
**C3** — two check-then-write races surface as 500s instead of their intended 409s.

### D10. Security
**C1** — every employee is now reachable with a guessable password.

### D11. Test Coverage
26 backend auth cases + 10 dialog + 7 login-form cases; every new branch is covered,
including the rename (password/role preservation, taken key → 409, no-op). **M3** — no test
pins that a *failed* login still provisions a login row, which is the behaviour C1 rests on.

---

## Critical Findings

### C1. One unauthenticated request makes any employee sign-in-able with `123456`
- **Dimension:** 10 (Security)
- **Severity:** Critical
- **Where:** `backend/src/auth/auth.service.ts:36-45`
- **Problem:** `ensureLoginUser(login)` runs **before** the password is checked. Anyone who
  knows an employee's WhatsApp number can POST it to `/auth/login`; the login row is created
  with the shared default `123456`, and the very same request authenticates them.

  ```ts
  await this.users.ensureLoginUser(login);          // creates with DEFAULT_PASSWORD
  const user = await this.users.findByUsernameWithPassword(login);
  const passwordMatches = await bcrypt.compare(password, user.passwordHash);
  ```

  Before this change, the 39 employees with no PIN and no Telegram had **no login row at
  all** — they were unreachable by any credential. The reachable population went from 1
  account to 40, keyed on a phone number, which is not secret.
- **Why rate limiting does not cover it:** the global `ThrottlerGuard`
  (`app.module.ts:28-29`) allows 120 requests/minute. This is not a brute-force — the
  password is *known*, so one request per victim is enough.
- **Status — deliberate, and out of a reviewer's remit to overturn:** the default-password
  model was chosen explicitly, twice, and the forced wizard is the agreed mitigation. This is
  recorded so the exposure is a decision on file rather than an oversight. **Not auto-fixed:**
  every real remedy changes the sign-in UX that was specified.
- **Cheapest remedy if wanted:** require a second known-only-to-the-employee field on the
  *first* phone sign-in. `birthDate` is populated for **all 40** active accounts (verified),
  so it costs one extra input on one screen and closes the hole without touching the PIN path.

### C2. A person without Telegram is locked out of the whole app
- **Dimension:** 1 (Correctness) / 6 (Failure Mode)
- **Severity:** Critical
- **Where:** `frontend/src/features/account-setup/ui/account-setup-dialog.tsx:36-48, 61-67`
- **Problem:** `mustSetTelegram` opens the dialog, and the dialog is deliberately
  non-dismissible — `hideClose`, Escape prevented, outside-click prevented. The submit
  button requires `telegramOk`, which requires a valid 5–32 char handle. There is no skip.

  So an employee who does not use Telegram, or who does not know their handle at that
  moment, cannot dismiss the dialog and cannot submit it. They cannot reach any page of the
  application. The PIN and password steps are legitimately mandatory — you cannot sign in
  again without them — but Telegram is a *nice-to-have* for notifications, and blocking on it
  converts a missing convenience into a hard lockout.
- **Suggested fix:** keep the field and the nudge, add a «Заполню позже» secondary action
  that submits with `telegramUsername: undefined`. PIN and password stay required.

### C3. Check-then-write races report 500 instead of 409
- **Dimension:** 4 (Error Handling)
- **Severity:** Critical
- **Where:** `backend/src/users/users.service.ts` (`renameLogin`) and
  `backend/src/accounts/accounts.service.ts` (`setPin`)
- **Problem:** Both read, then write, with no transaction and no unique-violation handling:

  ```ts
  const taken = await this.users.findOne({ where: { username: newName } });
  if (taken) throw new ConflictException(...);
  await this.users.update({ id: existing.id }, { username: newName });   // may still violate
  ```

  Two people completing the wizard with the same handle (or the same PIN) in the same moment
  both pass the check, and the loser gets a raw Postgres unique violation surfaced as a 500
  with no usable message — instead of the 409 the code went out of its way to produce.
  `ensureLoginUser` already models the correct treatment (`isUniqueViolation` → swallow).
- **Suggested fix:** wrap both writes in try/catch and convert `isUniqueViolation` into the
  same `ConflictException` the pre-check throws. `isUniqueViolation` already exists in both
  files' modules.

---

## Hard Rules Violations

### H1. No research document
- **Rule source:** `CLAUDE.md` §0 "Не изобретай велосипед — сначала research"
- **Where:** `.claude/research/` — nothing for phone auth
- **Violation:** This is the third feature in the session; the previous two closed the rule
  with a written file, so consistency leaves this one open. It is also the task where the
  rule's intent *did* apply — the reuse of `shared/lib/phone.ts` (mask, regex, validator) and
  `common/telegram.constants.ts` avoided hand-rolling an input mask, and the `loginUsernameFor`
  investigation is exactly the kind of finding worth recording.
- **Suggested fix:** write `.claude/research/phone-auth.md`.

---

## Minor Findings

- **M1** `auth.service.ts:40` — `ensureLoginUser` runs on every sign-in, including PIN
  logins that already have a login. One redundant SELECT per attempt.
- **M2** `accounts.service.ts` — `findLoginUsernameByPhone` ignores `isActive`, so a
  deactivated employee can still sign in. Mirrors the pre-existing `findLoginUsernameByPin`
  gap deliberately; fixing both is a separate, deliberate change. Already raised with the user.
- **M3** No test asserts that a *failed* password attempt still leaves a provisioned login
  row behind. That side effect is the mechanism behind C1 and should be pinned either way.
- **M4** `env.ts` — `VITE_TELEGRAM_BOT_USERNAME` defaults to `''` and the link silently
  disappears. Correct behaviour (better than `t.me/undefined`), but it is a silent
  degradation; the empty case deserves the same explicit comment the code gives elsewhere.

---

## Blast Radius Analysis

This is the authentication path — the highest-blast-radius area in the product. The mitigating
factor is that the changes are additive: PIN sign-in behaves exactly as before (same resolver,
same failure message, same 401 shape), and all 8 pre-existing `validateCredentials` tests pass
untouched. The genuinely new risk surfaces are C1 (who can sign in) and the login rename, which
touches `update()` and `linkTelegramChatByUsername()` used by the admin UI and the bot — both
now covered by `renameLogin` tests, and verified live end-to-end (one row, password and role
preserved). C2 is a front-end lockout, recoverable by an admin setting a Telegram handle in the
DB, but not by the user.

---

## Verdict Rationale

C2 is a hard lockout reachable by a normal user with no escape hatch, and C3 turns two
deliberate 409s into 500s under concurrency. C1 is a real and material security regression, but
it is the trade-off the user explicitly chose; the reviewer's job there is to record it and cost
the alternative, not to quietly redesign sign-in. Integration, the rename, and the session
shape are sound and were verified against source rather than assumed.

---

## Next Action

**NEEDS_FIX** → ship-it iteration 2: fix C2 (skip action) and C3 (unique-violation handling),
close H1, add M3's test. C1 stays open as a documented decision for the user, with the
birth-date remedy costed.
