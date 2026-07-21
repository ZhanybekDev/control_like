# Plan Review — telegram-handshake-submission (iteration 2)

**Timestamp:** 2026-07-20 13:06:48
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** HIGH
**Plan source:** .claude/plans/current-plan.md (already patched by iter1)
**Files touched (по плану):** ~14
**Probed assumptions:** 4 new (this pass)
**Failed assumptions:** 2 (both spec DI setups)
**Applied fixes:** 3

---

## Focus of this pass

Iter1 fixed the structural/architecture issues (module exports, token-null race, NO FALLBACKS, edge handling). This pass hunted for what survives: the blast radius of the **new constructor dependencies** on existing test suites, and migration/column-type concreteness.

## Assumption Register (new this pass)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 11 | Adding `ConfigService` to SubmissionsService is spec-safe | submissions.service.spec.ts:57-64 providers | **FAILED** — no ConfigService provider → DI resolution fails, whole file breaks |
| 12 | Adding `SubmissionsService` to TelegramCommandsService is spec-safe | telegram-commands.service.spec.ts:36-40 providers | **FAILED** — no SubmissionsService provider → all telegram-commands tests break |
| 13 | `account_submission.telegramChatId` column type | account.telegramChatId migration = `bigint` (1782200000000) | Mismatch — plan said `varchar`; sibling column is `bigint` |
| 14 | New migration timestamp/style | latest = 1783100000000; style = raw SQL + `name` prop | OK — made concrete (1783200000000) |

## Findings by Dimension

### D1. Domain Model Audit
- `account.telegramChatId` is `bigint` in the DB (entity type `string | null`, since TypeORM returns bigint as string). The plan created the submission's `telegramChatId` as `varchar` — functional but inconsistent with its sibling. **Applied:** changed to `bigint` + entity `string | null`, stored via `String(from.id)`. Token column stays `varchar` (hex text).

### D6/D7. Failure Mode + Code Health — spec blast radius
- Two new constructor injections silently break two existing, currently-green spec files. This is exactly the "underestimated blast radius" failure mode: the plan added the deps and the new tests, but not the provider registrations the *existing* tests need. **Applied** both required-DI-fix notes.

## Critical Findings

### C4. SubmissionsService ConfigService dep breaks its spec
- **Dimension:** 6 — **Where:** submissions.service.spec.ts:57-64 — **Problem:** DI can't resolve ConfigService → every test throws at module compile. **Recommendation:** add a ConfigService mock provider returning a bot username. **Applied:** Yes.

### C5. TelegramCommandsService SubmissionsService dep breaks its spec
- **Dimension:** 6 — **Where:** telegram-commands.service.spec.ts:36-40 — **Problem:** DI can't resolve SubmissionsService → all telegram-commands tests throw. **Recommendation:** add a SubmissionsService mock provider. **Applied:** Yes.

## Missing Steps (applied)

- M7. Concrete migration name/timestamp `1783200000000-AddSubmissionTelegramHandshake` + exact SQL for both columns.
- M8. ConfigService mock in submissions spec providers.
- M9. SubmissionsService mock in telegram-commands spec providers.

## Applied Fixes (summary)

- **[C4]** ConfigService mock added to submissions spec plan step.
- **[C5]** SubmissionsService mock added to telegram-commands spec plan step.
- **[D1]** submission.telegramChatId → `bigint` to match account; concrete migration.

## Unresolved

- None.

## Verdict Rationale

No new BLOCKING issues; iter1's architecture holds. The two spec-DI breakages are real regressions the plan would have caused (green suites turning red on first build) but are single-line provider additions — patchable, not BLOCK. Column-type alignment is a consistency nit, applied deterministically. Plan is now implementation-ready.

## Next Action

Run /ship-it. Further review passes are unlikely to find more than nits.
