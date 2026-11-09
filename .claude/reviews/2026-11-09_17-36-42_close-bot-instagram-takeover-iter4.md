# Plan Review — close-bot-instagram-takeover (iter4)

**Timestamp:** 2026-11-09 17:36:42
**Verdict:** `APPROVE`
**Complexity:** MEDIUM
**Plan source:** /Users/mak/Desktop/ССИ/control_like-remove-pin/.claude/plans/close-bot-instagram-takeover.md
**Files touched (по плану):** ~22 (backend сервисы/спеки, frontend entities/features/widgets + i18n, docs)
**Probed assumptions:** 34
**Failed assumptions:** 0
**Applied fixes:** 0

---

## Original Plan (snapshot)

План не менялся в этой итерации — снимок равен текущему файлу плана.
113 строк, sha256 `304e089ee56af3c4f9e74b3b380ac77dffd3becd1c6e1b91fd7538f76d3d7bcf`.
Предыдущие версии — в архивах iter1–iter3 (`.claude/reviews/*close-bot-instagram-takeover*`).

---

## Assumption Register

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | `linkTelegramChat` на `accounts.service.ts:723`, сохраняет до `syncLogin` | read 723-737 | ✅ |
| 2 | `create()` 353-399, `assertUsernameIsFree` до записи, `ensureLogin` после `saveOnPosition` | read | ✅ |
| 3 | `update()` 739-812, `previousLogin` до правок (747), `syncLogin` после `saveOnPosition` | read | ✅ |
| 4 | `assertUsernameIsFree` на `:971`, сравнивает только `username` | read | ✅ |
| 5 | `linkTelegramChatByUsername` (`:621` ветки, `main:601`) | grep обеих веток | ✅ |
| 6 | `main` содержит `awaitingLogin` на 473/595 и `linkTelegramChat` на 698 | `git show main:` | ✅ |
| 7 | `linkTelegramChatByToken` гасит токен только в памяти до `linkTelegramChat` → проверка до `save` сохраняет токен в БД | read 701-721 | ✅ |
| 8 | `loginUsernameOf` = `(tg ?? username).trim().toLowerCase()` (`login-username.ts:14`) | read | ✅ |
| 9 | `CreateAccountDto.telegramUsername` нормализуется `@Transform` (`normalizeTelegramUsername`) | grep dto | ✅ |
| 10 | `UpdateAccountDto` без `telegramUsername` | grep dto | ✅ |
| 11 | `UsersService.findByUsername` публичный, возвращает `User` с `disabledAt` | `users.service.ts:174` | ✅ |
| 12 | `ensureLoginUser` идемпотентен на активный (332-333), перевыдаёт отключённый, глотает unique violation | read 328-362 | ✅ |
| 13 | `renameLogin` без прежнего логина → `ensureLoginUser` (377-381); конфликт 409 (384-391) | read | ✅ |
| 14 | `changePasswordFromTelegram` `:510` резолвит через `loginUsernameOf` | read | ✅ |
| 15 | Mini App: `findActiveByTelegramChatId` → `users.findByUsername(loginUsernameOf)` (66-80) | read | ✅ |
| 16 | `ACCOUNT_OF_USER` на `chat/chat-directory.service.ts:12` с `lower(btrim(COALESCE…))` | grep | ✅ |
| 17 | `IsNull` уже импортирован в `accounts.service.ts`; `Raw` — из того же `typeorm` | read imports | ✅ |
| 18 | `approve`: `create` на `:370`, `linkTelegramChatByUsername` 383, `applyChosenPassword(loginUsernameOf(account))` 397-401 | read | ✅ |
| 19 | `submission.telegramUsername` всегда `null` (195, 217, 285) | grep | ✅ |
| 20 | `handleAdd`: `create` ~`:125`, `PhoneTakenException` → потом общий `ConflictException` «уже в списке» | read 93-140 | ✅ |
| 21 | `linkByToken` уже возвращает `{ok,message} \| null`; бот `if (linked)` 390, лог 391 | read | ✅ |
| 22 | `linkBySharedPhone` кладёт `awaitingLogin` и логирует «awaiting login» (611-630) | read | ✅ |
| 23 | Комментарий над `message:photo` про «шаг 2 регистрации (Instagram-логин)» (553-555) | read | ✅ |
| 24 | Контакт только свой: `contact.user_id !== from.id` (`:429`) | read | ✅ |
| 25 | `recordingBot` в `telegram-bot.miniapp.spec.ts:15`, `on: jest.fn()`, `registerCommands` приватный (`:360`) | read | ✅ |
| 26 | `telegram-bot.contact.spec.ts` проверяет приватный `awaitingLogin` (38), шапка про «ждёт Instagram-логин» (13) | read | ✅ |
| 27 | Моки `linkTelegramChatByUsername`: `submissions.service.spec.ts:62`, `:753`; `telegram-commands.service.spec.ts:60`, 402-433; `accounts.service.spec.ts:513-536` | grep | ✅ (покрыты шагами Phase 1 + grep-критерием по `backend/src`) |
| 28 | `phone-taken.exception.ts` — `ConflictException({statusCode, code, message})` | read | ✅ |
| 29 | `frontend/.../phone-taken.ts`, `phone-taken.test.ts`, экспорт в `entities/account/index.ts:28` | find/grep | ✅ |
| 30 | Ветки 409: `add-account-form.tsx:62-65`, `edit-account-row.tsx:43-46`, `submissions-review.tsx:116-119` (литерал) | read | ✅ |
| 31 | `fields.phoneTaken` в `ru.json:241`, `ky.json:235` | grep | ✅ |
| 32 | `edit-account-row.test.tsx:254-277` — кейсы 409 без кода и `PHONE_TAKEN` | read | ✅ |
| 33 | `STRUCTURE.md:406`, `docs/REGISTRATION.md:31-34`, `MEMORY.md:2393`, `:2957` — актуальные строки | read | ✅ |
| 34 | Других писателей ключа логина нет (`telegramUsername =`, `account.username =`) | grep без spec/migrations | ✅ |

