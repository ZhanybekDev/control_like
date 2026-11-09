# Code Review — remove-pin-phone-login (iteration 4)

**Timestamp:** 2026-11-09 08:00:00
**Verdict:** `APPROVE`
**Iteration:** 4 (контрольная, после исправления m1 / m2 из iter3)
**Worktree:** `/Users/mak/Desktop/ССИ/control_like-remove-pin`, ветка `feature/remove-pin-phone-login`, изменения не закоммичены
**Plan:** `/Users/mak/Desktop/ССИ/control_like/.claude/plans/remove-pin-phone-login.md`
**Previous:** iter1 `code-2026-11-08_21-00-00_…`, iter2 `code-2026-11-09_04-30-00_…`, iter3 `code-2026-11-09_06-30-00_…`
**Files reviewed:** 132 отслеживаемых (изменены/удалены) + 19 новых
**Lines changed:** +2691 / -2707 (отслеживаемые)
**Blocking findings:** 0
**Critical findings:** 0
**Minor findings:** 0
**Hard Rules violations:** 0

---

## Что изменилось после iter3

- `backend/src/accounts/accounts.service.ts` — приватный `findSingleActiveByPhone` (`where: { phone, isActive: true }`, исходы `one` / `none` / `ambiguous`, предупреждение в лог при нескольких). Через него идут `findLoginUsernameByPhone` (вход) и `linkTelegramChatByPhone`, который теперь возвращает `TelegramPhoneLinkResult` = `linked` / `not_found` / `ambiguous`.
- `backend/src/telegram/telegram-commands.service.ts` `linkByPhone` → `{ linked, message }`; отдельные тексты для `not_found` и `ambiguous`; `loginPromptText()` удалён. `completeTelegramHandshake` разбирает исходы `linkTelegram`, включая новый `already_submitted`.
- `backend/src/telegram/telegram-bot.service.ts` — обработка контакта вынесена в `linkBySharedPhone(ctx, userId, telegramUsername, phone)`: при `linked: false` ставит `awaitingLogin` и отвечает текстом из `linkByPhone`.
- `backend/src/submissions/submissions.service.ts` — `assertNotAlreadyApplied` ищет незавершённую заявку (`awaiting_telegram` / `pending`) по `whatsapp` ИЛИ `instagramUsername`; `linkTelegram` до записи проверяет другую незавершённую заявку с номером контакта (`id: Not(submission.id)`) → `already_submitted`.
- Тесты: `accounts.service.spec.ts` (вход и привязка: выключенная карточка не мешает, две действующие → `ambiguous`), новый `telegram-bot.contact.spec.ts`, `telegram-commands.service.spec.ts` (`not_found`, `ambiguous`, `already_submitted`), `submissions.service.spec.ts` (`should_look_for_an_unfinished_request_by_phone_or_instagram_login`, `should_refuse_a_phone_already_carried_by_another_unfinished_request`), `registration.sql.spec.ts` (три сценария на настоящей PostgreSQL). `docs/REGISTRATION.md` обновлён.

---

## Проверка m1 — общее правило «номер → сотрудник»

| Потребитель | Отбор | Итог |
|---|---|---|
| Вход `auth.service.ts:61` → `findLoginUsernameByPhone` | действующие, ровно одна | согласован |
| Бот, контакт → `linkByPhone` → `linkTelegramChatByPhone` | то же правило | согласован (был расхождение — закрыт) |
| Заявка `hasActiveWithPhone` | действующие, ≥1 | осознанно: для «уже зарегистрирован» хватает одного совпадения |
| `assertPhoneIsFree` (create / update / updateMyProfile / включение) | действующие | согласован |
| Mini App `miniapp-session.service.ts:66` → `findActiveByTelegramChatId` | действующие по чату | не затронут диффом |

Сценарии:
- Вернувшийся сотрудник (выключенная старая + действующая новая с тем же номером) → `one` → привязка к новой; тот же человек и входит под ней. Закрыто, тест есть.
- Две действующие на номер → `ambiguous` → привязки нет, человек получает объяснение «номер у нескольких сотрудников» и уходит на Instagram-путь; вход тоже закрыт (fail-closed с обеих сторон, согласованно).
- Номера нет → `not_found` → прежний текст и Instagram-путь.
- Типы исходов закрыты union'ом; единственный потребитель `linkTelegramChatByPhone` — `linkByPhone` (grep), и он обрабатывает все три. `tsc --noEmit -p tsconfig.build.json` — 0 ошибок.
- Гонки: правило читающее, запись — одна `save` карточки; конкуренция с правкой номера админом даёт ту же картину, что и до задачи. Нового окна нет.

## Проверка m2 — повторная заявка

Факт, важный для оценки: `telegramDeepLinkToken` в живом коде больше нигде не выставляется (`create` пишет `null`, других присваиваний нет), то есть `linkTelegram` достижим только для старых строк `awaiting_telegram`. Живой путь регистрации — `POST /submissions` → `create` → сразу `pending`.

