# Code Review — fund-global-monitoring (iteration 1)

**Timestamp:** 2026-08-01 22:45:00
**Verdict:** `NEEDS_FIX`
**Iteration:** 1 of max 2
**Reviewed commit:** `1536bfd` refactor(fund): one shared amount and QR, managed from monitoring
**Files reviewed:** 36 (+847 / −1328)
**Blocking findings:** 0
**Critical findings:** 2
**Minor findings:** 5
**Hard Rules violations:** 1 (same defect as C1)

Working tree is clean — the change under review is the last commit, not uncommitted work.
Предыдущий архив `code-2026-08-01_20-55-03_birthday-fund-iter1.md` относится к
пер-ПССИ версии; здесь ревьюится её замена на общий сбор.

---

## Change Summary

| Area | Change |
|---|---|
| Schema | `pssi_fund_setting` (PK = название подразделения) → синглтон `fund_setting` (PK `id = 1`), миграция `1784400000000` |
| Backend | Из четырёх сервисов удалён параметр `pssiName`; `FundController` целиком под `@Roles('admin')` на классе |
| Frontend | Страница `/fund`, пункт сайдбара «Сбор» и плитка на «Конфигурации» удалены; появился `FundPanel` внутри `FundTile` на `/monitoring` |
| Tests | +`fund-panel.test.tsx` (6), −`fund-page.test.tsx` (195 строк), −`fund-settings-editor.test.tsx` (137 строк); e2e переписан на плитку |

---

## Files Reviewed

| File | Callers checked |
|---|---|
| `backend/src/fund/fund.controller.ts` | ✅ `RolesGuard` + глобальный `JwtAuthGuard` (`app.module.ts:59`) |
| `backend/src/fund/fund-settings.service.ts` | ✅ 3 потребителя: controller, collection, receipts |
| `backend/src/fund/fund-collection.service.ts` | ✅ `TelegramSender.sendPhotos`, `SettingsService` |
| `backend/src/fund/fund-receipts.service.ts` | ✅ `telegram-bot.service.ts:403` (`receiptReplyText`) |
| `backend/src/fund/fund-contributions.service.ts` | ✅ только controller |
| `backend/src/migrations/1784400000000-*.ts` | ✅ сверено с сущностью и с `1784200000000` |
| `frontend/src/widgets/fund-status/ui/fund-panel.tsx` | ✅ единственный импортёр — `monitoring-page.tsx:175` |
| `frontend/src/features/manage-fund-settings/ui/fund-settings-editor.tsx` | ✅ единственный импортёр — `fund-panel.tsx:18` |
| `frontend/src/shared/ui/dashboard-tile.tsx` | ✅ читал: `children` рендерятся внутри Radix `DialogContent`, при закрытой модалке не монтируются — лишних запросов на дашборде нет |

Grep на остатки (`PssiFundSetting`, `pssi_fund_setting`, `FundStatus`, `pages/fund`, `'/fund'`) — ноль совпадений вне миграций. Dead code не осталось.

---

## Findings by Dimension

### D1. Correctness
- **C1** — `setQr` молча ничего не делает, если строки настроек ещё нет (см. ниже).
- **M3** — `GET /fund/contributions` без `?period=` падает 500-й, а не 400-й.

### D4. Error Handling
- **C1** — 204 No Content на невыполненную операцию.

### D11. Test Coverage
- **C2** — удалено 137 строк тестов редактора, замены им нет.

### D3 / D6 / D7 / D8 / D9 / D10 / D12
Clean. Отдельно проверено:
- Модуль импортирует `TelegramSenderModule` (лист), не `TelegramModule` — цикла нет (`fund.module.ts:15-24`).
- `RolesGuard.canActivate` читает метаданные через `getAllAndOverride([handler, class])`, поэтому класс-левел `@Roles('admin')` действует на все шесть маршрутов; аутентификация — глобальный `JwtAuthGuard`.
- Байты (`qr`, `receipt`) под `select: false`, наружу — только флаги `hasQr` / `hasReceipt`.
- `periodOf` считает месяц в `Asia/Bishkek` и на бэке, и на фронте (`fund-panel.tsx:37-46`) — расхождения периода нет.

