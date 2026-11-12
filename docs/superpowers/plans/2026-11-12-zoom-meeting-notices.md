# Zoom-встречи в обязательных уведомлениях — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** обязательное уведомление типа «Zoom-встреча»: каждый получатель входит в Zoom по личной ссылке под названием своего ПССИ, администратор видит «Зашли / Не зашли».

**Architecture:** расширяем существующий модуль `backend/src/notices` (получатели — должности и/или конкретные люди, только с логином на сайте) и добавляем модуль `backend/src/zoom` (ключи Server-to-Server OAuth в `app_setting` под шифром `CredentialCipher`, HTTP-клиент Zoom API на `fetch`, забор отчёта об участниках кроном). Регистрация получателей — Zoom Meeting Registrants API; присутствие — отчёт `report/meetings/{id}/participants` по `registrant_id`.

**Tech Stack:** NestJS 11 + TypeORM + PostgreSQL, `@nestjs/schedule`; React + TanStack Query + i18next (ru/ky).

**Spec:** `docs/superpowers/specs/2026-11-12-zoom-meeting-notices-design.md`

## Global Constraints

- Имя регистранта в Zoom = действующее подразделение сотрудника один в один (`effectiveSubdivision(account, today)` из `backend/src/accounts/lib/secondment.ts`), без должности и ФИО.
- Получатели — только действующие карточки **с логином на сайте** (связь логин ↔ карточка — `ACCOUNT_OF_USER` из `backend/src/chat/chat-directory.service.ts`).
- Окно Zoom-уведомления показывается с `startsAt − 30 минут` до `endsAt`; после перехода по ссылке — больше не показывается.
- Принимаются только разовые запланированные встречи Zoom (`type = 2`); PMI и повторяющиеся — отказ с объяснением.
- Регистрация с автоодобрением (`approval_type = 0`), письма регистрантам выключены.
- «Зашёл» — только по отчёту Zoom (`registrant_id` среди участников); до отчёта — отдельная пометка «перешёл по ссылке».
- Секрет Zoom никогда не возвращается в ответах API и не пишется в лог.
- Telegram не используется.
- Миграции: проверять колонки через `information_schema`, не падать на расхождении данных (прод опережает main, см. MEMORY).
- Права: Zoom-уведомления и отчёт — `notices.manage` / `notices.view`; ключи Zoom — `notices.manage` *(решение исполнителя)*.

## Review Focus

1. Получатель появился после создания (должность проставили позже) — при клике сервер регистрирует его в Zoom «на лету», а не отдаёт 404. Тест в Task 3.
2. Zoom API недоступен или ключи неверны при создании — уведомление не создаётся, админ видит понятную ошибку Zoom, а не 500. Тест в Task 3.
3. Отчёт Zoom ещё не готов (Zoom отдаёт 404/3001 сразу после встречи) — крон повторяет позже, ошибка видна в отчёте, «зашли» не обнуляются. Тест в Task 4.
4. Участник вошёл по общей ссылке (`registrant_id` пуст) — не ломает разбор, просто не засчитывается. Тест в Task 4.
5. Двойной клик / два окна на «Войти в Zoom» — одна регистрация, без дубля и без 500. Тест в Task 3.

---

### Task 1: Получатели — должности и/или конкретные люди, только с логином

**Files:**
- Create: `backend/src/migrations/1794300000000-NoticeRecipientsByPerson.ts`
- Modify: `backend/src/notices/entities/mandatory-notice.entity.ts`, `notices.sql.ts`, `notices.service.ts`, `notices.controller.ts`, `dto/create-notice.dto.ts`, `notices.sql.spec.ts`
- Modify (frontend): `entities/mandatory-notice/{model/types.ts, api/notices-api.ts, model/queries.ts, index.ts}`, `pages/notices/ui/create-notice-dialog.tsx`, `pages/notices/ui/notices-page.test.tsx`, locales ru/ky
- Create (frontend): `pages/notices/ui/people-picker.tsx`

**Interfaces:**
- Produces: колонка `mandatory_notice."accountIds" int[] NOT NULL DEFAULT '{}'`, `positions` получает `DEFAULT '{}'`; `CreateNoticeDto.accountIds?: number[]`; `GET /notices/candidates` → `NoticeCandidate[] = { accountId, fullName, position, pssiName }` (действующие с логином, сортировка по ФИО); фрагмент SQL `RECIPIENTS` учитывает `accountIds` и логин; `PENDING_SQL($1 accountId, $2 position)` — по должности **или** по `accountIds`.

