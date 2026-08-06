# Code Review — pin-login (iteration 1)

**Timestamp:** 2026-07-24 15:40:47
**Verdict:** `NEEDS_FIX`
**Iteration:** 1 of max 2
**Files reviewed:** 8 (5 source + 3 spec) + 1 frontend
**Lines changed:** +247 / -21 (source + specs)
**Blocking findings:** 0
**Critical findings:** 1
**Minor findings:** 2
**Hard Rules violations:** 0

---

## Files Reviewed

| File | Changes | Context checked |
|---|---|---|
| `backend/src/auth/auth.service.ts` | +32 / -6 | ✅ caller `auth.controller.ts:33`; `PIN_REGEX` source; DTO normalization |
| `backend/src/auth/auth.module.ts` | +2 | ✅ full DI graph — `grep AuthModule` → only `app.module.ts` imports it |
| `backend/src/accounts/accounts.service.ts` | +14 / -3 | ✅ `ensureLogin` callers (create/link/update); `loginUsernameFor` |
| `backend/src/users/users.service.ts` | +6 / -6 | ✅ rename, sole prod caller `accounts.service.ts:51` |
| `backend/src/*/*.spec.ts` (3) | +195 | ✅ read; all mock services |
| `frontend/src/features/login/ui/login-form.tsx` | +5 / -2 | ✅ payload contract `LoginPayload` |

---

## Findings by Dimension

### D1. Correctness — Clean
PIN branch: whitespace-strip → `PIN_REGEX` → fail-closed `findLoginUsernameByPin` → single generic `UnauthorizedException` on every miss. Username path unchanged. Verified against `auth.controller.ts:33` (passes DTO-normalized `dto.username`).

### D2. Integration — see C1
The `ensureLogin` trigger change is consistent with all three callers (`create:144`, `linkTelegramChatByUsername:245`, `update:285`) — `loginUsernameFor` prefers Telegram, so Telegram-registration behavior is unchanged; pin-only accounts now key the login by the Instagram handle. **But** the new module edge `AuthModule → AccountsModule` was never booted by any executed test (see C1).

### D6. Failure Mode / Blast Radius — see C1
A module-graph change has total-outage blast radius: if NestJS cannot resolve the graph, `app.init()` throws and **every** route is down, not just login.

### D10. Security — Clean
Fail-closed on ambiguous/unknown PIN; identical error message on all failure modes (timing-enumeration is the pre-existing pattern for unknown usernames, no new leak class — explicitly not over-claimed). No secrets, no injection surface (`find({where:{pin}})` is parameterized; `pin` is always 14 digits post-regex).

### D11. Test Coverage — strong, one gap (C1)
Backend units cover every path: PIN resolution incl. spaced form, username path, provisioning-on-PIN, `findLoginUsernameByPin` 1/0/2-match, and every 401 mode asserting the identical message. Frontend covers the «ПИН» label + payload. Gap: **no executed test instantiates the real DI graph** — all use mocked `AccountsService`/`UsersService`.

---

## Critical Findings

### C1. New `AuthModule → AccountsModule` module edge never booted in verify
- **Dimension:** 2 (Integration), 6 (Blast Radius), 11 (Test Coverage)
- **Severity:** Critical
- **Where:** `backend/src/auth/auth.module.ts:5,14` (new import) — validated only by `backend/test/app.e2e-spec.ts`, which was **not run**.
- **Problem:** ship-it's verify ran `npx jest`, whose config is `rootDir: src`, `testRegex: .*\.spec\.ts$` — so it never picked up `backend/test/app.e2e-spec.ts` (the only test that does `Test.createTestingModule({imports:[AppModule]})` + `app.init()`, fully resolving the DI graph). Every unit test injects a **mocked** `AccountsService`, so nothing exercised the real wiring where `AuthService` now depends on the concrete `AccountsService` exported by `AccountsModule` (which itself pulls in `InstagramModule`, `SettingsModule`, `UsersModule`).
- **Evidence:**
  ```
  package.json → "test": "jest",  "test:e2e": "jest --config ./test/jest-e2e.json"
  jest.rootDir: src   jest.testRegex: .*\.spec\.ts$
  app.e2e-spec.ts:11-16 → imports:[AppModule]; app.init()   ← boots full DI graph, NOT run
  ```
- **Why not BLOCKING:** static analysis is reassuring — `grep -rn AuthModule src` shows `AuthModule` is imported **only** by the root `app.module.ts`; nothing in `AccountsModule`'s dependency tree imports `AuthModule`, so the graph is acyclic and needs no `forwardRef`. Boot failure is therefore unlikely. But "unlikely" ≠ "verified," and the verification is one command against a total-outage failure mode.
- **Suggested fix (ship-it iter 2):** run `npm run test:e2e` (or otherwise boot `AppModule`) and confirm `app.init()` resolves. If green, C1 is discharged with evidence. If it fails on a resolver/cycle, add the necessary module wiring (`exports`/`forwardRef`) before re-verify.

---

## Minor Findings

- **M1** `backend/src/auth/auth.service.ts:55-58` — A login username that is **exactly 14 digits** is always interpreted as a PIN by `resolveLogin`, so it can never be matched via the username path (it routes to `findLoginUsernameByPin`, which searches by `pin`, not `username`). Practical impact ≈ zero: admin logins are words, and pin-only employees authenticate by PIN anyway. Worth a one-line comment noting the identifier-space overlap, not a behavioral fix.
- **M2** `backend/src/accounts/accounts.service.ts:188-194` — `findLoginUsernameByPin` returns `loginUsernameFor(account)` even if **no `user` row** was ever provisioned for it (e.g., a legacy account whose `pin` was set directly in the DB, bypassing `ensureLogin`). This falls through correctly to a 401 at `findByUsernameWithPassword` (fail-closed), and the plan documents that the single existing pin-carrying account is already a login. Noted for completeness; no change required.

---

## Hard Rules Check (CLAUDE.md + .claude/rules/)

- **NO FALLBACKS** — ✅ `resolveLogin` returns an explicit value or the caller throws; `findLoginUsernameByPin` returns explicit `null`; no silent default substitution.
- **Golden Rule / code hygiene** — ✅ no TODO/FIXME/console.log/debugger; comments explain *why* (whitespace strip, fail-closed).
- **Types** — ✅ explicit `Promise<string | null>` / `Promise<void>`; no `any`, no `@ts-ignore`.
- **Frontend** — ✅ `shared/ui` + existing patterns; Russian literals; no banned tech.

No violations.

---

## Blast Radius Analysis

The module import is the only high-radius change: a DI-resolution failure takes down the entire API, not just `/auth/login`. The service-level logic (auth PIN branch, provisioning trigger) is well-isolated and unit-covered; its worst realistic failure is a login edge case (M1), not a systemic outage. Login form change is cosmetic + label, zero backend risk.

---

## Verdict Rationale

The code is correct, fail-closed, well-typed and thoroughly unit-tested — but the one change with total-outage blast radius (a new module edge) was never smoke-tested because the app-booting e2e test lives outside the default jest `rootDir` and wasn't run. Per the strictness rule (cost of one ship-it iteration < cost of an app that won't boot in prod), that verification gap is Critical → `NEEDS_FIX`. The fix is a single `npm run test:e2e`, likely green given the acyclic static analysis.

---

## Next Action

**NEEDS_FIX** → ship-it iter 2: run `npm run test:e2e` to boot `AppModule` and confirm the DI graph resolves with the new `AuthModule → AccountsModule` edge; optionally add the M1 clarifying comment. If e2e is green, C1 is discharged and the change is APPROVE-ready.