---

## Critical Findings

### C1. Загрузка QR до задания суммы «успешна», но ничего не сохраняет

- **Dimension:** 1 (Correctness), 4 (Error Handling)
- **Severity:** Critical — одновременно нарушение `.claude/rules/no-fallbacks.md`
- **Where:** `backend/src/fund/fund-settings.service.ts:65-79`, ответ формируется в `backend/src/fund/fund.controller.ts:69-84`
- **Problem:** `setQr` использует `update({ id: FUND_SETTING_ID }, …)`. Если строки настроек ещё нет (сумма не задавалась), обновлять нечего: `affected = 0`, исключения нет. Контроллер помечен `@HttpCode(HttpStatus.NO_CONTENT)` и возвращает 204 — клиент получает подтверждение операции, которой не было. То же у `removeQr` (там безвредно по смыслу, но так же немо).
- **Evidence:**
  ```ts
  async setQr(buffer: Buffer, mime: string): Promise<void> {
    // Строка создаётся вместе с суммой; upsert здесь позволил бы завести QR без
    // суммы, то есть «сбор настроен наполовину».
    await this.settings.update(
      { id: FUND_SETTING_ID },
      { qr: buffer, qrMime: mime },
    );
  }
  ```
  Комментарий объясняет, почему здесь **не** upsert, и это решение верное — но выбранная альтернатива вместо явного отказа даёт тихий no-op.
- **Reachability:** через UI кнопка заблокирована (`fund-settings-editor.tsx:129`, `disabled={setting === null || busy}`), поэтому обычный сценарий не задет. Прямой вызов API (`curl`, повторный запрос, любой будущий клиент) получает ложное 204. Правило проекта явное: «Если операция провалилась — покажи ошибку явно и понятно».
- **Not covered by tests:** в `fund-settings.service.spec.ts` семь кейсов, случая «QR раньше суммы» среди них нет.
- **Suggested fix:** в `setQr` проверить результат — `const result = await this.settings.update(...); if (result.affected === 0) throw new BadRequestException('Сначала задайте сумму сбора');` — и добавить тест на этот путь.

### C2. Тесты редактора настроек удалены, замены нет

- **Dimension:** 11 (Test Coverage)
- **Severity:** Critical
- **Where:** удалён `frontend/src/features/manage-fund-settings/ui/fund-settings-editor.test.tsx` (137 строк); новый `frontend/src/widgets/fund-status/ui/fund-panel.test.tsx` (6 кейсов) его не замещает
- **Problem:** редактор был переписан в этой же итерации, и именно переписанные места остались без тестов. `fund-panel.test.tsx` рендерит редактор, но проверяет только текст «Сбор не настроен» и сумму в заголовке списка. Без покрытия остались:
  1. **draft-overlay** (`fund-settings-editor.tsx:21,29`) — новая логика, введённая взамен запрещённого `useEffect`+`setState`. Тонкая: `draft ?? (setting ? String(setting.amount) : '')`. Регрессия «поле перестало подхватывать серверное значение» или «правка пользователя затирается рефетчем» не будет поймана ничем.
  2. **лимит 3 МБ** (`MAX_QR_BYTES`, `fund-settings-editor.tsx:12,35-43`) — единственная клиентская валидация файла, тестов ноль.
  3. **ветка ошибки загрузки настроек** (`fund-settings-editor.tsx:53-60`, «Не удалось загрузить настройки сбора.») — в `fund-panel.test.tsx` `/fund/settings` всегда отвечает 200.
  4. **валидация суммы** (`amountValid`, `aria-invalid`, disabled кнопки) и вызовы мутаций save / upload / remove.
- **Evidence:** `git show --stat HEAD` → `fund-settings-editor.test.tsx | 137 -------` при `fund-panel.test.tsx | 151 +++++`, из которых на редактор приходятся два `findByText`.
- **Suggested fix:** вернуть `fund-settings-editor.test.tsx` под новый API (одна сумма, один QR), минимум четыре кейса: сумма подставляется из ответа сервера; введённое значение не затирается рефетчем; файл >3 МБ отклоняется с сообщением; ошибка загрузки настроек показывается текстом.

