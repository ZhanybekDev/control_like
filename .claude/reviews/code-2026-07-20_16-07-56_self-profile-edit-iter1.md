# Code Review — self-profile-edit (iteration 1)

**Timestamp:** 2026-07-20 16:07:56
**Verdict:** `APPROVE`
**Iteration:** 1 of max 2
**Files reviewed:** 11 changed + 2 new (dto, my-profile-edit) + accounts.entity/AccountAvatar/update() as context
**Lines changed:** ~+760 / -48 (incl. tests)
**Blocking findings:** 0
**Critical findings:** 0
**Minor findings:** 3
**Hard Rules violations:** 0

---

## Files Reviewed

| File | Nature | Callers/context checked |
|---|---|---|
| accounts/dto/update-my-profile.dto.ts | new | ✅ mirrors UpdateAccountDto decorators |
| accounts/accounts.service.ts | +findByLoginUsername/getMyProfile/updateMyProfile | ✅ read whole region; compared to update()/linkTelegramChatByUsername |
| accounts/accounts.controller.ts | +GET/PATCH /me | ✅ route order vs :id; RolesGuard-no-roles; live-smoked |
| entities/account/api/accounts-api.ts | +getMe/updateMe | ✅ |
| entities/account/model/{queries,mutations,types,index}.ts | +useMyAccount/useUpdateMyAccount/MyProfilePayload | ✅ invalidate vs setQueryData |
| pages/about-me/ui/about-me-page.tsx | reworked | ✅ whole file |
| pages/about-me/ui/my-profile-edit.tsx | new | ✅ whole file; pattern from EditAccountRow |
| pages/about-me/ui/about-me-page.test.tsx | rewritten | ✅ 3 cases |

---

## Findings by Dimension

### D1. Correctness — Clean
Reverse lookup has the IS-NULL guard; getMyProfile enriches hasAvatar; updateMyProfile applies only 6 fields + 404 when unlinked. Live-verified: /me → null(200), forbidden field → 400, safe field no-account → 404, unauth → 401.

### D2. Integration — Clean
`save(account)` after a `findOne` that excludes the `select:false` avatar blob does NOT wipe the photo — the identical pattern is used by the existing admin `update()` and `linkTelegramChatByUsername` in production (TypeORM omits not-loaded select:false columns from the UPDATE; `avatar` is `undefined` on the entity). Route order (me before :id) confirmed live. `AccountAvatar` gets its required `hasAvatar` from the enriched /me. `apiGet` maps empty body → null (client.ts:62), so `Account | null` flows cleanly.

### D4. Error Handling — Clean
404 (unlinked) explicit; null (unlinked GET) is a real state the UI renders; page handles loading/error/null; forbidNonWhitelisted rejects extra fields.

### D10. Security — Clean
Account id resolved from JWT only (no id param/body) → no IDOR. `UpdateMyProfileDto` + `forbidNonWhitelisted` is a hard boundary against writing username/telegram/isActive/role (400, live-verified). Any authed user may self-edit — the explicit requirement.

### D11. Test Coverage — Clean (one gap → M2)
Backend: findByLoginUsername (incl. IS-NULL mis-resolution guard), getMyProfile (hasAvatar true/false/null), updateMyProfile (safe fields via objectContaining, 404). Frontend: linked→edit sends only 6 fields, no-account note, no photo controls. The 400 forbidden-field boundary is covered by live curl, not CI (M2).

---

## Hard Rules Violations
None. NO FALLBACKS respected (404 / explicit null, no swallowed errors); no `any`/`@ts-ignore`; types explicit; tests present; no TODO/console.log (grep-clean).

---

## Minor Findings

- **M1** `accounts.service.ts:192` — `getMyProfile` returns `{ ...account, hasAvatar }`, which also spreads `avatarMime` into the /me response. Harmless (user's own data; frontend Account type ignores the extra field), but could be destructured out for tidiness.
- **M2** No automated test for the `PATCH /accounts/me` forbidden-field → 400 boundary (it depends on the global ValidationPipe, not exercised by unit tests; no e2e/supertest harness exists here). Verified live via curl instead. Acceptable; add a supertest if an e2e harness lands.
- **M3** `update-my-profile.dto.ts` `fullName` has no `@Transform(trim)` — mirrors `UpdateAccountDto` (also untrimmed) and the form trims before sending, so no functional gap; noted for consistency only.

---

## Blast Radius Analysis

About-me is the home route ("/"), so a break there breaks the landing page — but typecheck + 52 frontend / 181 backend tests + build are green and the flow was live-smoked. Endpoints are additive; the admin accounts flow, like-check identity, and login mapping are untouched (self-edit never changes identity/telegram, so no login re-provisioning). Worst realistic case is a wrong personal field value the user set themselves, editable again.

---

## Verdict Rationale

Zero blocking, zero critical, zero hard-rules. The one data-loss risk (avatar wipe on save) was read and confirmed to be a proven-safe existing pattern. IDOR-safe by construction, field boundary enforced at the pipe and re-checked in the service, full test coverage, and live end-to-end smoke on every path. Only cosmetic/coverage minors remain.

---

## Next Action

**APPROVE** → finalize (commit via /check-task). No re-ship needed.
