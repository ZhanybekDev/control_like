# Plan: Task board («Задания») — merge of the hierarchy project

**Goal:** A new sidebar page «Задания» where employees give each other tasks, track them through a status flow, and discuss them in comments — the useful half of the standalone `hierarchy` app, rebuilt on Control Like's users, auth, and stack.

**Context:** `/Users/mak/Desktop/ССИ/hierarchy` is a separate full-stack app (NestJS + React, 3 441 lines) whose task board we want inside Control Like. Its auth, users, UI kit and build config all duplicate or contradict ours, so only `backend/src/tasks/*` and a handful of components are portable — roughly 360 backend and 800 frontend lines that need rewriting rather than copying. This is a guided rewrite against a verified map, not a merge of two codebases.

**Research:** the source map was produced by an exploration pass over both repos (features, routes, entities, auth model, backend + frontend merge hazards, line counts) but was **never written to disk**. `CLAUDE.md` requires it at `.claude/research/task-board-merge.md`, and the self-review checklist checks for that file. Writing it is the first step of Phase 1 (see Phase 1 step 0) — the assumption register below is re-cited against real files, not against the missing document. No new dependency is introduced, so no library research applies.

**Total estimate:** 5-6 hours / 1-2 sessions Claude Code

---

## Decisions taken up front (apply to every phase)

These resolve the collisions the map found. They are settled, not open questions.

1. **Our auth and users win.** `hierarchy`'s `src/auth/`, `src/employees/`, `seed.ts`, `main.ts`, `app.module.ts`, `typeorm.config.ts` and `docker-compose.yml` are not merged in any form. No `employees` table is created. The global `JwtAuthGuard` and `@Roles('admin')` + `RolesGuard` already in place are the only auth.
2. **Integer IDs, singular table names, real foreign keys.** `hierarchy` used uuid PKs with no relations and no FKs, joining by hand. Our entities use integer PKs, so the new tables get integer PKs, `ManyToOne` relations to `user`, and FKs. Table names are **`task` and `task_comment`, singular** — all nine existing tables are singular (`user`, `account`, `scrape_task`, `scraped_video`, `scrape_topic`, `monitored_post`, `monitored_post_snapshot`, `account_submission`, `app_setting`); the source's plural `tasks` / `task_comments` are not carried over. This also kills the N+1 in its `enrich()` and the orphaned-task bug in its user deletion.
3. **Admins are ordinary participants.** `hierarchy` forbade admins from giving or receiving tasks (three `isAdmin` throws). Here an admin is a normal user with extra rights, so that rule is dropped; `actor.isAdmin` becomes `actor.role === 'admin'` only where a genuine admin power is needed. In this feature no such power is needed, so **no role check appears anywhere in the tasks module** — authorization is purely by participation.
4. **Display name is `username`.** Our `User` has no `fullName`/`title`. A name is in principle reachable — `Account.fullName` can be joined via `Account.telegramUsername = user.username`, which is exactly how `UsersService.ensureForTelegramUsername` provisions logins — but that join is lossy (accounts without a Telegram username have no login, logins created by an admin have no account) and would make every task row depend on the unrelated `account` table. Rejected for that reason, not for lack of data. The board shows `username`, and no columns are added to `user`. Task rows therefore read «anna» rather than «Анна Петрова».
5. **Status values stay Russian data literals** — `'Новое' | 'В работе' | 'Выполнено' | 'Принято'` — matching the Russian UI. Exception messages are English, matching our backend convention.
6. **Task lists are not paginated**, matching the source. Ordering is `createdAt DESC`.
7. **`assignedById` is NOT NULL and written explicitly at creation.** The source declared it nullable and then read it back as `assignedById ?? createdById`. That read-time fallback is banned by `.claude/rules/no-fallbacks.md`, and combined with an `ON DELETE SET NULL` FK it is a privilege-escalation hole: deleting the giver would null the column and silently hand giver rights (accept / edit / delete) to `createdById` — who, in the «мне выдали задание» flow, is the assignee, letting them accept their own task. So:
   - `create()` always writes `assignedById = dto.assignedById ?? actor.id`. This is a write-time default in one place, not a read-time fallback.
   - The column is `NOT NULL` with `ON DELETE CASCADE`, identical to `assigneeId` and `createdById`.
   - **The giver is `task.assignedById`. Full stop** — no `??` anywhere in the codebase, no null branch, no helper.
   - `box=outbox` is therefore plain `assignedById = :actorId`; `box=inbox` is `assigneeId = :actorId`.
   - Consequence, accepted deliberately: deleting a user deletes every task they are the assignee, creator **or** giver of. All three FKs cascade, so a task never survives with a missing participant and ownership never silently moves.
