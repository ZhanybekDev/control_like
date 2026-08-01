# Code Review — birthday-fund (iteration 1)

**Timestamp:** 2026-08-01 20:55:03
**Verdict:** `NEEDS_FIX`
**Iteration:** 1 of max 2
**Files reviewed:** 58 changed (+4441 / −164) — прочитаны целиком все файлы модуля `fund`, изменённые файлы `telegram`, и потребители на фронте
**Blocking findings:** 0
**Critical findings:** 3
**Minor findings:** 3
**Hard Rules violations:** 0

---

## Files Reviewed

| File | Changes | Читались импортёры? |
|---|---|---|
| `backend/src/fund/fund-settings.service.ts` | +126 | ✅ контроллер + collection + receipts |
| `backend/src/fund/fund-collection.service.ts` | +162 | ✅ модуль, spec |
| `backend/src/fund/fund-receipts.service.ts` | +84 | ✅ telegram-bot.service |
| `backend/src/fund/fund-contributions.service.ts` | +85 | ✅ контроллер; **spec отсутствует** |
| `backend/src/fund/fund.controller.ts` | +168 | ✅ фронтовый `fund-api.ts` |
| `backend/src/telegram/telegram-bot.service.ts` | +89 | ✅ модуль, FundModule |
| `backend/src/telegram/telegram-sender.{ts,service.ts}` | +42 | ✅ monitoring + submissions (существующие потребители интерфейса) |
| `frontend/src/pages/fund/ui/fund-page.tsx` | +143 | ✅ роутер, виджет |
| `frontend/src/widgets/fund-status/ui/fund-status.tsx` | +152 | ✅ страница |
| `frontend/src/features/manage-fund-settings/…` | +344 | ✅ configuration-page |

---

## Findings by Dimension

### D1. Correctness / D2. Integration

**C1 (Critical).** Ветка «логин не привязан к профилю» на `/fund` **недостижима в
проде**, и пользователь вместо объяснения получает общую ошибку.

Порядок проверок в `fund-page.tsx:81-102`: сначала `failed`, потом
`pssiName === null`. Между тем сервер для такого пользователя **бросает 403**, а
не отдаёт пустой результат:

```ts
// fund-contributions.service.ts:37-40
const unit =
  isAdmin && pssiName ? pssiName : await this.fundSettings.callerPssiName(login);
```
```ts
// fund-settings.service.ts:35-42 — callerPssiName
if (!account) {
  throw new ForbiddenException('Логин не привязан к профилю сотрудника — подразделение неизвестно');
}
```

Сценарий: служебный `admin` (у него нет строки в `account`) открывает `/fund` →
`/fund/contributions` отвечает 403 → `contributionsQuery.isError` → страница
показывает «Не удалось загрузить данные сбора.» Специально написанный текст
«ПССИ неизвестно» не выводится никогда.

**Тест это не поймал и не поймает:** `fund-page.test.tsx:98-103` подставляет для
контрибуций **200 с пустым массивом**, а не 403, поэтому зелёный тест
подтверждает поведение, которого в проде нет.

**Suggested fix:** различать «не знаем ПССИ» и «сбой загрузки». Либо сервер
возвращает для такого вызывающего пустой список вместо 403 (тогда фронтовая
ветка `pssiName === null` отработает), либо страница проверяет `pssiName === null`
**до** `failed`, а тест подставляет реальный 403. Аналогичная связка есть и в
`/fund/settings` для не-админа без профиля.

### D11. Test Coverage

**C2 (Critical).** `FundContributionsService` — **ноль тестов**. Это единственный
сервис фичи, который решает вопрос доступа к чужим данным:

```ts
// fund-contributions.service.ts:66-72
if (!isAdmin) {
  const unit = await this.fundSettings.callerPssiName(login);
  if (row.account.pssiName !== unit) {
    throw new ForbiddenException('Доступны только чеки своего подразделения');
  }
}
```

Ни фильтр списка по ПССИ, ни отказ по чужому чеку не покрыты. План требовал это
прямым текстом («Unit (Jest): сервис отдаёт только своё ПССИ; запрос чужого чека
по id отклоняется»). Проверка: `grep -rl FundContributionsService backend/src |
grep -c spec` → `0`.

**Suggested fix:** спека по образцу `fund-receipts.service.spec.ts`: свой чек
отдаётся; чужой → `ForbiddenException`; админ получает любой; несуществующий id
→ `null`.

**C3 (Critical).** Guard приватного чата в фото-хендлере **не покрыт тестом**:

```ts
// telegram-bot.service.ts — обработчик чека
bot.on('message:photo', async (ctx) => {
  if (ctx.chat?.type !== 'private') return;
```

Проверка: `grep -rl "message:photo" backend/src | grep -c spec` → `0`. Именно
этот guard ревью плана (pass 4) отметило как защиту от превращения бота в
спамера рабочей группы: без него фото из группы уходит в приём чеков, id группы
не совпадает ни с одним аккаунтом, и бот отвечает «неизвестный отправитель» в
саму группу на каждую картинку. План требовал тест «фото из группы игнорируется
полностью». Регрессия здесь останется незамеченной.

**Suggested fix:** извлечь обработку в тестируемый метод (как сделано с
`downloadPhoto`) либо покрыть спекой `TelegramBotService` с фейковым `ctx` для
`chat.type === 'group'` — ожидание: `fundReceipts.record` не вызван, `ctx.reply`
не вызван.

---

## Hard Rules Violations

Нет. Проверено против `CLAUDE.md` и `.claude/rules/*`:

- **NO FALLBACKS** — соблюдён: `configuredFor` возвращает `null` вместо
  умолчаний, ПССИ без настроек логируется и пропускается, неизвестный отправитель
  получает явный отказ. `?? []` в `useMemo` на фронте стоит до guard'ов и в
  рендер пустых данных не выливается (та же схема, что в календаре).
- **Типы** — ни `any`, ни `@ts-ignore`. Единственный `eslint-disable` —
  `@typescript-eslint/unbound-method` в спеке, с обоснованием в комментарии.
- **Иконки** — только `lucide-react`. Ant Design отсутствует.
- **Тесты внутри фазы** — формально есть, но см. C2/C3: два новых пути не покрыты.
- **Комментарии** — объясняют «почему» (таймзона, время крона, guard), не «что».
- **Архитектура** — `TelegramModule → FundModule`, `FundModule → TelegramSenderModule`
  (лист). Цикла нет, сборка это подтверждает.

---

## Minor Findings

- **M1** `backend/src/fund/fund-contributions.service.ts` — **незакоммиченное
  изменение в рабочем дереве** (`git diff --stat` → 4 вставки / 3 удаления,
  переформатирование линтером после коммита). Дерево расходится с `HEAD`,
  хотя финальный отчёт объявлял его чистым.
- **M2** `frontend/src/widgets/fund-status/ui/fund-status.tsx:24` — тип
  `React.ReactNode` без импорта `React`, тогда как в проекте принято
  `import type { ReactNode } from 'react'` (`shared/ui/page-container.tsx:1`).
  Компилируется, но расходится с конвенцией файла-соседа.
- **M3** `fund-status.tsx` — проп `amount: number | null` и ветка
  `amount === null ? '' : …` недостижимы: `fund-page.tsx:114` рендерит виджет
  только после раннего возврата при `amount === null`. Мёртвая ветка.

---

## Blast Radius Analysis

Фича изолирована, но две точки касания общие. **`TelegramSender` получил метод
`sendPhotos`** — интерфейс используют `monitoring.service.ts` и
`submissions.service.ts`; они его не реализуют (потребители, не имплементоры),
сборка это подтвердила, но любой их мок-объект, типизированный как
`TelegramSender`, теперь обязан иметь новый метод. **`TelegramModule` стал
зависеть от `FundModule`** — падение инициализации `FundModule` теперь роняет и
поллящего бота, то есть регистрацию сотрудников и команды `/check`, `/comments`.
Риск ограничен: `FundModule` тянет только TypeORM-репозитории и лист-модуль
отправителя.

Дефект C1 деградирует мягко (неверный текст ошибки, данные не портятся).
C2/C3 — риски будущих регрессий, а не текущей поломки.

---

## Verdict Rationale

Блокирующих проблем нет: авторизация по ПССИ реализована на сервере, секретов в
коде нет, миграции согласованы с сущностями, цикла модулей нет. Но три Critical:
специально написанная ветка «ПССИ неизвестно» в проде недостижима, и её зелёный
тест подтверждает несуществующее поведение; сервис, отвечающий за доступ к чужим
чекам, не покрыт тестами вовсе; guard, который ревью плана внесло ради защиты от
спама в рабочих группах, тоже не покрыт. По правилу строгости — `NEEDS_FIX`.

---

## Next Action

**NEEDS_FIX** → ship-it, итерация 2, с C1–C3 как задачей. M1 (незакоммиченный
diff) закрыть заодно; M2/M3 — по желанию.
