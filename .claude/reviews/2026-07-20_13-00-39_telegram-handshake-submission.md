# Plan Review — telegram-handshake-submission

**Timestamp:** 2026-07-20 13:00:39
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** HIGH
**Plan source:** inline (saved to .claude/plans/current-plan.md)
**Files touched (по плану):** ~14 (entity, migration, dto, service, controller, 2 modules, commands svc, bot svc, .env×2, frontend form, types, api, mutations, +tests)
**Probed assumptions:** 10
**Failed assumptions:** 1 (SubmissionsModule missing exports)
**Applied fixes:** 9

---

## Assumption Register

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | `ctx.match` gives the deep-link start payload in grammY | grammY command handler semantics | OK |
| 2 | `accounts.linkTelegramChatByUsername(username, chatId, username?)` exists, matches by IG username, sets chatId+tgUsername | accounts.service.ts:165-181 | OK — reusable in approve |
| 3 | `SubmissionsModule` exports `SubmissionsService` | submissions.module.ts:16 | **FAILED** — no `exports`; Telegram can't inject it |
| 4 | No circular module dependency when Telegram imports Submissions | grep importers of TelegramModule; accounts.module.ts | OK — Accounts/Instagram don't import Telegram; acyclic |
| 5 | Env has a validation schema needing the new var | app.module.ts:26 `ConfigModule.forRoot({isGlobal:true})` | OK — no schema; but NO FALLBACKS requires explicit throw |
| 6 | Status polling would hit rate limits | app.module.ts:22 `GLOBAL_THROTTLE_LIMIT=120/60s` | OK — 3s poll = 20/min, no custom throttle needed |
| 7 | Controller `create()` calls `createDirect`, returns `{status:'received'}` | submissions.controller.ts:36-39 | OK — return shape changes |
| 8 | Removing `telegramUsername` from DTO is self-contained | submissions.service.ts:91 (requestCode), :114 (createDirect) | FAILED-ish — requestCode still reads it → compile break |
| 9 | Form/types cleanly drop the telegram field | submit-account-form.tsx imports + FormDraft + DRAFT_KEY | OK — needs import/draft cleanup + key bump |
| 10 | `GET status/:token` collides with an id route | controller: no `GET /submissions/:id` exists | OK — no collision, must be `@Public` |

---

## Findings by Dimension

### D1. Domain Model Audit
- `select:false` on the token (as first sketched) would force `addSelect` in every lookup; forgetting it silently returns undefined. **Changed plan:** do not use `select:false` — token is never exposed (awaiting_telegram excluded from `findAll`, matched only by exact value).
- Status is a `varchar` column → adding `'awaiting_telegram'` needs no schema migration (only the two new columns do). Confirmed.

### D2. Cross-Component Pipeline
- `from.id` is a number; entity column is varchar → must `String(from.id)`. Added to plan.
- `from.username` can be undefined (Telegram users without a @username) → store null, still capture chat id. Added to plan.

### D6. Failure Mode Analysis
- **NO FALLBACKS:** missing `TELEGRAM_BOT_USERNAME` must throw, never build `t.me/undefined?...`. Applied.
- Deep-link replay after confirmation, and the poll-after-link race: resolved by **keeping** the token (not nulling on link) and gating `linkTelegram` on `status='awaiting_telegram'`. Applied — this also fixes a real bug in the original sketch where nulling the token on link would make `getStatusByToken` 404 exactly when it should report success.

### D9. Existing Implementation
- Mirror `completeRegistration` → put `completeTelegramHandshake` in `TelegramCommandsService` (inject SubmissionsService), keep the bot service thin. Applied.

### D11. Output Verification
- Enumerated concrete unit tests incl. the bot-handler path and the "throws when username unset" case. Applied.

---

## Hard Rules Violations

### H1. NO FALLBACKS — silent bad deep link
- **Rule:** `.claude/rules/no-fallbacks.md` — fail loudly, no silent defaults.
- **Where:** `createAndAwaitTelegram` building the link.
- **Fix applied:** read `TELEGRAM_BOT_USERNAME` from config; throw if empty instead of interpolating `undefined`.

### H2. Golden Rule — production-ready edge handling
- **Rule:** CLAUDE.md Golden Rule / self-review (error paths).
- **Where:** bot handshake.
- **Fix applied:** handle undefined Telegram username, token replay, and poll-after-link explicitly.

---

## Critical Findings

### C1. SubmissionsModule doesn't export SubmissionsService
- **Dimension:** 2 — **Where:** submissions.module.ts:16 — **Problem:** TelegramCommandsService can't inject it → DI failure at boot. **Recommendation:** add `exports: [SubmissionsService]`. **Applied:** Yes.

### C2. Removing DTO field breaks dormant requestCode
- **Dimension:** 1 — **Where:** submissions.service.ts:91 — **Problem:** `dto.telegramUsername` no longer exists → TS compile error. **Recommendation:** set `telegramUsername = null` in requestCode. **Applied:** Yes.

### C3. Token-null-on-link kills the success poll
- **Dimension:** 6 — **Where:** getStatusByToken vs linkTelegram — **Problem:** if the token is cleared on link, the frontend poll by token 404s right when it should read `pending`. **Recommendation:** keep the token; gate on status. **Applied:** Yes.

---

## Missing Steps (applied)

- M1. `exports: [SubmissionsService]` in SubmissionsModule — added.
- M2. Fix `requestCode` telegramUsername reference — added.
- M3. Migration for the two new columns — made explicit (with down()).
- M4. Frontend import cleanup + `FormDraft`/`DRAFT_KEY` v3 bump — added.
- M5. `String(from.id)` + undefined-username handling — added.
- M6. `.env` + `.env.example` `TELEGRAM_BOT_USERNAME` — added.

---

## Applied Fixes (summary)

- **[H1]** NO FALLBACKS: throw when `TELEGRAM_BOT_USERNAME` unset.
- **[H2]** Edge handling: undefined tg username, replay, poll race.
- **[C1]** Export SubmissionsService.
- **[C2]** Fix requestCode DTO reference.
- **[C3]** Keep token (don't null on link) to fix success-poll race.
- **[D1]** Drop `select:false` on token.
- **[D9]** Handshake method in TelegramCommandsService (mirror completeRegistration).
- **[M3]** Explicit migration with down().
- **[M4/M5/M6]** Frontend cleanup, id-string conversion, env vars.

---

## Unresolved (требует решения пользователя)

- None. All findings had unambiguous fixes and were applied.

---

## Verdict Rationale

No hallucinated entities, no fundamental architecture break — every referenced file/method/column was verified against the code. The one failed assumption (missing module export) and the DTO/token issues are all deterministic, single-answer fixes, so the plan is patchable rather than BLOCK-worthy. The most valuable catch is C3: the original token-null-on-link would have shipped a success screen that never appears.

---

## Next Action

Re-read the updated plan diff and run /ship-it.