---

## Findings by Dimension

Все 12 dimensions — чисто. Отдельно проверено после трёх раундов патчей:
- Нет устаревших имён (`TelegramHandleTakenException`, `TELEGRAM_HANDLE_TAKEN`, `assertTelegram…`) — везде `LoginTakenException` / `LOGIN_TAKEN` / `assertLoginKeyFree`.
- Phase 1 (`linkTelegramChatToAccount` «с той же проверкой из Phase 2») и Phase 2 (проверка внутри приватного `linkTelegramChat`) согласованы: обёртка наследует проверку без дублирования.
- Утверждение «на пути approve проверка Phase 2 не срабатывает» верно (хэндл всегда `null`), коллизию ловит `create()` до записи.
- `allowDisabledLogin` разведён корректно: `create` — `true` (перевыдача по дизайну `ensureLoginUser`), `link`/`update` — `false` (совпадает с поведением `renameLogin`), отражено в Risks.
- Тесты на существующие дубли (правка не-ключевых полей, повторная привязка тем же хэндлом) защищают от регрессии на «склеенных» карточках.

Мелочи, которые сознательно НЕ правлю (исполнимы без вопросов): тест `/start <token>` указан как `telegram-bot.*.spec.ts` (подходит `contact.spec` с приёмом `recordingBot` и `commands.get('start')`); `<key>` в ответе `/add` выводится как `telegramUsername ?? username`; мок `linkTelegramChatByUsername` в `telegram-commands.service.spec.ts:60` снимается grep-критерием Phase 1. Нумерация строк Assumptions (9 перед 8) — косметика.

---

## Hard Rules Violations

Нет. NO FALLBACKS (fail-closed, без «привяжем без хэндла»), i18n (ключ в ru+ky, без литерала), FSD (`entities/account/lib` → features/widgets), gates без пайпа в `tail`, обновление STRUCTURE/MEMORY/docs — соблюдены.

---

## Applied Fixes (summary)

Нет.

---

## Unresolved

Нет.

---

## Verdict Rationale

Все 34 проверенных утверждения о коде подтвердились, включая номера строк в обеих ветках. Противоречий между фазами и устаревших ссылок после iter1–iter3 нет; план исполним ship-it без уточнений. Решение «фикс в этой ветке» не переоткрывалось.

---

## Next Action

Запускать /ship-it по плану.