- [ ] Тест `notices.sql.spec`: `should_reach_people_picked_by_name_without_matching_position` — уведомление с `positions: []`, `accountIds: [id]` попадает в `pending` этого сотрудника и в отчёт.
- [ ] Тест: `should_skip_cards_without_login` — карточка с подходящей должностью, но без логина, не входит в `total`/получателей.
- [ ] Тест: `should_reject_when_no_positions_and_no_people` — `create` с пустыми обоими → `BadRequestException('Выберите должности или сотрудников')`; несуществующий/уволенный `accountId` → `BadRequestException`.
- [ ] Миграция + сущность + SQL + DTO (`positions` — `ArrayMinSize` снять, `@IsOptional`, `ArrayMaxSize(200)`; `accountIds` — `@IsInt({each})`, `ArrayMaxSize(500)`); `pending` больше не выходит рано при `position === null`.
- [ ] `GET /notices/candidates` (`notices.manage`), объявлен выше `:id`.
- [ ] Фронт: `PeoplePicker` (поиск по ФИО/ПССИ, выбранные — чипсы с крестиком), в форме — «Должности» и «Сотрудники», валидность: должности или сотрудники.
- [ ] Прогон `npx jest src/notices`, `npx vitest run src/pages/notices`, lint, build — зелёные; commit `feat(notices): получатели поимённо и только с логином на сайте`.

### Task 2: Подключение к Zoom (ключи, клиент, статус)

**Files:**
- Create: `backend/src/zoom/{zoom.module.ts, zoom-credentials.service.ts, zoom.client.ts, zoom.errors.ts, zoom-link.ts, zoom.controller.ts, dto/save-zoom-credentials.dto.ts}` + `*.spec.ts` к сервису, клиенту, ссылке
- Modify: `backend/src/app.module.ts`
- Create (frontend): `entities/zoom/{api/zoom-api.ts, model/types.ts, model/queries.ts, index.ts}`, `pages/notices/ui/zoom-settings-dialog.tsx`
- Modify (frontend): `pages/notices/ui/notices-page.tsx` (кнопка «Подключение Zoom» при `notices.manage`), locales
- Create: `docs/ZOOM.md`

**Interfaces:**
- Produces:
  - `parseZoomLink(url: string): { meetingId: string; password: string | null } | null` — `https://{*.}zoom.us/j/<digits>[?pwd=]`; `/my/...` и прочее → `null`.
  - `ZoomCredentialsService.getStatus(): { configured: boolean; accountId: string | null; clientId: string | null; lastError: string | null }`, `.save({accountId, clientId, clientSecret})` (проверка: получить токен и `GET /users/me`; неверные ключи → 400 с текстом Zoom), `.requireCredentials()`.
  - `ZoomClient`: `getMeeting(id) → { id, type, topic, startTime: Date, durationMinutes }`, `enableRegistration(id)`, `addRegistrants(id, [{email, firstName}]) → [{email, registrantId, joinUrl}]` (пачками по 30, `batch_registrants`, `auto_approve: true`), `addRegistrant(id, {email, firstName})`, `listParticipants(id) → { registrantId: string | null }[]` (`/report/meetings/{id}/participants`, `page_size=300`, `include_fields=registrant_id` на каждой странице, `next_page_token`). Токен OAuth (`POST https://zoom.us/oauth/token?grant_type=account_credentials&account_id=…`, Basic) кэшируется до `expires_in − 60 с`; 401 → один сброс кэша и повтор. Ошибки Zoom — `ZoomApiError(status, code, message)`.
  - Ключи `app_setting`: `zoom.account_id`, `zoom.client_id`, `zoom.client_secret` (шифр), `zoom.last_error`.
  - `GET /zoom/status`, `PUT /zoom/credentials` — `notices.manage`.

