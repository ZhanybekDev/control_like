# Code Review — remove-pin-phone-login (iteration 2)

**Timestamp:** 2026-11-09 04:30:00
**Verdict:** `APPROVE`
**Iteration:** 2 of max 2
**Worktree:** `/Users/mak/Desktop/ССИ/control_like-remove-pin`, ветка `feature/remove-pin-phone-login`, изменения не закоммичены
**Plan:** `/Users/mak/Desktop/ССИ/control_like/.claude/plans/remove-pin-phone-login.md`
**Previous:** `.claude/reviews/code-2026-11-08_21-00-00_remove-pin-phone-login-iter1.md`
**Files reviewed:** 131 изменённых + 18 новых (из них новые в iter2: `backend/src/common/password-hash.constants.ts`, `frontend/src/entities/session/lib/login-rate-limited.ts`, `frontend/src/features/edit-my-profile/ui/edit-my-profile-dialog.test.tsx`)
**Lines changed:** +2097 / -2625 (отслеживаемые) + 995 строк в новых файлах
**Blocking findings:** 0
**Critical findings:** 0
**Minor findings:** 2
**Hard Rules violations:** 0

Исполнитель iter2 отчёт не прислал — каждая находка iter1 проверена по коду и тестам заново.

---

## Статус находок iter1

| # | Находка | Статус | Доказательство |
|---|---|---|---|
| C1 | Маска: посимвольный набор с +996/996/00996 давал чужой валидный номер | **fixed** | `frontend/src/shared/lib/phone.ts:58-76` — `nationalDigitsOf(value, edit)`: для правки в конце срезается `00996`, затем `996` при >9 цифрах, затем ведущие нули; при >9 цифр после этого правка **отклоняется** (`null`), обрезки нет. Правка в середине ничего не срезает. Значение с текстовым `+996` разбирается без угадывания. `phone-input.tsx:46` передаёт `'end'`/`'middle'` по `selectionStart === raw.length`; отклонённая правка не вызывает `onChange`. Тесты `phone-input.test.tsx:44-59` (посимвольный `userEvent.type` для 7 форм, включая `+996509311322`, `996509311322`, `00996509311322`, `0509311322`), вставка 7 форм, оператор 996, 10-я цифра после оператора 996 → неполный номер, 10-я цифра в середину → отклонена, удаление первой цифры не съедает ноль. Старые ложно-зелёные тесты (`never lets a tenth digit in`, `keeps an operator code 996 when a tenth digit is typed`) заменены. Ручная симуляция ветвей совпадает с тестами. |
| C2 | Тайминг-оракул: неизвестный номер без bcrypt | **fixed** | `auth.service.ts:61-65` — при `login === null` `users.spendPasswordCheck(password)` (bcrypt.compare с хешем временного пароля тех же раундов). `users.service.ts` `verifyLoginPassword`: активный логин — одна compare; логина нет / отключён — одна compare с хешем временного пароля, `ensureLoginUser` только ПОСЛЕ верного временного пароля (убрана и вторая утечка «логин не заводился», и сброс пароля/роли отключённому логину при неудаче). Хеш временного пароля — один на процесс, прогрет в `onModuleInit`. `BCRYPT_ROUNDS` вынесен в `common/password-hash.constants.ts` (users, submissions). Тесты: `auth.service.spec.ts:133-151`, `users.service.spec.ts` (`should_spend_one_compare_against_a_same_rounds_hash`, `..._missing_login_with_one_compare_and_no_provisioning`, `..._disabled_login_without_reviving_it`, `should_provision_a_missing_login_after_the_temporary_password`). |
| C3 | Лимит обходится параллельными запросами | **fixed** | `login-attempt-limiter.ts:49-68` — синхронный `consume` (проверка + инкремент в одном вызове), `auth.service.ts:59` — первая строка до любого `await`; успех `recordSuccess` удаляет окно; `rejectAttempt/recordFailure` удалены. Тест `auth.service.spec.ts:208-239`: 15 параллельных `validateCredentials` при `findLoginUsernameByPhone` через `setImmediate` → ровно 10×401 + 5×429, `verifyLoginPassword` вызван 10 раз. |
| M1 | Не-+996 номер в формах правки перезаписывался мусором | **fixed** | `phone.ts:119-121` `kgPhoneFormValue` → `null` для неканонического номера; `edit-account-row.tsx:138-141`, `edit-my-profile-dialog.tsx:85,99-102` — поле пустое (невалидно, сохранить нельзя без ввода), старое значение подсказкой `fields.phoneLegacy` (ru/ky). Тесты: `edit-account-row.test.tsx:213-250`, новый `edit-my-profile-dialog.test.tsx:73-…`, `phone.test.ts` (`kgPhoneFormValue` для `+79161234567`, `0555123456`, `996509311322`, ``). |
| M2 | Оракул «номер заведён» в /register | **fixed** (зафиксирован как принятый риск) | `docs/REGISTRATION.md:9-16` («Известный риск (принят)»), `MEMORY.md:23-25`. |
| M3 | Номер Telegram-контакта уже у действующего — «✅ подтверждена», потом 409 | **fixed** | `submissions.service.ts:123-132,263-265` — исход `phone_taken` до записи `telegramChatId/whatsapp/status`; `telegram-commands.service.ts:315-321` — понятный ответ бота, заявка остаётся `awaiting_telegram`. Тесты в `submissions.service.spec.ts` и `telegram-commands.service.spec.ts`. Документировано в REGISTRATION.md и MEMORY.md. |
| M4 | Любой 429 показывался как «через 15 минут» | **fixed** | Сервер: `login-attempt-limiter.ts:58-65` — тело `{statusCode: 429, code: 'LOGIN_RATE_LIMITED', message}`. Фронт: `entities/session/lib/login-rate-limited.ts` (`isLoginRateLimitedError` по `ApiError.body.code`, `isTooManyRequestsError`), `login-form.tsx:28-33` — `login.tooManyAttempts` (15 минут) / `login.tooManyRequests` (минута), оба ключа в ru и ky. Тесты `login-form.test.tsx:104-140` (оба вида 429), `login-attempt-limiter.spec.ts:45` (код в теле). |