8. **`createdById` is never a fourth party.** `create()` rejects a payload that supplies `assignedById` different from `actor.id` unless `assigneeId === actor.id` (`BadRequestException`). Only two shapes are reachable: «я выдаю» (`createdById = assignedById = actor`, assignee is someone else) and «мне выдали» (`createdById = assigneeId = actor`, giver is someone else). Self-assignment (all three equal) is allowed. This closes the source's hole where a user could invent a task between two strangers, land it in one stranger's outbox, and end up a participant who can read it but act on nothing.
   - Note the residual, inherent to the «мне выдали» feature: user A can unilaterally name user B as the giver of A's task without B's consent, which grants B accept / edit / delete rights over it. That is the source's product behaviour and is kept; it is bounded because B can only ever gain rights, never lose data.
9. **Participation is `assigneeId ∨ createdById ∨ assignedById`** — by decision 8 that set has at most two distinct members, but the check stays written over all three columns so it remains correct if decision 8 is ever relaxed.
10. **«Owner» = `createdById ∨ assignedById`; owners edit and delete, the assignee executes.** The source let the assignee edit content too, and an earlier draft of this plan swung the other way to giver-only. Giver-only is a trap: in the «мне выдали задание» flow the giver is the other person, so the user who actually typed the task in could neither correct a typo in it nor delete it. Owner covers both flows — in «я выдаю» creator and giver are the same person; in «мне выдали» both the person who entered it and the person named as giver can edit and delete. An assignee who did not enter the task changes only its status. One predicate, `isOwner(task, actor)`, used by `update`'s content branch and by `remove`.

---

## Phase 1: «Задания» — list and creation

**Estimate:** 2-2.5 hours

**What changes:**
- `.claude/research/task-board-merge.md` — new. The source map that the rest of this plan cites, written to disk as `CLAUDE.md` requires: both stacks side by side, the entity / route / auth deltas, the merge hazards, and the build-vs-adopt conclusion (rewrite against our stack, no new dependency).
- `backend/src/migrations/1783500000000-CreateTask.ts` — new (next free timestamp after `1783400000000-AddScrapeTopics`). Written in this repo's migration style: raw `queryRunner.query` SQL, `name = 'CreateTask1783500000000'`, explicitly named constraints, and a real `down()`.
  Table `"task"`: `"id" SERIAL PK` (`PK_task`), `"title" character varying NOT NULL`, `"description" text NOT NULL DEFAULT ''`, `"deadline" TIMESTAMP` (nullable — repo-wide convention is `TIMESTAMP`, not `timestamptz`; see `lastRunAt`, `subscriptionCheckedAt`), `"status" character varying NOT NULL DEFAULT 'Новое'`, `"assigneeId" integer NOT NULL`, `"createdById" integer NOT NULL`, `"assignedById" integer NOT NULL`, `"createdAt"/"updatedAt" TIMESTAMP NOT NULL DEFAULT now()`.
  Three FKs — `FK_task_assignee`, `FK_task_createdBy`, `FK_task_assignedBy` — all `REFERENCES "user"("id") ON DELETE CASCADE` (decision 7). Three indexes `IDX_task_assigneeId`, `IDX_task_createdById`, `IDX_task_assignedById`. `down()` drops the table.
