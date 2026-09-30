# Plan: PR #5 (чат кабинетов + единый Mini App) — довести до выкатки и влить

**Goal:** влить PR #5 в `main` так, чтобы первая автовыкатка прошла, прод не упал, кнопка КПД в Telegram не пропала, а найденные ревью дыра безопасности и регрессии КПД были закрыты до прода.

**Context:** владелец попросил смержить PR Баатырбека. Ветка уже слита со свежим `main` (конфликт только в MEMORY.md, решён), CI зелёный (1266 тестов бэкенда, миграции на чистом PG 17). Три ревью (безопасность, данные/прод, фронт/КПД) нашли: обязательные новые env — без них бэкенд падает; `KPD_MINIAPP_URL` → `MINIAPP_URL` — без неё бот снимает кнопку меню у всех; сокет и изменяющие запросы не проверяют источник при `SameSite=None`-куке Mini App; Mini App потерял черновик КПД и показывает сырые английские ошибки без «Повторить».

**Total estimate:** 2–3 часа, одна сессия.

---

## Phase 1: PR #5 готов к проду и влит

**Estimate:** 2–3 часа

**What changes (в ветке `feature/cabinet-chat`, коммиты поверх работы автора):**

Безопасность:
- `backend/src/common/cross-origin-protection.ts` — новый, чистая функция `isCrossOriginRequest({ secFetchSite, origin, host })` по алгоритму Go 1.25 `http.CrossOriginProtection`: `Sec-Fetch-Site` есть → свой только `same-origin`/`none`; нет → нет `Origin` → свой (не браузер); иначе `new URL(origin).host === host`, битый Origin — чужой. Не зависит от `FRONTEND_ORIGIN` (на проде он `http://10.80.10.128`, а сайт живёт на `https://ssi-dev.com` — сверка с ним сломала бы всё).
- `backend/src/common/cross-origin-protection.middleware.ts` — Express-middleware: изменяющий метод (POST/PUT/PATCH/DELETE) + кросс-сайтовый запрос → 403 с понятным текстом и `warn` в лог (метод, путь, origin). Безопасные методы не проверяются.
- `backend/src/main.ts` — `app.use(...)` сразу после `cookieParser`.
- `backend/src/realtime/io-adapter.ts` — `allowRequest`: та же функция для КАЖДОГО запроса рукопожатия независимо от метода (атака — это как раз GET-апгрейд).
- `backend/src/chat/media/video.ts` — `-protocol_whitelist file,pipe` и `-format_whitelist` видеоконтейнеров для ffprobe/ffmpeg: недоверенный файл не может заставить ffmpeg читать локальные файлы или ходить в сеть (m3u8).
- Тесты: `cross-origin-protection.spec.ts` (таблица: same-origin, none, cross-site, same-site, нет заголовков, Origin=Host, Origin≠Host, порт, битый Origin), middleware (403 на чужой POST, пропуск GET и своего POST), адаптер сокета (чужой отклонён, свой принят), аргументы ffmpeg содержат белые списки.

Прод-готовность:
- `backend/src/miniapp/miniapp.config.ts` — заданный `MINIAPP_URL` обязан быть абсолютным `http(s)://` URL, иначе падение при старте с именем переменной (сейчас битое значение всплывает только при отправке уведомления). Пустой — как у автора (кнопки нет, warn). Тест.
- `scripts/rsync-excludes.txt` — `dev-seed-cabinets.sql` не едет на прод (ставит известный пароль реальным логинам).
- Прод `.env` (сервер, не git; до merge, с резервной копией `.env.bak-2026-09-30`): `S3_ACCESS_KEY` (случайный), `S3_SECRET_KEY` (случайный, 40 симв.), `S3_BUCKET=chat`, `S3_REGION=us-east-1`, `CHAT_MAX_FILE_MB=200`, `CHAT_UPLOAD_PART_MB=10`, `CHAT_TG_DIGEST_DELAY_MIN=5`, `MINIAPP_URL=https://ssi-dev.com/app`. `KPD_MINIAPP_URL` остаётся ДО выкатки: работающий старый бэкенд читает её, и его перезапуск до merge (например, отключение света) без неё снял бы кнопки меню; удаляется после зелёной выкатки. VAPID-тройка — ПОСЛЕ выкатки: она необязательна (нет всех трёх — web push выключен), а ключи генерируются уже установленным в образ backend пакетом `web-push` (`docker compose exec backend node -e …generateVAPIDKeys()`), без скачивания `npx` из интернета на прод; пишутся в `.env` без вывода, `VAPID_SUBJECT=https://ssi-dev.com`, затем `docker compose up -d backend`. Секреты в вывод не печатаются.

