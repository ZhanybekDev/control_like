# Code Review — users-table-role-column (iteration 1)

**Timestamp:** 2026-07-19 15:07:14
**Verdict:** `NEEDS_FIX`
**Iteration:** 1 of max 2
**Files reviewed:** 3 (2 code + 1 docs)
**Lines changed:** +34 / -31
**Blocking findings:** 0
**Critical findings:** 0
**Minor findings:** 3
**Hard Rules violations:** 1 (tests for new logic)

---

## Git Diff Snapshot (relevant)

New: `frontend/src/features/manage-users/ui/account-role-select.tsx`
Modified: `frontend/src/widgets/accounts-table/ui/accounts-table.tsx` (role column, ФИО-focus, removed 5 columns)
Modified: `frontend/src/features/manage-users/index.ts` (export AccountRoleSelect)
Modified: `MEMORY.md` (docs)

Feature: an admin-only "Роль" column in the accounts ("Пользователи") table.
A tracked account's role lives on its login (login = telegramUsername), so the
table fetches `useUsers(isAdmin)`, builds `usersByName` map, matches per row, and
renders `AccountRoleSelect` (dropdown for a matched login, "—" otherwise). Also
trimmed the table to ФИО-focused identity + Подписка/Статус and moved the removed
fields to the details modal.

---

## Files Reviewed

| File | Changes | Context checked |
|---|---|---|
| `.../accounts-table.tsx` | +23 / -27 | callers of AccountsTable, columnCount vs header/body, useUsers/useCurrentUser hooks |
| `.../manage-users/ui/account-role-select.tsx` | new (+37) | useUpdateUserRole (entities/user) invalidation, AppUser type |
| `.../manage-users/index.ts` | +1 | export consumed by accounts-table (widget→feature, OK) |

---

## Findings by Dimension

### D1. Correctness — Clean
- `account.telegramUsername ? usersByName.get(...) : undefined` correctly maps null→undefined→"—".
- Normalization consistent: account.telegramUsername is stored lowercased/no-@, login username = same. Map hit.
- `columnCount = isAdmin ? 5 : 3` matches header+body: Пользователь/Подписка/Статус (+Роль/Действия admin). Verified.

### D2. Integration — Clean
- `useUpdateUserRole` invalidates `userKeys.list()`, which is the same query `useUsers` reads → dropdown reflects new role after edit. Correct.
- FSD layers respected: widget → feature → entity. No cycle.
- Removed `formatBirthDate` import — confirmed not used elsewhere in the file. Clean.

### D3. Performance — Clean
- `usersByName` memoized on `loginUsers`. Per-row `.get()` is O(1). No N+1.

### D4. Error Handling — Minor (M2)
- Role-change failure has no UI surface (see M2).

### D9. Reuse / DRY — Minor (M1)
- Role `<select>` + `selectClass` duplicated between `users-list.tsx` and `account-role-select.tsx` (see M1).

### D11. Test Coverage — Hard Rule violation (H1)
- No test asserts `AccountRoleSelect` behavior nor the role column. Only indirect render (no assertion) via accounts-page.test admin path. See H1.

### D5/D6/D7/D8/D10/D12 — Clean
- No dead code, contained blast radius, health improved (cleaner table), right abstraction, admin-only + backend-enforced (403/400), readable.

---

## Hard Rules Violations

### H1. No test for new logic (AccountRoleSelect / role column)
- **Rule source:** `CLAUDE.md` §10 / `.claude/rules/code-quality.md` — "Написан хотя бы один тест для новой логики."
- **Where:** `frontend/src/features/manage-users/ui/account-role-select.tsx` (whole file); role column in `accounts-table.tsx:~209`.
- **Violation:** The new component's three behaviours are unasserted: (a) no matched login → renders "—", (b) matched login → role dropdown, (c) own row (`user.id === currentUserId`) → dropdown disabled. `accounts-page.test.tsx` renders the table as admin (so it smoke-renders without crashing) but asserts nothing about the role column; `about-me-page.test.tsx` only covers the separate `UsersList` combobox.
- **Suggested fix:** Add a small test for `AccountRoleSelect` (renders "—" with `user=undefined`; renders a role `combobox` with a user; disabled when `user.id === currentUserId`). Optionally assert the "Роль" header appears for admin in the accounts table.

---

## Minor Findings

- **M1** `account-role-select.tsx:3` & `users-list.tsx:10` — `selectClass` string and the `<select><option user/admin>` + `updateRole.mutate` + self-disable logic are duplicated across the two role dropdowns. Extract a shared `RoleSelect` (or shared `selectClass`) to avoid drift. (Non-blocking; both currently identical.)
- **M2** `account-role-select.tsx:23-33` — a failed `updateRole` mutation isn't surfaced in the cell; the dropdown silently reverts on refetch. Inconsistent with `AccountSubscription` in the same table, which renders `refresh.error.message`. Realistic failures are limited (self-role blocked in UI + backend 400; invalid role impossible), so mainly network errors go unnoticed.
- **M3** `accounts-table.tsx` (`currentUserId={me?.id}`) — before the session query resolves, `me` is undefined so a self-row dropdown would briefly be enabled. Cosmetic only: the backend rejects self-role change (400), and the seeded admin login has no tracked account so its row doesn't appear. No fix strictly required.

---

## Blast Radius Analysis

Contained to the admin view of the «Пользователи» (accounts) table. If `AccountRoleSelect` or the users fetch broke, only the admin accounts page would be affected; regular users never render the column (`useUsers(false)`), and the underlying data (accounts) is untouched. Backend role changes are guarded (admin-only, no self-change), so the frontend can't cause privilege escalation.

---

## Verdict Rationale

Code is correct, well-integrated, and secure. The single blocker to APPROVE is the project's explicit Hard Rule requiring a test for new logic — `AccountRoleSelect`'s branch behaviour is unasserted. Per the review строгость rule (doubt → NEEDS_FIX), and because the rule is explicit, verdict is NEEDS_FIX. M1/M2/M3 are non-blocking.

---

## Next Action

- **NEEDS_FIX** → next ship-it iteration adds the `AccountRoleSelect` test (H1). M1 (DRY extraction) and M2 (error surface) are recommended but optional; if the user considers H1 acceptable given indirect render coverage, this can be waived to APPROVE by explicit decision.