- `backend/src/tasks/task.entity.ts` — new, `@Entity('task')`. Columns above plus `@ManyToOne(() => User, { onDelete: 'CASCADE' })` + `@JoinColumn({ name: ... })` for the three actor columns, matching `monitored-post-snapshot.entity.ts`, and `@Index()` on each. Exports `TaskStatus`, `TASK_STATUSES` **and `ASSIGNEE_STATUSES`** (`['Новое','В работе','Выполнено']` — the set the assignee may set; needed by the Phase 2 status machine and by the frontend, so it is defined here once).
- `backend/src/tasks/dto/create-task.dto.ts` — new. `assigneeId` `@IsInt()`, `title` `@IsString() @IsNotEmpty() @MaxLength(200)`, `description?` `@IsString() @MaxLength(5000)`, `deadline?` `@IsISO8601()`, `assignedById?` `@IsInt()`.
- `backend/src/tasks/dto/list-tasks.query.ts` — new. `box` `@IsIn(['inbox','outbox'])`, **required**. The source silently treated every value other than `'outbox'` as inbox; that fallback is banned, so an absent or unknown `box` is a 400, and the frontend always sends it explicitly.
- `backend/src/tasks/dto/task-response.dto.ts` — new. `TaskResponse` + a `toTaskResponse(task)` mapper. **The controller never returns the raw entity.** Returning it with `relations` loaded would ship each participant's `role`, `mustChangePassword` and `createdAt` to every other participant. Shape: `{ id, title, description, deadline, status, createdAt, updatedAt, assignee: {id, username}, createdBy: {id, username}, assignedBy: {id, username} }`.
- `backend/src/tasks/tasks.service.ts` — new. `list(actor, box)` — `box: 'inbox' | 'outbox'`, inbox is `assigneeId = actor.id`, outbox is `assignedById = actor.id`, both `order: { createdAt: 'DESC' }` with the three relations loaded in one query. `create(actor, dto)` — enforces decision 8 (`assignedById` only with `assigneeId === actor.id`, else 400), **verifies the assignee and, when given, the giver exist via `UsersService.findById` and throws `NotFoundException` if not** (without this the FK raises a raw `23503` and the client gets a 500 instead of a 404), then writes `assignedById = dto.assignedById ?? actor.id`.
- `backend/src/tasks/tasks.controller.ts` — new. `GET /tasks?box=` (validated by `ListTasksQuery`), `POST /tasks`. Both map through `toTaskResponse`. No `@Roles` anywhere — the global `JwtAuthGuard` already requires a session and every authenticated user participates (decision 3). `@Get(':id')` is deliberately not added yet; when it arrives in Phase 2 it must be declared **after** any `:id/...` routes.
- `backend/src/tasks/tasks.module.ts` (imports `UsersModule` for the existence checks), `backend/src/app.module.ts` — register.
- `backend/src/users/users.controller.ts` — new `GET /users/assignable`, placed next to `@Get('me')`. **No `@Roles` decorator** — the class-level `@UseGuards(RolesGuard)` allows any authenticated user when no role metadata is present (verified in `roles.guard.ts`), which is exactly what the assignee dropdown needs. The controller has no `@Get(':id')`, so no route-order hazard. Returns `{ id, username }[]` ordered by username — **only those two fields**: no `role`, no `createdAt`, no `mustChangePassword`. The existing `GET /users` stays admin-only. See the security note under Risks about username enumeration.
- `backend/src/users/users.service.ts` — `findAssignable()`: `find({ select: ['id','username'], order: { username: 'ASC' } })`.
- `frontend/src/entities/task/` — new. `model/types.ts` (`Task`, `TaskParticipant`, `TaskStatus`, `TASK_STATUSES`, `ASSIGNEE_STATUSES`, `TaskBox`), `api/task-api.ts`, `model/queries.ts` (`taskKeys`, `useTasks(box)`), `model/mutations.ts` (`useCreateTask`), `ui/task-card.tsx`, `ui/status-badge.tsx`, `lib/is-overdue.ts`, `index.ts`. Query keys follow the existing `userKeys` shape (`all` / factory functions).
- `frontend/src/entities/user/` — **extend, do not create.** The entity already exists (`api/users-api.ts`, `model/queries.ts` with `userKeys` + `useUsers(enabled)`, `model/types.ts`, `index.ts`). Add `usersApi.assignable()`, `userKeys.assignable()`, `useAssignableUsers()`, and re-export from `index.ts`.
- `frontend/src/features/create-task/ui/create-task-dialog.tsx` — new. «+ Создать задание»: assignee select, title, description, deadline.
- `frontend/src/features/received-task/ui/received-task-dialog.tsx` — new. «Мне выдали задание»: picks who gave it, posts `assigneeId = me` + `assignedById = giver`, so it lands in that person's «Выданные мной».
- `frontend/src/pages/tasks/` — new. Two tabs («Мои задания» / «Выданные мной») with unaccepted-count badges, status filter chips, card list, loading / error / empty states.
- `frontend/src/shared/ui/tabs.tsx` + export — new, on the installed `radix-ui` package.
- `frontend/src/shared/ui/textarea.tsx` + export — new. **There is no textarea anywhere in the codebase today** (`grep textarea src` is empty), and the description field, the Phase 2 edit dialog and the Phase 3 comment composer all need one. Styled to match `input.tsx`.
- **Assignee / giver dropdowns use a native `<select>`**, styled with the same class the codebase already uses in `shared/ui/pagination.tsx` and `features/manage-users/ui/account-role-select.tsx`. No Radix Select component is added — the repo has deliberately not adopted one.
- `frontend/src/widgets/app-sidebar/ui/sidebar-content.tsx:10` — `NAV_ITEMS` (an `as const` array) gains `{ to: '/tasks', label: 'Задания', icon: ClipboardList, end: false }`, placed after «Виральные видео» and before «О программе».
- `frontend/src/app/providers/router-provider.tsx` — `<Route path="/tasks" element={<TasksPage />} />` inside the `RequireAuth` + `AppLayout` block.
- Tests: `tasks.service.spec.ts` (ported and re-pointed from the source's 323-line spec), `users.service.spec.ts` extension, `create-task-dialog.test.tsx`, `tasks-page.test.tsx`, `sidebar-content.test.tsx` update.
- `MEMORY.md`, `STRUCTURE.md` — record the new backend module, the `tasks` entity/feature/page slices and the `/tasks` route.

**Acceptance criteria:**
- [ ] «Задания» appears in the sidebar and routes to a working page.
- [ ] A user can assign a task to any other user and it appears in that user's «Мои задания».
- [ ] «Мне выдали задание» puts the task in the chosen giver's «Выданные мной».
- [ ] A payload naming a giver for someone else's task is rejected with 400 (decision 8).
- [ ] A payload naming a non-existent assignee or giver returns 404, not a 500 from a raw FK violation.
- [ ] `GET /tasks` without `box`, or with any value other than `inbox`/`outbox`, returns 400 — it never silently defaults.
- [ ] The task response contains only `{id, username}` per participant — no `role`, no `mustChangePassword`.
- [ ] Tab badges count only unaccepted tasks; status chips filter the list. (Both are exercised only once Phase 2 can move a status; in Phase 1 every task is «Новое», so the tests assert the logic against fabricated data rather than the live flow.)
- [ ] Overdue tasks are visually marked (derived client-side from `deadline`).
- [ ] `GET /users/assignable` works for a non-admin and returns only `{id, username}`; `GET /users` stays admin-only.
- [ ] Deleting a user deletes every task they are the assignee, creator or giver of — no task survives with a missing participant, and no ownership silently moves.
- [ ] The migration's `down()` cleanly drops what `up()` created.
- [ ] Loading, error and empty states are all handled.
- [ ] `MEMORY.md` / `STRUCTURE.md` updated for what this phase shipped.
- [ ] Tests written and passing; lint + build green.

**Implementation outline:**
0. Write `.claude/research/task-board-merge.md` — the source map this plan cites.
1. Migration + entity + DTOs (including the query and response DTOs) + service + controller, with the ported spec re-pointed to integer ids and our `AuthenticatedUser`.
2. `GET /users/assignable`.
3. `shared/ui/tabs.tsx` and `shared/ui/textarea.tsx`.
4. `entities/task` (types, api, queries, mutations, card, badge) and the `entities/user` extension, then the two dialogs.
5. Page with tabs, filters and states; sidebar entry and route.
6. Self-review + tests + verification.

**Test strategy:**
- Unit (Jest): inbox is `assigneeId`, outbox is `assignedById`, and a «мне выдали» task appears in exactly one of each of the two users' boxes; `create` defaults `assignedById` to the actor and stores it non-null; `create` rejects `assignedById` for someone else's task (400); non-existent assignee and non-existent giver both give 404; `box` validation rejects absent / unknown values; the response mapper drops `role` and `mustChangePassword`; relations load in one query (no N+1).
- Unit (Vitest/RTL): dialog submits the right payload for both directions; page renders tabs, badges, filters, and each of loading/error/empty.
- Manual: create tasks in both directions between two accounts and confirm which list each lands in; delete one of the two accounts and confirm the tasks go with it.

---

## Phase 2: Task detail — statuses, acceptance, editing, deletion

**Estimate:** 1.5 hours

**What changes:**
- `backend/src/tasks/dto/update-task.dto.ts` — new. Optional `title`, `description`, `deadline`, `status` `@IsIn(TASK_STATUSES)`. An empty payload (no field set) is rejected with 400 rather than silently succeeding.
- `backend/src/tasks/tasks.service.ts` — `findOne(actor, id)` gated by `assertParticipant` (assignee ∨ creator ∨ giver, else 403); `update(actor, id, dto)`; `remove(actor, id)` owner-only (decision 10). Two named predicates carry all of it: `isParticipant(task, actorId)` and `isOwner(task, actorId)` (`createdById ∨ assignedById`).

  **Authorization is split by field group, because content edits and status changes share one PATCH.** The source conflated them and this plan's earlier draft contradicted itself ("only the giver can edit" versus "the assignee moves statuses"). The settled rules:
  - **Content fields** (`title`, `description`, `deadline`) — **owners only**, `isOwner` per decision 10.
  - **`status`** — by the machine below, independent of ownership.
  - **A payload mixing both** is authorized field-group by field-group: an actor who is only the assignee and sends `{status, title}` gets a 403 for the whole request. **Nothing is ever silently dropped or partially applied** — the request either fully applies or fully fails.
  - A self-assigned task has one person as owner and assignee, so that person passes both checks.

  **Status machine** — exhaustive, no silent fall-through:
  | Current | Requested | Who may | Result |
  |---|---|---|---|
  | `Принято` | anything | nobody | 403 «Задание уже принято» — the task is terminal and **frozen for PATCH entirely**, content fields included. Only `DELETE` by an owner remains. |
  | `Выполнено` | `Принято` | giver only (`assignedById`) | ok |
  | not `Выполнено` | `Принято` | — | 403 «Принять можно только выполненное задание» (checked before the giver check, so a participant who is not the giver gets the clearer of the two messages) |
  | not `Принято` | one of `ASSIGNEE_STATUSES` | assignee only | ok. The three non-terminal statuses form a free set — the assignee may move to any of them in any order, including backwards (`Выполнено` → `В работе`) and to the current value (a no-op). This is deliberate: there is no evidence a strict order is wanted, and inventing one would reject legitimate corrections. |
  | not `Принято` | one of `ASSIGNEE_STATUSES`, actor is any participant other than the assignee | — | 403 «Статус меняет исполнитель» |

  Acceptance stays the giver's alone rather than any owner's: letting the creator accept would let a «мне выдали» user accept their own task, which is exactly the hole decision 7 closed.

  `ASSIGNEE_STATUSES` comes from `task.entity.ts` (Phase 1); the DTO's `@IsIn(TASK_STATUSES)` already rejects a status outside the union, so the machine never sees an unknown value.
- `backend/src/tasks/tasks.controller.ts` — `GET /tasks/:id`, `PATCH /tasks/:id`, `DELETE /tasks/:id`, all with `@Param('id', ParseIntPipe)` — the PKs are integers and the rest of the codebase (`users.controller.ts`) pipes them, without which TypeORM would be handed a string. `@Get(':id')` declared last. All three map through `toTaskResponse`.
- `frontend/src/entities/task/model/queries.ts|mutations.ts` — `useTask(id)`, `useUpdateTask()`, `useDeleteTask()`, invalidating both list boxes and the detail key.
- `frontend/src/features/edit-task/ui/edit-task-dialog.tsx` — new.
- `frontend/src/entities/task/lib/permissions.ts` — new. `canEditContent`, `canDelete`, `canAccept`, `canSetStatus`, taking `(task, viewerId)` and mirroring the backend predicates exactly. The UI renders from these rather than re-deriving role logic per component, so backend and frontend cannot drift apart; covered by their own unit test.
- `frontend/src/features/task-status/ui/task-status-actions.tsx` — new. Assignee's status buttons and the giver's «Принять задание», rendered from `permissions.ts`.
- `frontend/src/pages/task/` — new. Detail page: title, description, deadline, participants, status actions, edit and delete for owners, confirm-on-delete.
- `frontend/src/app/providers/router-provider.tsx` — `<Route path="/tasks/:id" .../>`.
- Tests: extend `tasks.service.spec.ts`; `permissions.test.ts`, `task-status-actions.test.tsx`, `task-page.test.tsx`.
- `MEMORY.md`, `STRUCTURE.md` — record the detail page and the three routes.

**Acceptance criteria:**
- [ ] A non-participant gets 403 on read, update and delete.
- [ ] Only the assignee moves a task between non-terminal statuses; only the giver accepts, and only from «Выполнено».
- [ ] «Принято» is terminal — PATCH is rejected entirely, content fields included, and the UI hides every action but an owner's delete.
- [ ] Only an owner (creator ∨ giver) edits content or deletes; deletion asks for confirmation. In the «мне выдали» flow the user who entered the task can still fix and delete it.
- [ ] A mixed content+status payload from someone entitled to only one of the two groups is rejected whole — never partially applied.
- [ ] The card list reflects a status change without a manual refresh.
- [ ] `MEMORY.md` / `STRUCTURE.md` updated for what this phase shipped.
- [ ] Tests written and passing; lint + build green.

**Implementation outline:**
1. `isParticipant` / `isOwner`, the status machine and the field-group split in the service, with the ported spec cases.
2. The three routes, `ParseIntPipe` on `:id`, `@Get(':id')` last.
3. `entities/task/lib/permissions.ts`, then the detail page, status actions, edit dialog, delete confirm.
4. `MEMORY.md` / `STRUCTURE.md`.
5. Self-review + tests + verification.

**Test strategy:**
- Unit (Jest): every row of the status-machine table above, from each of the four roles (assignee, giver, creator-who-is-the-assignee, non-participant) — i.e. the full cross-product, so nothing falls through; content edit allowed for both owners and refused for an assignee who is not an owner; mixed payload refused whole; PATCH on an accepted task refused including content-only; empty payload refused; participant guard on all three routes; delete by a non-owner rejected; the «мне выдали» creator can edit and delete but cannot accept; a non-numeric `:id` is a 400 from `ParseIntPipe`.
- Unit (Vitest/RTL): buttons shown match the viewer's role; a closed task shows no actions but an owner's delete.
- Manual: run a task through Новое → В работе → Выполнено → Принято across two accounts.

---

## Phase 3: Task comments

**Estimate:** 1 hour

**What changes:**
- `backend/src/migrations/1783600000000-CreateTaskComment.ts` — new, same style as Phase 1's (raw SQL, named constraints, real `down()`). Table `"task_comment"`: `"id" SERIAL PK` (`PK_task_comment`), `"taskId" integer NOT NULL`, `"authorId" integer NOT NULL`, `"text" text NOT NULL`, `"createdAt" TIMESTAMP NOT NULL DEFAULT now()`. FKs `FK_task_comment_task` → `"task"("id") ON DELETE CASCADE` and `FK_task_comment_author` → `"user"("id") ON DELETE CASCADE`. Index `IDX_task_comment_taskId`. `down()` drops the table.
- `backend/src/tasks/task-comment.entity.ts` — new, `@Entity('task_comment')`, with `@ManyToOne` + `@JoinColumn` relations and `@Index()` on `taskId`.
- `backend/src/tasks/dto/create-comment.dto.ts` — new. `text` `@IsString() @IsNotEmpty() @MaxLength(5000)`, with a `@Transform` trim so whitespace-only text is rejected by `@IsNotEmpty` rather than stored.
- `backend/src/tasks/dto/comment-response.dto.ts` — new. `{ id, text, createdAt, author: {id, username} }` — same reason as the task response: the raw entity with its `author` relation would leak `role` and `mustChangePassword`.
- `backend/src/tasks/tasks.service.ts` — `listComments(actor, taskId)` and `addComment(actor, taskId, dto)`, both participant-gated; `removeComment(actor, taskId, commentId)`, author-only, and 404 when the comment exists but belongs to another task. Commenting stays open on an accepted («Принято») task — the task is frozen for edits, not for discussion. Task deletion now relies on the FK cascade rather than the source's manual transaction.
- `backend/src/tasks/tasks.controller.ts` — `GET /tasks/:id/comments`, `POST /tasks/:id/comments`, `DELETE /tasks/:id/comments/:commentId`, all with `ParseIntPipe` on both params and **all declared above the Phase 2 `@Get(':id')`**, which must remain the last route in the file.
- `frontend/src/features/task-comments/` — new. Thread list, composer with Ctrl+Enter submit, delete on own comments, `refetchInterval` of 15 s replacing the source's manual `setInterval`.
- `frontend/src/pages/task/` — mount the thread.
- Tests: extend `tasks.service.spec.ts`; `task-comments.test.tsx`.
- `MEMORY.md`, `STRUCTURE.md` — record the new module, page and routes.

**Acceptance criteria:**
- [ ] Any participant reads and posts; a non-participant gets 403.
- [ ] Only the author deletes their own comment; a comment id belonging to another task is a 404, not a cross-task delete.
- [ ] Comment responses expose only `{id, username}` for the author.
- [ ] `@Get(':id')` is still the last route declared in the controller after the comment routes are added.
- [ ] Deleting a task removes its comments via the FK cascade; deleting a user removes their comments too.
- [ ] The thread refreshes on an interval without losing composer input.
- [ ] Ctrl+Enter submits; empty and whitespace-only text is rejected.
- [ ] Tests written and passing; lint + build green.

**Implementation outline:**
1. Migration, entity, service methods, routes in the correct declaration order.
2. Thread and composer, wired to TanStack Query with the polling interval.
3. `MEMORY.md` / `STRUCTURE.md`.
4. Self-review + tests + verification.

**Test strategy:**
- Unit (Jest): participant gate on both reads and writes; author-only delete; cascade removes comments with the task.
- Unit (Vitest/RTL): Ctrl+Enter posts, empty text blocked, own comment shows delete and others' do not.
- Manual: comment from two accounts on one task and watch the poll pick up the other side.

---

## Assumptions (проверено)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | Sidebar items come from one `NAV_ITEMS` array | `Read frontend/src/widgets/app-sidebar/ui/sidebar-content.tsx:10-16` | ✅ |
| 2 | Authenticated routes nest inside `AppLayout`; `/tasks` is free | `Read frontend/src/app/providers/router-provider.tsx:78-95` | ✅ |
| 3 | ~~`/` and `/users` are already taken~~ — **corrected:** the router declares `/login`, `/register`, `/`, `/accounts`, `/monitoring`, `/monitoring/:id`, `/scraper`, `/about`. `/users` is **free**; `/tasks` and `/tasks/:id` are free too, which is all this plan needs | `Read frontend/src/app/providers/router-provider.tsx` | ✅ (claim corrected) |
| 4 | Our `User` PK is an integer, the source used uuid | `backend/src/users/entities/user.entity.ts:17-18` vs `hierarchy/backend/src/tasks/task.entity.ts:14-15` | ✅ |
| 5 | Our `User` has no `fullName`/`title`; `Account` has `fullName` and `telegramUsername`, joinable to `user.username` — rejected in decision 4 for being lossy | `backend/src/users/entities/user.entity.ts`, `backend/src/accounts/entities/account.entity.ts:20-49`, `users.service.ts:ensureForTelegramUsername` | ✅ |
| 6 | `task` / `task_comment` table names are free, and all nine existing tables are singular | `grep -rn "@Entity(" backend/src` — 9 hits, all singular | ✅ |
| 7 | `GET /users` is admin-only (`@Roles('admin')`), so the assignee dropdown needs a new route; `RolesGuard` returns true when a route has no `@Roles` metadata, so the new route needs no decorator | `backend/src/users/users.controller.ts:73-77`, `backend/src/auth/guards/roles.guard.ts:26-29` | ✅ |
| 8 | A global `JwtAuthGuard` protects everything unless `@Public()` | `backend/src/app.module.ts` `APP_GUARD` providers, `auth/guards/jwt-auth.guard.ts` | ✅ |
| 9 | We use migrations, not `synchronize` — the source had none | `backend/src/config/typeorm.config.ts:24` (`synchronize: false`), 26 files in `backend/src/migrations/` | ✅ |
| 10 | Our UI kit is Radix (`asChild`), the source's is Base UI (`render=`) | `frontend/package.json` (`radix-ui ^1.4.3`), `shared/ui/dialog.tsx` | ✅ |
| 11 | We are on Tailwind v4 with no config file; the source is v3 | `frontend/package.json` (`tailwindcss ^4.3.0`, `@tailwindcss/vite`) | ✅ |
| 12 | No Tabs component exists yet, but `radix-ui` is installed | `ls frontend/src/shared/ui` (17 files, no tabs), `frontend/package.json` | ✅ |
| 13 | The source's task spec is 323 lines and portable | `wc -l hierarchy/backend/src/tasks/tasks.service.spec.ts` = 323 | ✅ |
| 14 | Migration style here is raw SQL + named constraints + a real `down()`, timestamps are `TIMESTAMP` not `timestamptz` | `1783300000000-CreateScraperTables.ts`, `1783400000000-AddScrapeTopics.ts`, `1781285357217-CreateUser.ts` | ✅ |
| 15 | `frontend/src/entities/user` already exists and must be extended, not created | `entities/user/{index.ts,api/users-api.ts,model/queries.ts,model/types.ts,model/mutations.ts}` | ✅ |
| 16 | There is no Textarea and no Radix Select in the codebase; dropdowns are native `<select>` | `grep -rn textarea src` → empty; `shared/ui/pagination.tsx:40`, `features/manage-users/ui/account-role-select.tsx:27` | ✅ |
| 17 | The source's `create()` always wrote `assignedById`, never null, so an `IS NULL` outbox branch would be dead code | `hierarchy/.../tasks.service.ts` `assignedById: dto.assignedById ?? actor.id`, spec case «defaults assignedById to the creator» | ✅ (drove decision 7) |
| 18 | `AuthenticatedUser` carries `{id, username, role, mustChangePassword}` — enough for every check here | `backend/src/auth/auth.types.ts` | ✅ |

---

## Out of scope (явно не делаем)

- The source's login page, `AuthContext`, `RequireAuth`, API client and token handling — ours replace all of them.
- The source's `/employees` CRUD and users page — our `manage-users` feature already covers it.
- The source's `seed.ts` (it truncates tables), its `docker-compose.yml`, Tailwind config, PostCSS config, `components.json`, `vite.config.ts` and CSS files.
- Its `:root { font-size: 18px }` — carrying it over would rescale the whole app.
- Its dead columns `parentId`, `email`, `phone` and the org-hierarchy concept the project is named after.
- Real names on the board (see decision 4), notifications, attachments, search, pagination, audit log — none exist in the source either.

---

## Risks / Unknowns

- **Two identity models meeting** — the source assumed its own `Employee` in 13 places. Mitigation: those places are enumerated in the map, and every one is either deleted or re-typed to `AuthenticatedUser`; nothing is copied without being re-pointed.
- **The ported spec is written against uuid ids and `isAdmin`.** Mitigation: it is re-pointed as part of Phase 1, not carried over verbatim, and its admin-exclusion cases are deleted per decision 3.
- **Base UI → Radix rewrite of six dialog trigger sites** is easy to get subtly wrong (`render=` vs `asChild`). Mitigation: we build the dialogs against our own `shared/ui/dialog` rather than porting the source's UI kit at all.
- **The source has effectively no frontend tests** (36 lines total), so its UI behaviour is unverified. Mitigation: each phase writes our own RTL tests rather than trusting the original.
- **`box=outbox` semantics.** Resolved rather than mitigated: decision 7 makes `assignedById` NOT NULL, so outbox is a plain equality and there is no null case to mis-translate.

- **`GET /users/assignable` widens username enumeration.** Today the full login list is admin-only. This endpoint hands `{id, username}` for every user to any authenticated caller. That matters more than usual here, because `UsersService` auto-provisions logins from Telegram usernames with a shared `DEFAULT_PASSWORD = '123456'` and `mustChangePassword = true` — so the list doubles as a list of accounts that may still be on the default password. Mitigations in place: the response carries no `role`, no `createdAt` and no `mustChangePassword`, so it does not identify *which* accounts are still on the default; the caller must already hold a valid session; and the global throttler (120 req/min) caps enumeration speed. The underlying weakness is the shared default password, which predates this feature and is out of its scope.
  **Open question for the human:** is exposing the full login list to every authenticated user acceptable? If not, the alternatives are (a) keep it admin-only and let non-admins pick an assignee by typing an exact username (worse UX, same enumeration via probing), or (b) fix the root cause by issuing per-user random initial passwords. This plan assumes «acceptable»; say so if not.

- **Cascade blast radius.** All three task FKs are `ON DELETE CASCADE`, so deleting one user removes tasks where they are the assignee, the creator *or* the giver — including tasks whose *other* participant is still active and may still care about them. This is the deliberate choice over the alternatives (orphaned rows, or `SET NULL` with the ownership-transfer hole described in decision 7). Admin user deletion is already a rare, guarded action (`users.controller.ts` blocks self-deletion), so the exposure is small.

---

## Golden Rule compliance

- ✅ Каждая фаза production-ready и деплоится отдельно. Phase 1 на своих ногах: задания создаются, попадают в нужный ящик, видны обоим сторонам. Единственная оговорка — фильтры по статусу и бейджи «непринятых» в Phase 1 работают на данных, где статус всегда «Новое»; логика полностью реализована и покрыта тестами, но по-настоящему оживает в Phase 2. Это не заглушка (кода «на потом» нет), а следствие того, что срез вертикальный.
- ✅ Нет stub/MVP/placeholder паттернов
- ✅ Vertical slices (создание → карточка → обсуждение), не горизонтальные слои
- ✅ Тесты внутри каждой фазы, не отдельной фазой
- ✅ Claude-scale эстимация (часы, 1-2 сессии)
- ✅ NO FALLBACKS: убраны `assignedById ?? createdById` (решение 7), молчаливый дефолт `box` на inbox (Phase 1), частичное применение смешанного PATCH-payload (Phase 2), и сырая 23503 вместо 404 при несуществующем участнике (Phase 1)
- ✅ Research-артефакт `.claude/research/task-board-merge.md` вынесен в шаг 0 Phase 1, как требует CLAUDE.md
- ✅ `MEMORY.md` / `STRUCTURE.md` обновляются в каждой фазе, а не только в последней — иначе фазы 1 и 2, которые деплоятся сами по себе, уезжали бы в прод недокументированными
- ✅ Устранены внутренние противоречия: «только выдавший редактирует» против «исполнитель двигает статус» (решение 10 + разделение по группам полей), и `ON DELETE SET NULL` против «реальные FK с CASCADE» (решение 7)