Регрессии КПД в Mini App:
- `frontend/src/features/write-kpd/ui/kpd-day-form.tsx` — необязательный `draftKey`: при заданном черновик пишется в `localStorage` на каждое изменение, при открытии подставляется, если отличается от сохранённого; стирается в `onSuccess`. Ошибки хранилища гасятся осознанно, как в старом `kpd-page.tsx`: черновик — удобство, не условие работы.
- `frontend/src/pages/miniapp/ui/kpd-day.tsx` — передаёт `draftKey` = `kpd:draft:<день>` (для «сегодня» — день из ответа сервера).
- Общий `requestFailureText(error, t)` рядом с `ApiError` в `shared/api`: обрыв/таймаут → `common.noAnswer`, 5xx → `common.serverSilent`, отказ с текстом сервера → текст. `KpdDayForm` переходит на него (единственный пользователь `kpdCard.noAnswer/serverSilent`); ключи переезжают в `common.*` в обоих словарях.
- `frontend/src/pages/miniapp/ui/screen.tsx` `Notice` получает необязательное действие; `kpd-day.tsx`, `tasks.tsx`, `task.tsx` — ошибка запроса = переведённый текст + «Повторить» (`refetch`).
- `frontend/src/app/miniapp.tsx` — сбой открытия сессии: переведённый текст + «Повторить» (повторный `openMiniAppSession`), «Закрыть» остаётся.
- `frontend/src/entities/session/model/mutations.ts` — отказ `dropBrowserPushSubscription` перехватывается и не мешает `logout()`: выход выполняется всегда.
- Новые ключи — в `ru.json` и `ky.json`.
- Тесты Vitest: черновик переживает размонтирование и стирается после сохранения; ошибка загрузки дня показывает перевод и «Повторить», по нажатию — повторный запрос; сбой сессии — «Повторить» перезапускает открытие; выход срабатывает при отказе Push API.

Документация:
- `docs/DEPLOY.md` — раздел «Новые переменные окружения»: сначала `.env` на сервере, потом merge; переменные PR #5.
- `MEMORY.md` — запись о слиянии PR #5 и правках; `STRUCTURE.md` — `common/cross-origin-protection*`.

Слияние:
- push ветки → CI зелёный → `gh pr merge 5 --merge` → автовыкатка → проверка прода.
- Комментарий в PR #5: что сделано при слиянии и почему (конфликт, env, безопасность, регрессии КПД), что оставлено на потом — со ссылками на файлы.

**Acceptance criteria:**
- [ ] Кросс-сайтовый POST (`Sec-Fetch-Site: cross-site` или чужой `Origin`) → 403; свой — проходит; запрос без браузерных заголовков (supertest, curl) — проходит. Рукопожатие сокета с чужим Origin отклонено.
- [ ] Вход по ПИНу, сохранение КПД с сайта и из Mini App не сломаны (юнит/e2e + прод: `/api/health` 200, POST логина с неверным ПИНом с `Sec-Fetch-Site: same-origin` → 401, с `cross-site` → 403).
- [ ] Черновик КПД в Mini App переживает закрытие; ошибки — на языке интерфейса и с «Повторить».
- [ ] Прод `.env` содержит все обязательные переменные до merge; бэкап есть; секреты не выведены.
- [ ] Первая автовыкатка после merge зелёная; миграции `CreateCabinets/CreateChat/CreateNotifications` применены; MinIO `healthy`; бот стартовал, кнопка меню ведёт на `/app` (`getChatMenuButton` для одного чата).
- [ ] lint/test/build бэкенда и фронта зелёные локально и в CI; `/review-code` — APPROVE.