- [ ] Тесты `zoom-link.spec`: `https://us06web.zoom.us/j/85012345678?pwd=abc` → `{meetingId:'85012345678', password:'abc'}`; `https://zoom.us/my/room` → `null`; `https://evil.com/j/123` → `null`.
- [ ] Тесты `zoom.client.spec` (fetch замокан): токен кэшируется (второй вызов без запроса токена); пагинация отчёта склеивает страницы и шлёт `include_fields` на каждой; `addRegistrants` режет 65 человек на 3 запроса; ошибка Zoom → `ZoomApiError` с `message` из тела.
- [ ] Тесты `zoom-credentials.service.spec`: секрет хранится зашифрованным и не входит в `getStatus()`; неверные ключи → `BadRequestException` и ничего не сохранено.
- [ ] Реализация, модуль (`imports: [SettingsModule, InstagramModule]` ради `CredentialCipher`), регистрация в `app.module.ts`.
- [ ] Фронт: диалог с тремя полями (секрет — `type="password"`, пустой при открытии, «оставьте пустым, чтобы не менять» не нужно — сохраняются все три), статус «Подключено / Не подключено / ошибка».
- [ ] `docs/ZOOM.md`: marketplace.zoom.us → Develop → Build App → Server-to-Server OAuth; права (scopes) `meeting:read:meeting:admin`, `meeting:update:meeting:admin`, `meeting:write:registrant:admin` (и batch), `report:read:list_meeting_participants:admin`, `user:read:user:admin`; Activate; три значения → «Уведомления → Подключение Zoom».
- [ ] Гейты зелёные; commit `feat(zoom): подключение к Zoom API через Server-to-Server OAuth`.

### Task 3: Zoom-уведомление — создание, регистрация, окно «Войти в Zoom»

**Files:**
- Create: `backend/src/migrations/1794400000000-ZoomNotices.ts`, `backend/src/notices/entities/zoom-registrant.entity.ts`, `backend/src/notices/zoom-notices.service.ts` (+ `.spec.ts`)
- Modify: `mandatory-notice.entity.ts`, `notices.sql.ts`, `notices.service.ts`, `notices.controller.ts`, `notices.module.ts`, `dto/create-notice.dto.ts`, `notices.sql.spec.ts`
- Modify (frontend): `entities/mandatory-notice/*`, `pages/notices/ui/create-notice-dialog.tsx`, `features/mandatory-notice-gate/ui/mandatory-notice-gate.tsx` (+ test), locales

**Interfaces:**
- Consumes: Task 1 (`accountIds`, `NoticeCandidate`), Task 2 (`ZoomClient`, `parseZoomLink`, `ZoomCredentialsService.requireCredentials`).
- Produces:
  - `mandatory_notice`: `kind varchar NOT NULL DEFAULT 'regular'` (`'regular' | 'zoom'`), `zoomMeetingId varchar NULL`, `startsAt timestamptz NULL`, `endsAt timestamptz NULL`, `zoomReportAt timestamptz NULL`, `zoomReportError text NULL`.
  - Таблица `mandatory_notice_zoom_registrant`: `id`, `noticeId` (FK CASCADE), `accountId` (FK CASCADE), `registrantId varchar`, `joinUrl varchar(2000)`, `clickedAt timestamptz NULL`, `attended boolean NOT NULL DEFAULT false`, `UNIQUE(noticeId, accountId)`.
  - `CreateNoticeDto.kind?: 'regular' | 'zoom'`; для `zoom` — `linkUrl` обязателен (ссылка Zoom), `body` может быть пустым.
  - `startsAt/endsAt` берутся из встречи Zoom (`start_time`, `duration`), а не вводятся вручную *(решение исполнителя: исключает расхождение с Zoom)*; встреча без `start_time` или с `type ≠ 2` → 400 «Нужна разовая запланированная встреча…».
  - `GET /notices/:id/zoom` (любой авторизованный): если уведомление адресовано ему и окно открыто — регистрирует при отсутствии регистрации, ставит `clickedAt`, `302` на `joinUrl`; иначе 404. Email регистранта: `acc-<accountId>@zoom.ssi-dev.com`; `firstName` = `effectiveSubdivision(...)`, обрезка до 64 символов.
  - `PendingNotice` += `kind`, `startsAt`, `endsAt`; Zoom-уведомление в `pending` только в окне `[startsAt − 30 мин, endsAt)` и без `clickedAt`.