- Честная регистрация: новый номер и новый логин → обе ветки `where` пусты → `pending`. Подтверждено `registration.sql.spec.ts` и юнит-тестами.
- Повтор тем же номером или тем же логином → `ALREADY_SUBMITTED`; форма показывает «Вы уже подали заявку». Отклонённые (`rejected`) и одобренные (`approved`) не блокируют — как и раньше.
- Логин в DTO нормализуется (`trim().toLowerCase()`), в строку заявки пишется тот же вид — сравнение равенством корректно.
- `linkTelegram`: порядок проверок `foreign_phone` → `phone_taken` → `already_submitted` → запись; при отказе строка не меняется (`whatsapp`, `telegramChatId`, статус прежние — проверено в SQL-тесте). Бот отвечает отдельным понятным текстом на каждый исход.
- Гонка двух одновременных `create` с одним номером (или двух `linkTelegram` с одним контактом) → две `pending` с одним номером: уникального индекса нет, так было и с ПИНом. Вред ограничен: одобрение второй падает на `PhoneTakenException` (409, понятный текст), порчи данных нет.

### Компромиссы исполнителя — оценка

1. **Тот же человек с прежним номером и новым логином неотличим.** Других признаков личности в форме нет (ПИН удалён решением пользователя, номер и логин не подтверждаются на живом пути). Итог — две заявки у модератора; если номера совпадают, одобрение второй даёт 409; если различаются — модератор видит две карточки одного ФИО. Ни подмены входа, ни порчи данных. Допустимо.
2. **Старые строки `awaiting_telegram`.** Путь достижим только для строк, поданных до отказа от Telegram-подтверждения; новых таких строк не появляется. Все исходы закрыты, гонка ограничена 409 при одобрении. Допустимо.

Ложно-зелёных тестов не найдено: в SQL-тесте случайные номера проходят `KYRGYZSTAN_PHONE_REGEX` (`/^\+996\d{9}$/`), очистка по логинам; в юнит-тесте привязки mock `find` различает `where.isActive`, так что без отбора по `isActive` тест упал бы.

Прогон (целевой): `jest accounts.service.spec telegram-bot.contact.spec telegram-commands.service.spec submissions.service.spec registration.sql.spec auth.service.spec` с `TEST_DB_DATABASE=control_like_rmpin_test` — 6 suites, 201/201.

---

## Свежий проход по всему диффу

Повторно просмотрены: вход (`auth.service.ts`, лимитер, `LoginDto`), `accounts.service.ts` целиком в изменённых частях, `phone-taken.exception.ts` и его обработка в `/add` и формах, `submissions.service.ts` целиком, бот (контакт, `/link`, рукопожатие, текстовый обработчик), миграции `RemoveEmployeePin` / `RemoveContractPin` (не менялись с iter3), фронтовые формы и маска (не менялись с iter3), i18n, docs. Добавленные строки: TODO/FIXME/`any`/`@ts-ignore`/`console.log` нет; упоминания `pin`/`ПИН` в добавленном коде — только в отрицательных проверках тестов и в истории MEMORY.md.

Все измерения — чисто.

---

## Hard Rules Violations

Нет.

---

## Вне рамок задачи (существовало до неё, в счёт не идёт)

Запасной Instagram-путь бота привязывает Telegram к любой карточке по набранному логину без доказательства владения: `telegram-bot.service.ts:573-583` → `completeRegistration` → `linkTelegramChatByUsername` → `linkTelegramChat` перезаписывает `telegramChatId` (тест `should_rebind_an_account_that_is_already_linked` фиксирует это как норму). Сценарий: человек пишет боту, делится своим контактом (номера нет → `awaitingLogin`), отправляет Instagram-логин коллеги (логины видны всем в справочнике) → чат коллеги заменён его чатом → Mini App (`findActiveByTelegramChatId`) пускает его под коллегой без пароля, а `/newpassword` меняет коллеге пароль. Поведение есть в `HEAD` и задачей не создано и не усилено (Mini App вход по чату был и раньше), поэтому findings этой итерации не касается. Рекомендуется отдельная задача: не давать Instagram-пути перепривязывать карточку, у которой уже есть `telegramChatId`, либо убрать путь в пользу одноразовой ссылки из веба. Рядом (тоже `HEAD`): успешная привязка по номеру не снимает `awaitingLogin`, оставшийся от прошлой неудачной попытки, — следующее текстовое сообщение уйдёт в тот же Instagram-путь.

---

## Blast Radius Analysis

Изменения iter4 касаются вторичных путей: привязки Telegram по контакту и проверки повторной заявки. Вход по телефону использует то же правило, что и раньше (действующие, ровно одна) — теперь из общего метода. Все исходы обработаны у всех потребителей, отказы явные, данные при отказе не меняются.

---

## Verdict Rationale

m1 и m2 исправлены корректно: правило «номер → сотрудник» одно для входа и привязки, повтор заявки ловится по номеру и логину, у каждого исхода есть понятный ответ и тест, который упал бы без исправления. Компромиссы исполнителя не ведут ни к подмене входа, ни к порче данных. Свежий проход новых проблем в строках задачи не нашёл. Blocking, Critical, Minor и нарушений Hard Rules — 0.

---

## Next Action

- **APPROVE** → flow продолжает в verify-ui / finalize. Уязвимость Instagram-пути (до задачи) — отдельной задачей.