**Implementation outline:**
1. `npm ci` в `backend/` и `frontend/` ветки (новые зависимости PR).
2. Безопасность: тесты (сначала падающие) → функция → middleware + адаптер → ffmpeg-флаги.
3. `miniapp.config` проверка URL + тест; `rsync-excludes`.
4. Фронт: общий текст ошибки, `Notice` с действием, черновик, «Повторить», выход; тесты; ключи ru/ky.
5. Гейты локально; self-review diff; `/review-code` до APPROVE.
6. `.env` на сервере (бэкап → дописать обязательные → сверить список ключей без значений).
7. Push → CI → merge PR → наблюдение автовыкатки → проверки прода → VAPID-ключи и удаление `KPD_MINIAPP_URL` → `docker compose up -d backend` → повторная проверка → комментарий в PR.
8. `docs/DEPLOY.md`, `MEMORY.md`, `STRUCTURE.md`.

**Test strategy:**
- Unit (Jest): `cross-origin-protection.spec.ts`, middleware, конфиг Mini App, адаптер сокета, аргументы ffmpeg.
- Unit (Vitest): форма КПД (черновик), экраны Mini App (ошибка + повтор), выход.
- Integration: CI на ветке (миграции на чистом PG 17), живая выкатка.
- Manual/прод: health, 401/403 на логин, `getChatMenuButton`, `docker compose ps` (minio healthy).

---

## Assumptions (проверено)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | Конфликт с main только в MEMORY.md, решён | `git merge-tree`, коммит 6595027 | ✅ |
| 2 | CI ветки зелёный | run на `feature/cabinet-chat` | ✅ |
| 3 | nginx пробрасывает `Host $host` на `/api/` и `/socket.io/` | `frontend/nginx.conf` | ✅ |
| 4 | Прод `FRONTEND_ORIGIN=http://10.80.10.128`, `COOKIE_SECURE=false` | `grep` по `.env` сервера | ✅ |
| 5 | Бэкенд падает без `S3_*`, `CHAT_*` (`getOrThrow`) | `storage.service.ts:62-71`, `chat.config.ts` | ✅ |
| 6 | `kpdCard.noAnswer/serverSilent` используются только в `kpd-day-form.tsx` | `grep` | ✅ |
| 7 | ffmpeg вызывается через `spawn` без shell, аргументы `-i` в `video.ts:89,120` | `grep` | ✅ |
| 9 | backend получает весь `.env` (`env_file: .env`); `/app` отдаёт `app.html`; у `MyDay` есть `day` | `docker-compose.yml:46`, `nginx.conf:94`, `entities/kpd/model/types.ts:9` | ✅ |
| 8 | Входящих вебхуков (внешних POST в API) нет: бот — long polling | `CLAUDE.md` «Внешние API» | ✅ |

---

## Out of scope (явно не делаем, пишем в комментарий PR)

- Пересылка «живой» карточки задачи в чужой кабинет (`chat.service.ts` forward) — решение по дизайну автора.
- Отзыв сессии Mini App при отвязке Telegram/снятии «активен» (сейчас живёт до 12 ч).
- Квоты загрузок и отдельная очередь видео на пользователя.
- Отдельный пользователь MinIO вместо root-ключей.

---

## Risks / Unknowns

- Старые WebView без `Sec-Fetch-Site`: свой POST несёт `Origin` своего хоста → проходит по Host; пустой Origin — пропуск.
- Первая сборка образа с ffmpeg дольше (1–2 мин) — в `timeout-minutes: 20` укладывается.
- Бот при старте переписывает кнопки ~45 чатов на новый URL — ожидаемо.
- Выкатка красная, прод лежит → откат `git revert -m 1 <merge>` + push: новые таблицы и nullable `account.cabinetId` старому коду не мешают, автовыкатка вернёт прежнюю версию; `.env.bak-2026-09-30` — если причина в переменных.
