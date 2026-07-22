# Research — task-board-merge

**Timestamp:** 2026-07-22
**Task classification:** new-module (merge of a separate app into this one)
**Research triggered:** yes

## Summary

`/Users/mak/Desktop/ССИ/hierarchy` is a standalone NestJS + React task board (3 441 lines). Its
auth, users, API client, UI kit and build config all duplicate or contradict ours, so the merge is
a guided rewrite of the ~1 200 portable lines against our stack, not a code transplant. No new
dependency is needed: every building block (Radix dialog, TanStack Query, `RolesGuard`, raw-SQL
migrations, native `<select>`) already exists here.

## The source product

A flat task board — despite the name there is no org hierarchy left, only dead `parentId` /
`email` / `phone` columns. Features:

- Login by login-name + password (no email, no registration).
- Home screen with two tabs, «Мои задания» and «Выданные мной», unaccepted counters, and status
  filter chips (`Все / Новое / В работе / Выполнено / Принято`).
- «+ Создать задание» — assign a task to another user (title, description, deadline).
- «Мне выдали задание» — record a task somebody gave you verbally, naming the giver; it then
  appears in *their* outbox.
- Task detail page: assignee status buttons, giver «Принять задание» (only from «Выполнено»),
  edit, delete, and a flat comment thread polled every 15 s.
- Admin user management at `/users`.

No notifications, attachments, search, pagination or audit log.

## Source stack vs ours

| | hierarchy | control_like |
|---|---|---|
| Backend | NestJS 11, TypeORM, `synchronize: true`, **no migrations** | NestJS 11, TypeORM, `synchronize: false`, 26 migrations |
| PKs | uuid | integer (`@PrimaryGeneratedColumn()`) |
| Relations | none — bare uuid columns joined in TS | `@ManyToOne` + `@JoinColumn`, real FKs |
| Auth | JWT in the response body → `localStorage`, `Bearer` header | JWT in an httpOnly cookie, `credentials: 'include'` |
| Guards | per-controller `@UseGuards(JwtAuthGuard)` | global `JwtAuthGuard` + `RolesGuard`, `@Public()` to opt out |
| Roles | one boolean `isAdmin`, inline `assertAdmin()` | `UserRole = 'admin' \| 'user'`, `@Roles()` decorator |
| Frontend | flat `pages/ components/ lib/ auth/` | Feature-Sliced Design |
| State | `useState`/`useEffect` + one Context | TanStack Query + Zustand |
| UI kit | `@base-ui/react`, `render={<Button/>}` | `radix-ui`, `asChild` |
| Styling | Tailwind v3 + config file, `:root { font-size: 18px }` | Tailwind v4, `@theme inline`, no config file |
| API client | `apiFetch`, `VITE_API_URL ?? 'http://localhost:3000'` | `apiGet/apiPost/...`, `VITE_API_BASE_URL ?? '/api'` |

## Merge hazards

**Backend**

- `@Controller('auth')` + `POST login` exists on both sides — the source's whole `auth/` folder is dropped.
- The source's `request.user` is a full `Employee` entity including `passwordHash`; ours is a lean
  `AuthenticatedUser`. Every `actor: Employee` signature is re-typed.
- `employees` would be a second user table — never created; `/employees` is dropped in favour of our `/users`.
- The source's `seed.ts` runs `TRUNCATE ... RESTART IDENTITY CASCADE` — must not be merged.
- Its `typeorm.config.ts` (`synchronize: true`, explicit entity list) contradicts our glob + migrations.
- `employees.service.deleteByAdmin` deletes tasks with raw SQL and misses `assignedById`, orphaning rows.
  Real FKs with `ON DELETE CASCADE` replace it.
- `enrich()` is an N+1 (one `findById` per participant per task). Relations replace it.
- Route order: `@Get(':id')` must stay declared after every `:id/...` route.

**Frontend**

- All 8 files of the source's `components/ui/` are Base UI — discarded; we build on our own `shared/ui`.
- `:root { font-size: 18px }` would rescale the entire app — discarded.
- Both codebases export a class named `ApiError` — the source's client is discarded entirely.
- `localStorage` token handling and `window.location.assign('/login')` conflict with our cookie
  session and `setUnauthorizedHandler` — discarded.
- The source's `AuthContext` / `RequireAuth` duplicate our `entities/session` and router guard.
- Its `/` and `/users` routes are taken or reserved here; the feature lives at `/tasks` and `/tasks/:id`.
- Its `UsersPage` + two user dialogs duplicate our `features/manage-users` — dropped.

## Existing code in this project we reuse

- `shared/ui/{dialog,button,input,label,badge,skeleton}.tsx` — the dialogs and cards are built on these.
- `shared/api/client.ts` — `apiGet/apiPost/apiPatch/apiDelete`, cookie auth, `ApiError`.
- `entities/session` — `useCurrentUser`, `useIsAdmin`.
- `entities/user` — already exists (`usersApi`, `userKeys`, `useUsers`); extended rather than duplicated.
- `auth/guards/roles.guard.ts` — returns true when a route declares no `@Roles`, which is what the
  assignee dropdown needs.
- Native `<select>` styling from `shared/ui/pagination.tsx` and `features/manage-users/ui/account-role-select.tsx`.

Gaps found: no Tabs component and no Textarea exist anywhere, so both are added to `shared/ui`.

## Recommendation

**Approach:** rewrite against our stack. Keep the source's *domain rules* (inbox/outbox split, the
status machine, participant authorization, the «мне выдали» inversion) and its UI shape; keep none
of its infrastructure.

**Why:** the portable payload is ~360 backend and ~800 frontend lines, all of which need re-pointing
for integer ids, cookie auth, `@Roles`, Radix, Tailwind v4, FSD and TanStack Query. Copying first
and fixing after would mean two auth systems and two API clients in the tree at once.

**Not doing:** merging the source's auth, employees, seed, build config or UI kit; adding any new
dependency.

## Sources

- `/Users/mak/Desktop/ССИ/hierarchy` — full read of `backend/src` and `frontend/src`
- `/Users/mak/Desktop/ССИ/hierarchy/docs/PROJECT-HANDOFF.md` — verified accurate against the code
- This repo: `backend/src/{users,auth,config,migrations}`, `frontend/src/{app,shared,entities,widgets}`