---

## Hard Rules Violations

### H1. NO FALLBACKS — молчаливый no-op вместо явной ошибки

- **Rule source:** `.claude/rules/no-fallbacks.md` — «Если операция провалилась — покажи ошибку явно и понятно», «Не глуши».
- **Where:** `backend/src/fund/fund-settings.service.ts:65-72`
- **Violation:** совпадает с C1 — 204 на несостоявшуюся запись.
- **Suggested fix:** см. C1.

`CLAUDE.md` + пять файлов `.claude/rules/` прочитаны. Остальные правила соблюдены: типы полные, `any` / `@ts-ignore` / `TODO` / `console.log` нет, комментарии объясняют «почему», русские литералы в UI, только Lucide-иконки, тесты именуются `should_…`.

---

## Minor Findings

- **M1** `backend/src/fund/fund-collection.service.spec.ts:111` — имя кейса `should send the amount and the QR to everyone in a configured unit` осталось от пер-ПССИ версии; «unit» больше не существует, читателя дезориентирует.
- **M2** `frontend/src/widgets/fund-status/ui/fund-panel.tsx:102` — `useMemo(() => currentPeriod(new Date()), [])` фиксирует период на момент монтирования. Дашборд, оставленный открытым через полночь 1-го числа, продолжит показывать прошлый месяц до перезагрузки страницы.
- **M3** `backend/src/fund/fund.controller.ts:104-109` — `@Query('period') period: string` не валидируется. При вызове без параметра TypeORM 1.0 (`invalidWhereValuesBehavior.undefined` по умолчанию `throw`) бросит исключение, и клиент получит 500 вместо 400. Падение явное — правило NO FALLBACKS не нарушено, но код ответа неверный.
- **M4** `backend/src/fund/fund.controller.ts:100` — `Cache-Control: private, max-age=300` на `GET /fund/settings/qr` при неизменном URL. После замены QR превью в редакторе до пяти минут показывает старую картинку, и администратор может решить, что загрузка не сработала, и загрузить повторно. Лечится либо `no-cache`, либо cache-busting-параметром от `updatedAt`.
- **M5** Развёртывание: `migrationsRun` не включён (`config/typeorm.config.ts:15-25`), CI/CD в проекте нет — миграция запускается руками (`npm run migration:run:prod`). Код физически не работает на старой схеме, а `up()` безвозвратно дропает `pssi_fund_setting`. Прод фичу сбора ещё не видел, так что терять нечего, но порядок «сначала миграция, потом рестарт» надо соблюсти, а `down()` таблицу вернёт **без данных**.

---

## Blast Radius Analysis

Изменения замкнуты в модуле сбора: вне `fund/` затронуты только строка текста в `telegram-bot.service.ts:403`, роутер, сайдбар и страница конфигурации (удаление ссылок). Ни один существующий поток — логин по ПИНу, поздравления, Instagram, мониторинг постов — не задет; `useAccounts()` переиспользуется по тому же query key, лишних запросов нет.

Худший сценарий C1 — администратор в обход UI грузит QR до суммы, получает 204 и считает сбор настроенным; рассылка при этом не уходит (`configured()` вернёт `null`), и это выяснится 1-го числа. C2 не ломает прод сам по себе, но снимает страховку с только что переписанного кода.

---

## Verdict Rationale

Архитектурно перевод на синглтон выполнен чисто: пер-ПССИ логика вычищена полностью, dead code отсутствует, границы модулей и гарды на месте, бэкенд-тесты предметные. Но одна операция записи молча врёт об успехе (прямое нарушение зафиксированного правила проекта), и переписанный редактор остался без тестов, которые были до рефактора. Оба дефекта конкретны и чинятся точечно — BLOCK не требуется.

---

## Next Action

**NEEDS_FIX** → следующая итерация ship-it: закрыть C1 (явный отказ + тест) и C2 (вернуть тесты редактора). M1 и M3 дёшевы и уместны там же; M2, M4, M5 — на усмотрение пользователя.
