# Code Review — remove-pin-phone-login (iteration 1)

**Timestamp:** 2026-11-08 21:00:00
**Verdict:** `NEEDS_FIX`
**Iteration:** 1 of max 2
**Worktree:** `/Users/mak/Desktop/ССИ/control_like-remove-pin`, ветка `feature/remove-pin-phone-login` (от origin/main `4102e2e`), изменения не закоммичены
**Plan:** `/Users/mak/Desktop/ССИ/control_like/.claude/plans/remove-pin-phone-login.md`
**Files reviewed:** 130 (+15 новых, 6 удалённых)
**Lines changed:** +1578 / -2592 (tracked) + новые файлы
**Blocking findings:** 0
**Critical findings:** 3
**Minor findings:** 4
**Hard Rules violations:** 0

---

## Git Diff Snapshot (список файлов)

Backend: accounts (controller/service/spec/dto/entity, новый `phone-taken.exception.ts`, `remove-employee-pin.migration.spec.ts`), auth (controller/module/service/types/dto, новые `login-attempt-limiter.ts` + spec, `login.dto.spec.ts`), common (удалены `pin.constants*`, `pin.validator*`; новые `birth-date.validator*`; `phone.constants.ts` + `formatKgPhone`), contracts (service/dto/entity/constants/status без ПИНа и без проверки пересечений), submissions (DTO `birthDate`, `linkTelegram` → `TelegramLinkResult` с `foreign_phone`, дубли по номеру), telegram (`/add` → `PhoneTakenException`, handshake `foreign_phone`, `/password` текст), org/users (комментарии, пример ограничения), миграции `1793400000000-RemoveEmployeePin.ts`, `1793410000000-RemoveContractPin.ts`.

