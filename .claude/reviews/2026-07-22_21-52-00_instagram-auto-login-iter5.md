# Plan Review — instagram-auto-login (pass 5)

**Timestamp:** 2026-07-22 21:52:00
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** HIGH
**Plan source:** `.claude/plans/current-plan.md`
**Probed assumptions:** 35 (3 new this pass)
**Failed assumptions:** 1 new (34) — introduced by pass 4's own fix
**Applied fixes:** 4

---

## Scope of this pass

Four passes had covered the vault, the login taxonomy, SSE transport, nginx, DTO
null-handling and the device-fingerprint seam. The one thing none of them had
done was check the plan's **own instructions against the repo's file layout** —
i.e. whether the files the plan tells an implementer to create can be created
under those names without colliding with something already there.

That is where this pass found its finding, and it is a defect **pass 4
introduced**.

---

## Assumption Register (new this pass)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 33 | `backend/src/common/` must be created | already exists (3 files) | ✅ convention confirmed |
| 34 | `instagram.constants.ts` is a free filename in this repo | `common/instagram.constants.ts` exists, imported by 6 files | ❌ failed |
| 35 | The two new packages load under `module: nodenext` | `tsconfig.json:3,6`; no `"type": "module"`; both ship CJS | ✅ |

---

## Findings by Dimension

### D9. Existing Implementation — C1 (Critical)

Pass 4 correctly identified that `DESKTOP_UA` / `WEB_APP_ID` / `WEB_API_BASE` are
module-scoped and unexported, and correctly prescribed extracting them to a
shared constants module. It then named that module
`backend/src/instagram/instagram.constants.ts` — **without checking whether that
basename was taken.**

It is. `backend/src/common/instagram.constants.ts` already exists, holds
`INSTAGRAM_USERNAME_REGEX` and `INSTAGRAM_POST_URL_REGEX`, and is imported by six
files across `likes`, `monitoring`, `accounts`, `submissions` and `telegram`.

Two modules sharing a basename is not a compile error, which is exactly what
makes it worth catching in review: the failure is an IDE auto-import or a
hurried `import { ... } from '../common/instagram.constants'` resolving to the
wrong module, and the resulting error message ("has no exported member
`DESKTOP_UA`") sends the reader looking in the wrong file.

**Fix applied:** the new module is `backend/src/instagram/device.constants.ts` —
distinct basename, and the name states its contents: the device identity the
login request and the subsequent API calls must share. A naming note was added to
Phase 1 so the constraint is visible where an implementer will hit it.

### D9 continued — the pass-3 fix, verified clean

Pass 3 prescribed moving `when-present.ts` to `backend/src/common/validation.ts`.
`common/` exists and its contents (`*.constants.ts`, a colocated `.spec.ts`) make
`validation.ts` a natural fit. No change needed — recorded as assumption 33 so a
sixth pass does not re-derive it.

### D1-D8, D10-D12 — clean this pass

---

## Hard Rules Violations

None new.

---

## Applied Fixes

- **[C1]** New constants module renamed `instagram/device.constants.ts` in the
  Phase 2 transport section.
- **[C1]** Acceptance criterion updated to the new path.
- **[C1]** Naming note added to Phase 1 documenting the existing
  `common/instagram.constants.ts` and why the new file must not share its name.
- Assumption register extended to 35 rows (adds the `common/` convention
  confirmation and the CJS/module-resolution check for the two new packages).

---

## Unresolved (carried, unchanged)

1. Phase 1 alone vs Phases 1+2 together.
2. Recovery visible on the following poll, not the triggering request.
3. Datacenter IP as the biggest `checkpoint_required` driver.

---

## Verdict Rationale

One Critical finding, and it is a self-inflicted one: the previous pass prescribed
a filename without checking the namespace it lands in. That is a useful reminder
that a fix is itself an assumption until it has been probed. Everything else came
back clean, including a re-verification of pass 3's `common/validation.ts` path.

Five passes, 46 applied fixes. The last two passes each produced exactly one
finding, and this one was in the reviewer's own output rather than the original
plan — the signal that the plan is no longer where the risk lives. Further review
passes are not the highest-value next action; building is.

---

## Next Action

Plan updated. Stop reviewing, run `/ship-it`.
