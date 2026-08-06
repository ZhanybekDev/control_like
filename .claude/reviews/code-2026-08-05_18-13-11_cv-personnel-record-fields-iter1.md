# Code Review — cv-personnel-record-fields (iteration 1)

**Timestamp:** 2026-08-05 18:13:11
**Verdict:** `NEEDS_FIX`
**Iteration:** 1 of max 2
**Files reviewed:** 30 (28 modified + 2 new)
**Lines changed:** +982 / -97
**Blocking findings:** 0
**Critical findings:** 3
**Minor findings:** 5
**Hard Rules violations:** 1

Задача: 17 полей «личного листка по учёту кадров» в публичную анкету `/apply` — 6 в «Раздел 1», новый «Раздел 2. Дополнительные сведения» с 11 вопросами.

---

## Files Reviewed

| File | Changes | Read imports / callers? |
|---|---|---|
| `backend/.../entities/cv-application.entity.ts` | +41 / -3 | ✅ `CvAnswers` — единственный потребитель `cv-applications.service.ts:89` |
| `backend/.../dto/create-cv-application.dto.ts` | +132 / -0 | ✅ `cv-payload.decorator.ts` (ручная валидация) |
| `backend/.../cv-applications.service.ts` | +2 / -0 | ✅ `SUMMARY_SELECT` не задет — список не тянет `answers` |
| `backend/.../cv-questionnaire.constants.ts` | +11 / -3 | ✅ зеркало во фронте сверено |
| `backend/src/migrations/1784600000000-...ts` | new | ✅ `docker-entrypoint.sh` — миграции идут до `node dist/main`, `set -e` |
| `frontend/.../model/types.ts` | +57 / -2 | ✅ читатели `answers` — ровно 2 виджета, оба обновлены |
| `frontend/.../model/questionnaire.ts` | +30 / -12 | ✅ `CV_SECTIONS` → `submit-cv-form.tsx` (оба Record'а расширены) |
| `frontend/.../model/schema.ts` | +94 / -0 | ✅ `toCvPayload` / `emptyCvForm` / `withAddedSections` |
| `frontend/.../ui/section-additional.tsx` | new | ✅ импортируется в `submit-cv-form.tsx:26` |
| `frontend/.../ui/form-controls.tsx` | +44 / -0 | ✅ `NativeSelect` — 2 потребителя (data, family) |
| `frontend/.../ui/section-data.tsx` | +73 / -1 | ✅ |
| `frontend/.../ui/section-family.tsx` | +31 / -20 | ✅ рефактор на `NativeSelect`, `cn` удалён из импортов |
| `frontend/.../cv-detail.tsx` | +53 / -11 | ✅ единственный вызов — `cv-applications-table.tsx` |
| `frontend/.../cv-print-view.tsx` | +56 / -11 | ✅ единственный вызов — `pages/cv-print` |
| `+ 6 spec/test files, MEMORY.md, STRUCTURE.md, spec.md` | | |

**Blast-radius grep:** `answers.` читается ровно из двух мест (`cv-detail.tsx`, `cv-print-view.tsx`) — оба обновлены. `CvAnswers` на бэке — только `cv-applications.service.ts`. E2E (`frontend/e2e/*.spec.ts`) анкету не трогают. Мёртвых новых файлов нет.

---

## Findings by Dimension

### D1. Correctness
- C2 (см. ниже) — четыре независимых списка вопросов без гарантии полноты.
- Остальное чисто: `withAddedSections` корректно обрабатывает `undefined` группу (спред `undefined` — no-op), `emptyPersonal()` даёт непровалидированный `gender`, схема ловит.

### D2. Integration
Clean. Все потребители `answers` найдены и обновлены; `SUMMARY_SELECT` не задет, список анкет по-прежнему не тянет документ. `@IsObject()` на `motivation`/`behavioural` — ужесточение публичного эндпоинта, единственный клиент (своя форма) всегда шлёт обе группы.

### D3. Performance
Clean. `SectionAdditional` держит 6 `watch()` — перерисовка секции на каждый keystroke, но это ровно тот же паттерн, что в `section-motivation.tsx`, и 17 полей перерисовать дёшево. Списки вопросов вынесены в модульные константы, не пересоздаются.

### D4. Error Handling
- C3 (см. ниже) — рассинхрон лимитов клиент/сервер даёт неинформативную 400.

### D5. Dead Code / Bloat
- M3 — `CvPersonal` / `CvServiceRecord` экспортированы из `entities/cv-application/index.ts`, но не импортируются нигде.

### D6. Failure Mode / Blast Radius
- C1 (см. ниже). Смягчено тем, что `docker-entrypoint.sh` гоняет миграции до старта бэкенда под `set -e` — фронт физически не получит строку без ключей, пока миграция не прошла. Остаточный риск — ручной `migration:revert` при живом фронте: `answers.personal.gender` кинет `TypeError` внутри `CvBody`, ErrorBoundary в проекте **нет** (`grep -rn "ErrorBoundary\|componentDidCatch" frontend/src` — пусто), значит белый экран всей `/cv`, а не прочерк в одном поле.

### D7. Code Health
Clean. `section-data.tsx` вырос с 311 до ~384 строк — одна логически цельная секция, порог декомпозиции из `code-quality.md` §6 не перейдён. Дублирование `selectClass` устранено выносом `NativeSelect`.

### D8. Abstraction Level
Clean. `SHORT_QUESTIONS` / `LONG_QUESTIONS` как data-driven списки оправданы (11 однотипных полей), фабрик и лишних слоёв нет.

### D9. Reuse / DRY
Clean, с улучшением: `selectClass` из `section-family.tsx` переехал в общий `NativeSelect`. `CV_SERVICE_RECORD_QUESTIONS` — один источник лейблов для карточки и PDF.

### D10. Security
- M2 — черновик теперь держит на диске серию/номер паспорта, кем выдан и домашний адрес. Обоснование приватности в `draft-storage.ts:13-16` перечисляет только ФИО/дату/телефон/семью и не обновлено.
- Утечек нет: `answers` не отдаётся в списке, детальный эндпоинт `@Roles('admin')`, новые поля проходят ту же whitelist-валидацию.

### D11. Test Coverage
- C1, C2 — две непокрытые ветки/гарантии.
- Покрыто хорошо: обязательность `gender`, отказ от `gender: "other"`, отсутствующие группы (параметризованный тест на все 4), `trimToNull`, маппинг payload, восстановление черновика без новых групп, рендер 9 разделов.

### D12. Maintainability
- M1 — устаревший комментарий «eight sections».
- H1 — STRUCTURE.md обновлён частично и теперь противоречит сам себе.

---

## Critical Findings

### C1. Ветка `gender === null` — единственная причина существования nullable-типа — не покрыта тестом
- **Dimension:** 11 (Test Coverage), 6 (Failure Mode)
- **Severity:** Critical
- **Where:** `frontend/src/widgets/cv-review/ui/cv-detail.tsx:26-27`, `frontend/src/widgets/cv-review/ui/cv-print-view.tsx:22-23`
- **Problem:** `CvPersonal.gender` типизирован `CvGender | null` специально ради анкет, отправленных до появления вопроса. Хелпер написан:
  ```ts
  const gender = (value: CvGender | null): string =>
    value ? CV_GENDER_LABELS[value] : '—'
  ```
  Но **оба** фикстура-объекта в тестах (`cv-print-view.test.tsx:31`, `cv-applications-table.test.tsx:75`) задают `gender: 'female'`. `grep -rn "gender" --include="*.test.*"` не находит ни одного `null`. То есть путь, ради которого весь nullable-контракт и заведён — путь для реальных легаси-строк из прода — не выполняется ни одним тестом.
- **Evidence:** во время разработки этот же класс ошибки уже уронил прогон (`TypeError: Cannot read properties of undefined (reading 'gender')` в `cv-detail.tsx:165`) — упало только потому, что фикстуры были без `personal`. Ветка `null` осталась непроверенной.
- **Suggested fix:** добавить в `cv-print-view.test.tsx` и в тест `CvDetail` кейс с легаси-документом (`personal` со всеми `null`, `serviceRecord` со всеми `null`) и утверждением, что рендер не падает и показывает `—`. Это же зафиксирует контракт миграции.

### C2. Четыре списка вопросов «Раздела 2» держатся синхронными только вручную — новый вопрос молча исчезнет из формы и из PDF
- **Dimension:** 11 (Test Coverage), 1 (Correctness)
- **Severity:** Critical
- **Where:** `frontend/src/features/submit-cv/ui/section-additional.tsx:12-76`, `frontend/src/entities/cv-application/model/types.ts` (`CV_SERVICE_RECORD_QUESTIONS`)
- **Problem:** одно и то же множество из 11 вопросов перечислено в четырёх местах: `CvServiceRecord` (интерфейс), `CvServiceRecordDto`, `serviceRecordGroup` (zod), `SHORT_QUESTIONS` + `LONG_QUESTIONS` (форма) и `CV_SERVICE_RECORD_QUESTIONS` (карточка + PDF). `satisfies` проверяет только то, что использованные ключи существуют — но **не** то, что использованы все:
  ```ts
  ] as const satisfies readonly {
    name: keyof CvFormValues['serviceRecord']
    label: string
  }[]
  ```
  Добавление 12-го поля в `CvServiceRecord` компилируется чисто, проходит DTO и zod, сохраняется в БД — и при этом никогда не показывается кандидату и не печатается в кадровом документе. Тестов на полноту нет: `grep -rn "CV_SERVICE_RECORD_QUESTIONS" --include="*.test.*"` — пусто.
- **Suggested fix:** сделать полноту проверяемой компилятором — `CV_SERVICE_RECORD_QUESTIONS` типизировать так, чтобы TS требовал все ключи (например `Record<keyof CvServiceRecord, string>` + отдельный массив порядка, либо кортеж с exhaustiveness-проверкой). Плюс тест: `expect(CV_SERVICE_RECORD_QUESTIONS.map(q => q.key).sort()).toEqual(Object.keys(emptyServiceRecord()).sort())` и такой же для формы (все 11 лейблов рендерятся).

### C3. Лимиты длины есть только на бэке — переполнение даёт кандидату ложное сообщение об ошибке
- **Dimension:** 4 (Error Handling), 1 (Correctness)
- **Severity:** Critical
- **Where:** `frontend/src/features/submit-cv/model/schema.ts:23` vs `backend/src/cv-applications/dto/create-cv-application.dto.ts:52,54`
- **Problem:** во фронте все новые поля собраны из
  ```ts
  const optionalText = z.string().trim()   // без .max()
  ```
  а на бэке — `@MaxLength(MAX_TEXT_LENGTH /* 255 */)` для 11 однострочных и `@MaxLength(MAX_LONG_TEXT_LENGTH /* 5000 */)` для 6 длинных. Кандидат, вставивший список публикаций длиннее 5000 символов в «Какие имеете научные труды и изобретения», проходит клиентскую валидацию, получает 400, и форма показывает:
  > «Проверьте, что все обязательные поля заполнены — есть незаполненные или заполненные с ошибкой поля»

  (`submit-cv-form.tsx:77`) — сообщение не про длину, поле не подсвечено, исправить нечего. `LongAnswer` для новых полей вызван без `recommended`, поэтому счётчик символов не намекает ни на какой предел.
  Паттерн унаследован от существующих `middleName`/`district`/`aboutMe`, но новые поля — ровно те, куда вставляют длинные списки (труды, заграница, выборные органы).
- **Suggested fix:** добавить `.max()` в zod-группы (255 / 5000, зеркально DTO) с внятным сообщением; либо передать `recommended`/лимит в `LongAnswer` и показывать счётчик красным на превышении.

---

## Hard Rules Violations

### H1. STRUCTURE.md обновлён частично и противоречит сам себе
- **Rule source:** `CLAUDE.md` §2 «Триада обязательных файлов» — «Обнови `STRUCTURE.md` если изменилась структура»; `.claude/rules/self-review.md` §10
- **Where:** `STRUCTURE.md:40` и `STRUCTURE.md:41` против `STRUCTURE.md:42`
- **Violation:** строка 42 (обновлена) говорит «ui/ — 9 секций», строка 40 (не обновлена) — «apply (ПУБЛИЧНАЯ анкета кандидата /apply, **8 разделов**…», строка 41 — «CvDetail — все **7 разделов** read-only» (была устаревшей и до этой задачи, но в CvDetail только что добавлен ещё один блок). Карта проекта теперь описывает одну и ту же страницу двумя разными числами.
- **Suggested fix:** привести строки 40 и 41 к 9 разделам; заодно упомянуть в строке 41 блок «Дополнительные сведения» в CvDetail.

---

## Minor Findings

- **M1** `frontend/src/features/submit-cv/ui/submit-cv-form.tsx:152` — комментарий «The public candidate questionnaire: **eight** sections on one page» устарел, разделов девять.
- **M2** `frontend/src/features/submit-cv/model/draft-storage.ts:13-16` — обоснование TTL перечисляет «ФИО, дату рождения, телефон и состав семьи»; черновик теперь пишет на диск ещё и серию/номер паспорта, кем выдан и домашний адрес, на публичной странице, которая «may well be filled in on a shared computer». Решение хранить документ, удостоверяющий личность, 7 дней в IndexedDB нигде явно не принято. Либо исключить паспорт из черновика, либо записать решение в комментарий и в MEMORY.md.
- **M3** `frontend/src/entities/cv-application/index.ts:15,17` — `CvPersonal` и `CvServiceRecord` экспортированы наружу слайса, но не импортируются ни одним файлом (`grep` подтверждает). Лишняя публичная поверхность.
- **M4** `frontend/src/widgets/cv-review/ui/cv-print-view.tsx:200-207` — таблица «Дополнительные сведения» печатает все 11 строк даже когда все ответы `null`. Для типового кандидата (не состоит в партии, наград нет) PDF получает таблицу из 11 прочерков. Стоит решить осознанно: либо так и надо (видно, что вопрос задавался), либо скрывать пустые.
- **M5** `frontend/src/widgets/cv-review/ui/cv-detail.tsx:150-183` — шапка карточки выросла с 5 до 11 `Pair` в сетке `sm:grid-cols-2 lg:grid-cols-3`. Вёрстка в браузере не проверялась (сессия разработки это честно зафиксировала), диалог может стать заметно выше на планшете.

---

## Blast Radius Analysis

Изменения замкнуты на модуль анкет: колонки `cv_application` не тронуты, `SUMMARY_SELECT` тот же, список анкет и все прочие страницы не задеты. Единственный кросс-модульный эффект — `@IsObject()` на `motivation`/`behavioural`: публичный эндпоинт теперь отклоняет payload без этих групп, что раньше молча сохранялось документом без ключа; клиент у эндпоинта один — своя форма, которая всегда шлёт обе.

Худший реалистичный сценарий в проде — не C1 (миграция гарантированно идёт до старта бэкенда), а **C3**: кандидат с длинным списком трудов упирается в непонятную ошибку и не может отправить анкету вообще, потому что сообщение указывает не на то поле. Это прямая потеря заявки на публичной странице.

---

## Verdict Rationale

Ядро сделано аккуратно: границы слоёв соблюдены, миграция ничего не выдумывает, найденная и закрытая дыра `@ValidateNested` — реальная находка автора, черновик пережил добавление раздела и это покрыто тестом. Блокирующего нет.

Но три Critical держатся на одном и том же изъяне — **непроверяемые вручную-синхронизируемые контракты**: nullable-ветка без теста (C1), четыре списка вопросов без гарантии полноты (C2), лимиты длины, продублированные только на одной стороне (C3). Все три — «сегодня работает, завтра тихо развалится», и все три чинятся дёшево. Плюс нарушение обязательного правила проекта по STRUCTURE.md (H1).

Вердикт `NEEDS_FIX`, а не `APPROVE`: цена итерации ship-it меньше цены потерянной анкеты кандидата (C3) и молча пропавшего вопроса в кадровом документе (C2).

---

## Next Action

**NEEDS_FIX** → следующая итерация ship-it с C1, C2, C3 и H1 как задачей. M1–M5 — на усмотрение, M2 требует решения человека (хранить ли паспорт в черновике), а не правки кода.

---

## Resolution (2026-08-05, applied by ship-it)

| # | Статус | Что сделано |
|---|---|---|
| C1 | ✅ fixed | Легаси-документ (обе группы, все ответы `null`) теперь рендерится в тестах и `CvPrintView`, и `CvDetail`; фикстура выводится из самого типа (`allNull`), поэтому не отстанет. Дублированный хелпер `gender()` заменён общим `formatCvGender` в `entities/cv-application`. |
| C2 | ✅ fixed | `CV_SERVICE_RECORD_LABELS` и `QUESTIONS` — `Record` по ключам, полнота проверяется компилятором. **Проверено экспериментом:** добавление 12-го поля в `CvServiceRecord` роняет `tsc -b` в 4 местах. Плюс тесты: все 11 вопросов задаются формой, показываются в карточке и печатаются. |
| C3 | ✅ fixed | В zod добавлены `.max()` 255/5000 — зеркало DTO, для **всех** текстовых полей анкеты, не только новых. Границу сверил живым curl: 5000 → 201, 5001 → 400. Новые поля §1 и §2 показывают ошибку под собой (`error` + `aria-invalid`). |
| H1 | ✅ fixed | `STRUCTURE.md:40` → «9 разделов», `:41` → «все 9 разделов» + упомянуты новые блоки `CvDetail`. |
| M1 | ✅ fixed | `submit-cv-form.tsx:152` — «nine sections». |
| M2 | ✅ fixed | Паспорт не пишется в черновик (`forDraft`), под полями подпись «Не сохраняется в черновике», обоснование в `draft-storage.ts` обновлено, решение внесено в спеку и MEMORY.md. Покрыто тестом «ни один вызов `idb.set` не содержит паспорт». |
| M3 | ✅ fixed | `CvPersonal`/`CvServiceRecord` убраны из барреля — используются только внутри слайса. |
| M4 | ✅ decided | Печатаем все 11 строк, включая пустые: личный листок читается как чеклист, пропущенная строка неотличима от незаданного вопроса. Решение записано комментарием в `cv-print-view.tsx`. |
| M5 | ✅ fixed | Личные данные вынесены из шапки в отдельный блок «Личные данные» и в карточке, и в печатной версии — шапка снова остаётся сводкой. |

**Найдено при проверке фикса, вне списка находок:**

- `npx tsc --noEmit` во фронтенде **не проверяет ничего** — корневой `tsconfig.json` это `files: []` + project references. Все проверки типов этой задачи, сделанные так, были пустыми. Реальный тайпчек — `tsc -b` (его и гоняет `npm run build`).
- На первом честном прогоне `tsc -b` вскрылась настоящая ошибка типа в только что написанном `forDraft` (`personal[field] = ''` для `gender: 'male' | 'female'`), которую vitest не ловит. Исправлено явным присваиванием двух полей.

**Гейты после правок:** backend 539 тестов, frontend 365 (+13), `npm run lint` / `tsc -b` / `npm run build` чисто с обеих сторон.