Frontend: новые `shared/lib/masked-input.ts`, `shared/ui/phone-input.tsx`, `entities/account/lib/phone-taken.ts` (+ тесты); `shared/lib/phone.ts` (маска `(XXX) XX-XX-XX`), `birth-date.ts` (`isAcceptableBirthDate`); удалены `shared/lib/pin.ts`/`pin.test.ts`; формы входа/регистрации/добавления/правки/профиля/CV на `PhoneInput`; мастер первого входа без ПИНа; контракты (форма, таблица, completeness, типы); i18n ru/ky; e2e-фикстуры; `scripts/dev-seed-cabinets.sql`, удалён `scripts/export-logins.py`; документация (CLAUDE.md, STRUCTURE.md, MEMORY.md, docs/*, run-app skill).

---

## Files Reviewed (ключевые)

| File | Changes | Read imports? |
|---|---|---|
| `backend/src/auth/auth.service.ts` | вход по телефону, лимитер | ✅ `users.service.ensureLoginUser`, `accounts.findLoginUsernameByPhone`, контроллер |
| `backend/src/auth/login-attempt-limiter.ts` | новый | ✅ AuthModule, spec |
| `backend/src/accounts/accounts.service.ts` | `findLoginUsernameByPhone`, `hasActiveWithPhone`, `assertPhoneIsFree`, `ensureLogin` без условия | ✅ create/update/updateMyProfile/remove, submissions.approve, telegram /add |
| `backend/src/submissions/submissions.service.ts` | birthDate, дубли по номеру, foreign_phone | ✅ telegram-bot contact handler |
| `backend/src/migrations/17934{0,1}0000000-*.ts` | новые | ✅ `1784100000000` (UQ_account_pin), `1785300000000` (employment_contract_pin_idx), удалённый `parsePin` (правило совпадает) |
| `backend/src/contracts/contracts.service.ts` | без ПИНа/пересечений | ✅ |
| `frontend/src/shared/lib/phone.ts`, `shared/ui/phone-input.tsx` | маска | ✅ все 6 потребителей `PhoneInput`, `edit-account-row`/`edit-my-profile` инициализация |
| `frontend/src/features/login/ui/login-form.tsx` | телефон, 401/429 | ✅ session types/api |
| `frontend/src/features/submit-account/ui/submit-account-form.tsx` | DatePicker | ✅ `shared/ui/date-picker.tsx` (год/месяц переключаются заголовком, FIRST_YEAR 1930) |
| `frontend/src/features/account-setup/*` | без ПИНа | ✅ тесты |

Полнота удаления: `git grep -n -i -w -E 'pin|pins|ПИН|ПИНа|ПИНу|ПИНом|ЖИН|ЖИНиңиз'` по `backend/src`, `frontend/src`, `frontend/e2e`, `scripts`, живым докам (CLAUDE.md, STRUCTURE.md, TESTING-SKILL.md, docs/*.md, run-app skill) — только исторические миграции, тесты-«отсутствие ПИНа» (`not.toHaveProperty('pin')`, `queryByLabelText('ПИН')`) и ложные английские `pin` (instagram-login, whatsapp, viral-video-card). `parsePin|birthDateFromPin|isValidPin|pinProblem|formatPinInput|asksBirthDate|mustSetPin|needsPin|findByPin|setPin|normalizePin|PIN_DIGITS|isGenuinePin` — только `1785800000000-AssignTemporaryPins.ts` (комментарий, историческая) и `auth.service.spec.ts:259` (`not.toHaveProperty('mustSetPin')`). Висящего UI контрактов нет. `export-logins.py` нигде не упоминается, кроме MEMORY.md.

---

## Findings by Dimension

### D1. Correctness — C1 (маска телефона)
### D10. Security — C2 (тайминг-оракул), C3 (обход лимита параллельными запросами), M2 (оракул в регистрации)
### D2. Integration — M1 (неканонический номер в формах правки), M3 (дубль номера из Telegram-контакта)
### D4. Error handling — M4 (текст 429 от глобального троттлера)
### D11. Test coverage — тесты C1/C2/C3 отсутствуют (см. fix в каждом)

Миграции (п.3 задания): чисто. Единственный экспорт каждого файла — класс; `birthDateOfLegacyPin` — static, правило 1:1 с удалённым `parsePin` (ведущая 1/2, ДДММГГГГ, round-trip через Date.UTC, ≥1900, не в будущем); backfill только `birthDate IS NULL` и `pin ~ '^[12][0-9]{13}$'` (временные `00…` не трогаются), UPDATE повторно гардит `"birthDate" IS NULL`; имена `UQ_account_pin` и `employment_contract_pin_idx` совпадают с исходными миграциями; `down` симметричен (DROP INDEX → ADD COLUMN ×2 → ADD CONSTRAINT; контракты — ADD COLUMN + CREATE INDEX); спека миграции вне `src/migrations/`. Индекс `IDX_account_phone_active` согласован с `@Index(..., { where: '"isActive"' })` в сущности.

Telegram (п.4): `/add` различает `PhoneTakenException` до общего `ConflictException`; handshake `foreign_phone` — заявка остаётся `awaiting_telegram`, `telegramChatId`/`whatsapp` не пишутся до проверки; `/password` и сообщение одобрения без ПИНа (`formatKgPhone`). Mini App не затронут. Регистрация: `DatePicker` обязателен, клиент `isAcceptableBirthDate` = сервер `IsBirthDate`. Мастер первого входа: окно по `mustChangePassword || missingProfile`, дата рождения по `missingProfile`.

Неоднозначный номер / выключенные карточки / служебные логины (п.2): `findLoginUsernameByPhone` — только `isActive`, ровно одно совпадение, иначе `null` → тот же 401 + `recordFailure`; выключенная → 401; логин без карточки войти не может (как и раньше, задокументировано). Память лимитера: каждая `recordFailure` вычищает истёкшие окна; рост ограничен числом различных номеров за 15 минут (а сверху — глобальным троттлером 120/мин). Утечки нет.

---

## Critical Findings

### C1. Посимвольный набор номера с кодом страны даёт ВАЛИДНЫЙ, но чужой номер
- **Dimension:** 1 (Correctness), 6 (Blast radius)
- **Severity:** Critical
- **Where:** `frontend/src/shared/lib/phone.ts:30-42` (`nationalDigitsOf`), `frontend/src/shared/ui/phone-input.tsx:42-60` (`handleChange`)
- **Problem:** `+996` стоит аддоном, во внутреннем поле только национальная часть. На каждое нажатие `formatKgPhoneInput(raw)` обрезает до 9 цифр, а `996` срезается только при ≥12 цифрах — во внутреннем поле их никогда больше 10 не бывает при наборе. Проверено симуляцией той же логики посимвольно:
  ```
  "+996509311322"     -> "(996) 50-93-11"   ✗
  "996509311322"      -> "(996) 50-93-11"   ✗
  "+996 509 311 322"  -> "(996) 50-93-11"   ✗
  "0509311322"        -> "(509) 31-13-22"   ✓ (только благодаря правилу «ровно 10 и ведущий 0», с промежуточным видом «(050) 93-11-32»)
  "509311322"         -> "(509) 31-13-22"   ✓
  вставка "+996 509 311 322" / "0509311322" / "996509311322" / "509311322" -> ✓
  вставка "00996509311322" -> "(996) 50-93-11" ✗
  ```
  Итог — 9 цифр, `isValidKgPhone` = true, кнопка активна, ошибки не видно. Последствия: вход — 401 «неверный номер или пароль», человек повторяет и после 10 попыток **блокирует на 15 минут чужой номер** `+996996509311`; регистрация, «Добавить сотрудника», правка карточки, «Обо мне», анкета CV — **в базу пишется чужой номер** (а номер теперь ключ входа). Набор с `+996`/`996` по привычке — массовый сценарий, тем более с мобильной tel-клавиатурой, где «+» под рукой.
- **Suggested fix (корректное поведение маски):**
  1. Различать «дописали в конец» и «вставили в середину»: в `PhoneInput.handleChange` передавать в форматтер признак `appendedAtEnd = (input.selectionStart ?? raw.length) === raw.length` (например, `formatKgPhoneInput(raw, { appendedAtEnd })` или отдельная `nationalDigitsOfTyped`).
  2. Правило разбора цифр (после `\D`-очистки), по порядку:
     - начинается с `00996` → срезать `00` (международный префикс);
     - начинается с `996` и (`length >= 12` **или** `length > 9 && appendedAtEnd`) → срезать `996`;
     - срезать ведущие нули целиком (`/^0+/`): национальный номер КР с 0 не начинается, так что это безопасно всегда и сразу даёт правильный промежуточный вид (вместо «(050) 93-11-32» до десятой цифры);
     - обрезать до 9.
  3. Сценарий из плана «у номера оператора 996 набрали лишнюю десятую цифру в конце» даст «(123) 45-67» — номер **неполный, кнопка неактивна**, ошибка видна. Это сознательный размен: видимая ошибка вместо молчаливо подменённого валидного номера. Вставка/набор десятой цифры в середину (`appendedAtEnd=false`) по-прежнему просто обрезает до 9 — «(996) 12-34-56» не ломается.
  4. Симуляция предложенного правила: `+996509311322`, `996509311322`, `+996 509 311 322`, `0509311322`, `00996509311322`, `509311322` (посимвольно) → `(509) 31-13-22`; `996123456` → `(996) 12-34-56`; вставка `+996 509 311 322`, `+996 (509) 31-13-22`, `0509311322`, `996509311322`, `509311322`, `00996509311322` → `(509) 31-13-22`.
  5. **Тесты** (`shared/ui/phone-input.test.tsx`, через `userEvent.type` — именно посимвольный набор, которого сейчас нет): `it.each(['+996509311322','996509311322','+996 509 311 322','0509311322','00996509311322','509311322'])` → поле `(509) 31-13-22`, значение формы `+996 (509) 31-13-22`; вставка тех же шести форм + `+996 (509) 31-13-22`; «десятая цифра в середину номера `(996) 12-34-56` не меняет код» (`initialSelectionStart`); «оператор 996 набранный без кода» → `(996) 12-34-56`. В `phone.test.ts` — те же правила для `formatKgPhoneInput` с флагом. Тест `'never lets a tenth digit in'` (`phone-input.test.tsx`) и `'keeps an operator code 996 when a tenth digit is typed'` (`phone.test.ts`) переписать: они закрепляют именно ту ветку, из-за которой ломается набор с кодом страны.

### C2. Тайминг-оракул: неизвестный номер отвечает без bcrypt
- **Dimension:** 10 (Security)
- **Severity:** Critical
- **Where:** `backend/src/auth/auth.service.ts:61-63` против `:76-85`
- **Problem:** На неизвестном / двойном / выключенном номере `validateCredentials` бросает 401 сразу после одного SELECT (единицы мс). На номере действующей карточки — `ensureLoginUser` + `findByUsernameWithPassword` + `bcrypt.compare` (BCRYPT_ROUNDS = 10, ~50–100 мс), а у карточки без заведённого логина ещё и `bcrypt.hash` в `ensureLoginUser` (`users.service.ts:286`) — то есть по времени видно не только «номер заведён», но и «логин ещё не заводился = пароль 123456». Текст и код 401 одинаковы, но разница во времени на порядок — это ровно тот оракул существования номера, от которого план защищался перестановкой лимита перед поиском (куда более тонкая утечка, чем эта). Тест `should_refuse_an_unresolved_phone_without_touching_users` закрепляет быстрый путь.
- **Suggested fix:** на пути `login === null` выполнять `await bcrypt.compare(password, DUMMY_PASSWORD_HASH)`, где `DUMMY_PASSWORD_HASH` — один раз посчитанный `bcrypt.hashSync(<случайная строка>, BCRYPT_ROUNDS)` с теми же раундами, что у `users.service` (вынести `BCRYPT_ROUNDS` в общую константу, сейчас дублируется в `users.service.ts` и `submissions.service.ts:93`). Тест: `jest.spyOn(bcrypt, 'compare')` вызывается и при `findLoginUsernameByPhone → null`. (Разницу «hash+compare» для непровизионированного логина полностью не убрать без переделки `ensureLoginUser`; после этой задачи логины заводятся при записи карточки, так что остаток касается только старых карточек — допустимо, упомянуть в комментарии.)

### C3. Лимит 10/15 мин обходится параллельными запросами (TOCTOU)
- **Dimension:** 10 (Security), 1 (Correctness — критерий «11-я неудача → 429»)
- **Severity:** Critical
- **Where:** `backend/src/auth/auth.service.ts:59` (`assertNotBlocked`) + `:101-104` (`rejectAttempt` → `recordFailure`); `backend/src/auth/login-attempt-limiter.ts:35-55`
- **Problem:** Проверка лимита синхронная в начале, а неудача записывается только после `await findLoginUsernameByPhone` → `ensureLoginUser` → `bcrypt.compare` (~60–100 мс). Пачка из N одновременных запросов на один номер целиком проходит `assertNotBlocked` до первой записанной неудачи — все N паролей проверяются bcrypt'ом. Сверху N ограничен только глобальным троттлером 120 запросов/мин (а он из-за отсутствия `trust proxy` общий на nginx) — то есть ~120 попыток на окно вместо 10, т.е. ×12. Unit-тесты гоняют попытки строго последовательно (`failTimes` с `await`), поэтому зелёные.
- **Suggested fix:** резервировать попытку синхронно до первого `await`: `limiter.consume(phone, now)` — если `failures >= LOGIN_MAX_FAILURES` → 429, иначе сразу `failures += 1` (заводя окно); на успехе `recordSuccess` удаляет запись (как сейчас); `rejectAttempt` больше ничего не инкрементирует. Так счётчик считает попытки, а успех их обнуляет — семантика «10 неудач» сохраняется. Тест: 15 одновременных `validateCredentials(PHONE, 'wrong')` через `Promise.allSettled` при моке `findLoginUsernameByPhone`, резолвящемся через `setImmediate` → ровно 10 отказов 401 и 5 — 429, `bcrypt.compare`/`users.findByUsernameWithPassword` вызваны ≤10 раз.

---

## Hard Rules Violations

Нет. Проверено: `TODO/FIXME/console.log/@ts-ignore/any` в диффе и новых файлах — нет; тексты интерфейса через ключи ru/ky (`login.tooManyAttempts`, `fields.phoneTaken`, `fields.birthDateInvalid` — в обоих каталогах); NO FALLBACKS — ошибки явные (401/409/429/400), без глушения; документация (CLAUDE.md критичный flow «Вход», STRUCTURE.md, MEMORY.md, docs/*, run-app skill) обновлена.

---

## Minor Findings

- **M1** `frontend/src/features/edit-account/ui/edit-account-row.tsx:135`, `frontend/src/features/edit-my-profile/ui/edit-my-profile-dialog.tsx:85` — неканонический сохранённый номер (план сам ждёт такие: SELECT `phone !~ '^\+996[0-9]{9}$'`, локально 1 шт.) прогоняется через `formatKgPhoneInput`: `+79161234567` показывается как валидный `+996 (791) 61-23-45`, и **любое** сохранение карточки (правка ФИО) молча перезаписывает телефон этим мусором (`phone: normalizeKgPhone(phone)` уходит всегда). Было и раньше, но теперь это ключ входа, и чинить такие номера кадровик будет именно в этой форме. Fix: если `!KG_PHONE_REGEX.test(account.phone)` — стартовать с `''` (поле невалидно, сохранить без ввода номера нельзя) и показать сохранённое значение подсказкой под полем.
- **M2** `backend/src/submissions/submissions.service.ts:464` — публичная `/register` отвечает `ALREADY_REGISTERED` по номеру действующего сотрудника: это явный оракул «номер заведён» (5/мин). Заложено планом и UX оправдано, но вместе с C2 стоит понимать, что одинаковый 401 на входе существование номера полностью не скрывает. Решение — за пользователем; зафиксировать в Risks плана/MEMORY.md.
- **M3** `backend/src/submissions/submissions.service.ts:255` — номер из Telegram-контакта проверяется на формат, но не на занятость: заявитель, указавший в форме свободный номер, а в Telegram — номер действующего сотрудника, получает «✅ Заявка подтверждена», а одобрение потом падает 409 `PHONE_TAKEN`. Fix: в `linkTelegram` при `accounts.hasActiveWithPhone(whatsapp)` — исход `phone_taken` и понятный ответ бота (или явная пометка в карточке заявки для модератора).
- **M4** `frontend/src/features/login/ui/login-form.tsx:30-33` — любой 429 показывается как `login.tooManyAttempts` («через 15 минут»), включая 429 глобального `ThrottlerGuard` (120/мин, общий на IP nginx), после которого ждать нужно минуту. Fix: различать по телу ответа (сервер лимитера может отдавать `code: 'LOGIN_LOCKED'`) и для прочих 429 показывать общий `…tooManyAttempts` без срока.

---

## Ложно-зелёные тесты (п.5)

- `phone-input.test.tsx` `'never lets a tenth digit in'` и `phone.test.ts` `'keeps an operator code 996 when a tenth digit is typed'` — зелёные, но закрепляют поведение, из-за которого набор `+996…` даёт чужой номер (C1); посимвольного набора с кодом страны нет ни в одном тесте, вставки — есть.
- `auth.service.spec.ts` `'лимит попыток'` — все попытки строго последовательные; конкурентный сценарий (C3) не проверяется.
- `auth.service.spec.ts` `should_refuse_an_unresolved_phone_without_touching_users` — закрепляет быстрый путь без bcrypt (C2).
- Остальные просмотренные тесты (limiter-окно/очистка, `findLoginUsernameByPhone` только по активным, `assertPhoneIsFree` в трёх путях, `foreign_phone` в сервисе и боте, мастер, регистрация, миграция) проверяют реальное поведение.

---

## Blast Radius Analysis

C1 бьёт по всем шести формам с телефоном: вход (ложные 401 и блокировка чужого номера), регистрация, добавление/правка карточки, профиль, анкета CV — в базу попадают валидные чужие номера, а номер теперь единственный ключ входа. C2/C3 ослабляют защиту входа от перебора и перечисления — особенно чувствительно при оставленном вне рамок пароле `123456` у не входивших. Миграции, удаление ПИНа, контракты, бот и мастер первого входа — без находок.

---

## Verdict Rationale

Три Critical: функциональный дефект маски с порчей данных в массовом сценарии ввода и две дыры в только что добавленной защите входа (тайминг-оракул, обход лимита параллелизмом). Блокирующего нет — миграции корректны, удаление ПИНа полное, интеграции согласованы. Все три чинятся локально (phone.ts/phone-input.tsx, auth.service.ts, login-attempt-limiter.ts) с тестами.

---

## Next Action

- **NEEDS_FIX** → ship-it iteration 2 с C1–C3 (+ по желанию M1, M3, M4), затем review-code iteration 2.
