# Code Review — telegram-handshake-submission (iteration 1)

**Timestamp:** 2026-07-20 13:34:53
**Verdict:** `APPROVE`
**Iteration:** 1 of max 2
**Files reviewed:** 16 (feature scope) + accounts.service.ts (integration context)
**Blocking findings:** 0
**Critical findings:** 0
**Minor findings:** 4
**Hard Rules violations:** 0

---

## Files Reviewed (feature scope)

| File | Nature | Imports/callers checked |
|---|---|---|
| submissions/entities/account-submission.entity.ts | +status, +2 columns | ✅ service + migration |
| submissions/migrations/1783200000000-*.ts | new | ✅ matches entity |
| submissions/dto/create-submission.dto.ts | telegramUsername removed | ✅ requestCode/createDirect callers |
| submissions/submissions.service.ts | +3 methods, approve change | ✅ controller + telegram-commands |
| submissions/submissions.controller.ts | POST reshape, +status route | ✅ @Public/global guard |
| submissions/submissions.module.ts | +exports | ✅ TelegramModule import |
| telegram/telegram-commands.service.ts | +completeTelegramHandshake, +dep | ✅ bot.service caller |
| telegram/telegram-bot.service.ts | /start branch | ✅ ctx.match semantics |
| telegram/telegram.module.ts | +SubmissionsModule | ✅ cycle re-checked |
| accounts/accounts.service.ts | (read only, not changed) | ✅ ensureLogin idempotency |
| entities/submission/{types,api,mutations,queries,index}.ts | new result type + poll hook | ✅ form consumer |
| features/submit-account/ui/submit-account-form.tsx | field removed, TelegramStep | ✅ whole file read |
| pages/register/ui/register-page.test.tsx | flow test rewritten | ✅ |
| widgets/submissions-review/ui/submissions-review.tsx | +status map entries | ✅ exhaustive Record |

Note: deleted `pages/submissions/*`, untracked `widgets/submissions-review/`, and migrations `1782800000000`–`1783100000000` are **pre-existing** working-tree changes, NOT part of this task; only `1783200000000` is mine.

---

## Findings by Dimension

### D1. Correctness — Clean
Happy path smoke-verified (POST→deep link, status→awaiting_telegram, unknown→404). `linkTelegram` status-filter blocks replay; token kept for polling (correct — matches iter1 plan decision). `String(from.id)` for bigint column. undefined `from.username` → null handled.

### D2. Integration — Clean (one note → M1)
`approve()` calls `accounts.create()` then `accounts.linkTelegramChatByUsername()`. Verified safe: `ensureLogin`→`users.ensureForTelegramUsername` is idempotent (lazy), and the existing bot flow already calls linkTelegramChatByUsername on live accounts. No double-provision crash. Module graph acyclic (Telegram→Submissions→Accounts/Instagram; neither imports back).

### D3. Performance — Clean (note → M2)
Polling 3s = 20 req/min/client, under global 120/min. No N+1. `approve` does one extra findByUsername+save (M1).

### D4. Error Handling — Clean
NO FALLBACKS honored: missing `TELEGRAM_BOT_USERNAME` throws (no `t.me/undefined`). getStatusByToken 404s unknown token. Bot handshake returns friendly message on null (replay/unknown).

### D5. Dead Code — Clean
ESLint (0 errors) + `tsc -b` pass → no unused imports/vars. Dormant CodeStep/VERIFICATION_ENABLED path intact and still referenced (handleSuccess/sendCode/step/issued). No commented-out code.

### D11. Test Coverage — Clean
Backend: createAndAwaitTelegram (new/reuse/409/throws-when-unset), linkTelegram (ok/null/no-username), getStatusByToken (awaiting/pending/404), approve chat-id carry, handshake ok/not-found. Frontend: form-no-telegram-field, submit→TelegramStep→confirm, register-page integration (POST body asserts no telegramUsername). 173 backend + 50 frontend green.

---

## Minor Findings (do not block APPROVE)

- **M1** `submissions.service.ts` approve() — carries chat id via a second `linkTelegramChatByUsername` (extra findByUsername+save) instead of passing `telegramChatId` into `accounts.create`. Correct and plan-approved; `CreateAccountDto` doesn't accept chatId today. Acceptable; revisit only if create() gains the field.
- **M2** `submissions.controller.ts` getStatusByToken — no per-route `@Throttle`; relies on global 120/min/IP. **Deployment context (government ПССИ offices likely share a NAT IP):** many simultaneous registrants polling could brush the limit. Bounded upstream by the POST `@Throttle 5/60s` (only 5 can submit/min/IP), so not a real bottleneck, but worth watching. Not a code defect.
- **M3** `entities/submission/model/queries.ts` `useSubmissionStatus` — `refetchInterval` returns `false` when `data` is undefined; if the *very first* status fetch errors past react-query's retries, polling never starts (stuck spinner). Mitigated: the row exists immediately after POST (first fetch normally succeeds) and react-query retains `data` across later transient errors, so an in-flight 429 does not stop an already-running poll. Low probability; acceptable.
- **M4 (deploy, not code)** `TELEGRAM_BOT_USERNAME` must be set to the real bot @username in prod env (code throws if unset). Already surfaced to the user.

---

## Hard Rules Check (CLAUDE.md + .claude/rules/)

- **NO FALLBACKS** ✅ — throws on missing config, no silent defaults, no swallowed errors.
- **Golden Rule / production-ready** ✅ — no TODO/FIXME/console.log/debugger (grep-confirmed), no half-implementation.
- **Types** ✅ — no `any`, no `@ts-ignore`; explicit return types on new methods.
- **Tests** ✅ — new logic covered, no `.skip`/`only`.
- **Comments** ✅ — explain *why* (token-not-nulled rationale, NO-FALLBACKS on link builder).

No violations.

---

## Blast Radius Analysis

Public registration flow (external-facing) + the Telegram bot + the admin moderation queue. Failure of `createAndAwaitTelegram` blocks new registrations only (existing accounts/likes/monitoring untouched). The dormant bio-code path (requestCode/verify) is preserved. The one cross-module coupling (Telegram→Submissions) is new but acyclic and exercised by tests. Highest residual risk lives entirely in the bot `/start` handshake, which is unverifiable locally and must be smoke-tested on prod after deploy.

---

## Verdict Rationale

Zero blocking, zero critical, zero hard-rules violations. Every referenced symbol verified against code; the one genuine integration risk (double provisioning on approve) was read and confirmed idempotent. Full test coverage + local end-to-end smoke on everything reachable without a live bot. The four Minor items are deployment/robustness notes, not defects.

---

## Next Action

**APPROVE** → proceed to finalize (commit via /check-task). Remember M4: set `TELEGRAM_BOT_USERNAME` on prod, and smoke-test the bot `/start` handshake post-deploy (unverifiable locally).