- [ ] Тест `zoom-notices.service.spec` (ZoomClient замокан): `create` вызывает `enableRegistration`, затем `addRegistrants` с `firstName` = ПССИ (у прикомандированного — принимающее подразделение) и сохраняет `registrantId/joinUrl` каждому; ошибка Zoom на любом шаге → `BadRequestException` с текстом Zoom и **нет** строки уведомления.
- [ ] Тест: `should_reject_recurring_or_personal_room` — `type: 8` → 400; ссылка `/my/` → 400.
- [ ] Тест: `should_register_late_recipient_on_click` — получатель без строки регистрации → `addRegistrant` и редирект на его `joinUrl`.
- [ ] Тест: `should_not_double_register_on_double_click` — два параллельных `join` → один `addRegistrant`, второй берёт сохранённую строку (уникальный индекс + перечитывание).
- [ ] Тест `notices.sql.spec`: окно — за 31 минуту до начала `pending` пуст, за 29 — есть, после `endsAt` — пуст, после `clickedAt` — пуст.
- [ ] Миграция, сущности, сервис, маршрут `:id/zoom` (до `:id`), `ack` для Zoom-уведомлений → 400 (у них нет «Сделал»).
- [ ] Фронт: в форме переключатель «Обычное / Zoom-встреча»; для Zoom — поле «Ссылка на встречу Zoom», без обязательного текста; если Zoom не подключён — подсказка и кнопка «Подключение Zoom». Окно: тема, «Начало в HH:mm», текст, кнопка-ссылка «Войти в Zoom» (`href` = `/api/notices/:id/zoom`, `target="_blank"`), по клику уведомление убирается из кэша `pending`.
- [ ] Гейты зелёные; commit `feat(notices): Zoom-встреча с личными ссылками под названием ПССИ`.

### Task 4: Отчёт «Зашли / Не зашли»

**Files:**
- Create: `backend/src/notices/zoom-attendance.scheduler.ts` (+ `.spec.ts`)
- Modify: `zoom-notices.service.ts` (+ spec), `notices.sql.ts`, `notices.service.ts`, `notices.controller.ts`, `notices.module.ts`
- Modify (frontend): `entities/mandatory-notice/*`, `pages/notices/ui/notice-detail-sheet.tsx`, `pages/notices/ui/notices-page.tsx`, `notices-page.test.tsx`, locales

**Interfaces:**
- Consumes: Task 2 `ZoomClient.listParticipants`, Task 3 таблица регистраций.
- Produces:
  - `ZoomNoticesService.fetchReport(noticeId): Promise<void>` — ставит `attended = true` тем, чей `registrantId` есть среди участников (остальным — `false`), `zoomReportAt = now`, `zoomReportError = null`; ошибка Zoom → `zoomReportError = текст`, `attended` не трогаются.
  - Крон `*/10 * * * *` (`APP_TIME_ZONE`): Zoom-уведомления с `endsAt < now − 10 мин`, `zoomReportAt IS NULL`, `endsAt > now − 7 дней`; каждая отдельно в try/catch.
  - `POST /notices/:id/zoom-report` (`notices.manage`) — забрать сейчас.
  - `NoticeView` += `kind`, `startsAt`, `endsAt`, `zoomReportAt`, `zoomReportError`, `clicked`; для Zoom `acked` = число `attended`. `NoticeRecipient` += `clickedAt`, `attended` (`null` у обычных).

- [ ] Тест: `should_mark_attended_by_registrant_id` — участники `[{registrantId:'r1'},{registrantId:null}]` → у `r1` `attended`, у `r2` нет, пустой `registrantId` не ломает.
- [ ] Тест: `should_keep_attendance_when_report_not_ready` — `ZoomApiError(404)` → `zoomReportError` записан, прежние `attended` на месте.
- [ ] Тест крона: берёт только завершившиеся > 10 мин назад и без отчёта; падение одного уведомления не останавливает остальные.
- [ ] Реализация + SQL-статистика.
- [ ] Фронт: у Zoom-уведомления карточка «Зашли N из M», вкладки «Не зашли» / «Зашли» (копирование как у обычных); пока отчёта нет — строка «Отчёт Zoom появится после окончания встречи», в списке «Не зашли» пометка «перешёл по ссылке» у кликнувших; кнопка «Обновить из Zoom»; `zoomReportError` — красной строкой; строка «Вошедшие по общей ссылке, а не по личной, в отчёт не попадают».
- [ ] Гейты зелёные (полный backend jest с `REDIS_URL=redis://127.0.0.1:56379`, frontend vitest, lint, build); обновить `MEMORY.md`, `STRUCTURE.md`, `docs/ROLES.md`; commit `feat(notices): отчёт Zoom «Зашли / Не зашли»`.
