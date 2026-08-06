# Code Review — phone-auth (iteration 2)

**Timestamp:** 2026-08-03 16:20:01
**Verdict:** `APPROVE`
**Iteration:** 2 of max 2
**Blocking findings:** 0
**Critical findings:** 0
**Minor findings:** 2 (documented, non-blocking)
**Hard Rules violations:** 0

Re-review after the iteration-1 fixes. Scope unchanged: phone sign-in + first-login wizard.

---

## Iteration-1 findings — status

| # | Status | Verification |
|---|---|---|
| **C1** security: any employee reachable with `123456` | ⏸ **open by decision** | Not a defect to fix — the default-password model was chosen explicitly. Now *pinned by a test* (`should_provision_the_login_even_when_the_password_is_wrong`) so the side effect is asserted behaviour rather than a latent surprise, and costed in `.claude/research/phone-auth.md`. Needs a product decision, not a patch. |
| **C2** lockout with no Telegram | ✅ fixed | Telegram is now optional: an empty field submits, and `telegramSkipped` closes the dialog for the session. PIN and password stay required. Two tests: postponing calls the server **not at all**, and postponing still saves the PIN. |
| **C3** races return 500 instead of 409 | ✅ fixed | `renameLogin` and `setPin` both catch `isUniqueViolation` and rethrow the *same* `ConflictException` the pre-check throws. Test: `should_turn_a_racing_unique_violation_into_the_same_conflict`. |
| **H1** no research doc | ✅ fixed | `.claude/research/phone-auth.md` — records the four DB checks that shaped the design, the reuse table, and the `loginUsernameFor` trap. |
| **M3** no test for provision-on-failed-login | ✅ fixed | See C1. |
| **M1** extra SELECT per sign-in | ⏸ accepted | Negligible; documented. |
| **M2** `isActive` ignored on both login paths | ⏸ open | Pre-existing on the PIN path, deliberately mirrored. Already raised with the user as a separate deliberate fix. |
| **M4** bot-link env silently absent | ✅ fixed | `env.ts` now carries the explicit comment; the empty case is a documented choice, not a silent default. |

---

## New findings introduced by the iteration-1 fixes

Both were found by reviewing the fix itself, and both are fixed.

### N1. Skipping was recorded before the save succeeded → field vanished on retry
- **Where:** `account-setup-dialog.tsx` (`onSubmit`)
- **Problem:** the first version called `setTelegramSkipped(true)` *before* `mutate`. If the
  save then failed — a taken PIN returns 409 — `needsTelegram` had already flipped false, so
  the Telegram input disappeared while the user was still fixing the PIN.
- **Fixed:** the flag is set in `onSuccess` (or immediately in the pure-skip path, where
  there is no request at all). Test: `should_keep_the_telegram_field_when_saving_fails`.

### N2. "Fill it in later" promised a path that does not exist
- **Where:** the hint under the Telegram field
- **Problem:** the copy said the handle could be filled in later, but `UpdateMyProfileDto`
  is explicitly "no username / telegramUsername / isActive" — a user **cannot** set their own
  Telegram handle anywhere in the UI. The only self-service route is pressing Start in the
  bot, which captures it via `linkTelegramChatByUsername`.
- **Fixed:** the copy now says the wizard will ask again at the next sign-in — which is
  literally true, since `mustSetTelegram` is server-side state and skipping is session-only —
  and the bot link directly beneath it is the actual self-service path.

---

## Dimensions re-checked after the fixes

- **D1 Correctness** — clean. The skip path cannot send an empty request (guarded before
  `mutate`), and cannot silently drop a PIN or password: `should_still_save_the_pin_when_telegram_is_left_empty`.
- **D4 Error handling** — clean. Both racing writes now converge on one `ConflictException`
  instance per call site, so the pre-check and the race produce identical responses.
- **D9 Reuse** — improved. `isUniqueViolation` had two copies (`users.service.ts`, plus a
  variant in `monitoring.service.ts`); rather than adding a third for `setPin`, it now lives
  in `common/db.constants.ts` and both auth-path callers import it. It also handles TypeORM's
  `driverError` wrapper, which the original local copy did not.
- **D11 Test coverage** — 462 backend / 253 frontend, all green. Every fix landed with a test
  that fails without it.

---

## Verdict Rationale

Both fixable Criticals are closed with regression tests, as is the Hard Rules item, and the
two defects the fixes themselves introduced were caught and fixed in the same pass. What
remains is one accepted product trade-off (C1) and one pre-existing gap deliberately left
consistent across both login paths (M2) — neither is an oversight, both are on the record.

---

## Next Action

**APPROVE.** Two open items need a decision from the user, not more code:

1. **C1** — should the first phone sign-in also ask for the birth date? It is populated for
   all 40 accounts, so it costs one field on one screen and closes the "knows your number →
   is you" hole.
2. **M2** — should both login paths reject deactivated employees? Currently neither does.