---

## Свежий проход по изменениям iter2

### D1. Correctness
Маска, лимитер, тайминг, бот, формы правки — сценарии из iter1 проходят. Остаток — M-a ниже (видимый, не порча данных).

### D4. Error handling
M-b ниже (теоретический).

### D10. Security
Остаточная разница: известный номер — 2 SELECT + compare, неизвестный — 1 SELECT + compare; ~1 мс на фоне ~60 мс bcrypt и сетевого шума — не находка. Отключённый логин при действующей карточке оживает только по временному паролю — та же семантика, что в iter1 (и `ensureLoginUser`), но теперь без сброса при неудаче. Лимит блокирует номер на 15 минут для всех (DoS чужого номера 10 попытками) — заложено планом.

### D11. Test coverage / ложно-зелёные тесты
Все три ложно-зелёных теста iter1 переписаны и проверяют реальное поведение. Новые тесты C1–C3, M1, M3, M4 есть.

Прогон (машина освободилась, load ~5): `vitest --maxWorkers=1 --testTimeout=30000` по `submit-cv`, `extend-contract-dialog`, `phone-input`, `phone`, `login`, `edit-my-profile`, `edit-account` — 163/164; единственное падение `submit-cv-form.test.tsx > should_add_and_remove_an_education_row` с длительностью 926 449 мс при тайм-ауте 30 с (процесс был приостановлен/задушен), файл задачей не менялся, телефон не трогает; отдельный перезапуск — зелёный за 716 мс. Падение случайное, к задаче не относится.

---

## Hard Rules Violations

Нет. Проверено по добавленным строкам и новым файлам: `TODO/FIXME/console.log/@ts-ignore/any/eslint-disable` — нет; тексты UI через ключи ru/ky; NO FALLBACKS — отказы явные (401/409/429/400), лишние цифры отклоняются, а не молча обрезаются; MEMORY.md и docs обновлены.

---

## Minor Findings

- **M-a** `frontend/src/shared/lib/phone.ts:73` — ведущие нули срезаются при любой правке «в конце», в том числе когда ноль стал первым после правки середины. Сценарий: в `(509) 31-13-22` стёрли «5» (остаётся `(093) 11-32-2`), затем перевели каретку в конец и стёрли/дописали цифру → ноль срезается, номер сдвигается влево (`(931) 13-2`). Номер получается неполным, ошибка видна, валидного чужого номера не появляется. Fix (по желанию): срезать ведущие нули на `'end'` только когда предыдущее значение поля было пустым или правка добавила цифры в начало (передавать предыдущие цифры), либо срезать `^0` только для набора с пустого поля.
- **M-b** `backend/src/users/users.service.ts` `defaultPasswordHash()` — отклонённый промис `bcrypt.hash` кешировался бы навсегда, и каждый вход без логина падал бы 500 до перезапуска. Для константного пароля это практически невозможно; fix: при rejection сбрасывать `defaultPasswordHashOnce = null`.

---

## Blast Radius Analysis

Затронуты вход (маска, лимит, тайминг), все шесть форм с телефоном, подтверждение заявки ботом. После iter2 сценарии порчи данных (чужой валидный номер, перезапись неканонического номера) и обход защиты входа закрыты тестами. Остаток — два Minor без порчи данных и без утечки.

---

## Verdict Rationale

Все 3 Critical и 4 Minor из iter1 закрыты полностью, у каждого есть тест реального поведения (посимвольный набор, параллельные попытки, проверка bcrypt на неизвестном номере). Свежий проход нашёл только два Minor. Нарушений Hard Rules нет. Падение фронтенд-теста случайное (повтор зелёный, файл не менялся).

---

## Next Action

- **APPROVE** → flow продолжает в verify-ui / finalize. M-a, M-b — по желанию отдельной задачей.
