# Plan Review — remove-likes-check (iter3, контрольная)

**Timestamp:** 2026-11-08 17:50:00
**Verdict:** `APPROVE_WITH_CHANGES`
**Complexity:** MEDIUM
**Plan source:** .claude/plans/remove-likes-check.md
**Files touched (по плану):** ~60
**Probed assumptions:** 22
**Failed assumptions:** 0
**Applied fixes:** 1

---

## Original Plan (snapshot изменённых мест; остальной текст не менялся)

Phase 2, What changes, пункт «Спеки» (хвост):

```
… `mailing-templates.service.spec.ts` / `mailings-overview.service.spec.ts` / `mailing-schedules.service.spec.ts` — фикстуры `mail.likes` → `mail.comments` (ожидаемый текст рендера — из шаблона `mail.comments`), в overview добавить, что `mail.likes` нет среди строк; `whatsapp.util.spec.ts`.
```

Phase 2, Test strategy:

```
`mailings-overview.service.spec.ts` — `mail.comments` ручная, `mail.likes` отсутствует, порядок строк = `MAILINGS`; `mailing-templates.service.spec.ts` — рендер/валидация подстановок на `mail.comments`;
```

---

## Assumption Register

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | `MonitoredPostSnapshot` используют только сервис, модуль, спек | grep backend/src | ✅ |
| 2 | Сущности грузятся глобом `**/*.entity.{ts,js}` — удаление файла безопасно | `config/typeorm.config.ts` | ✅ |
| 3 | Схема `1781300000000` / `1781800000000` (типы, имена PK/IDX/FK) совпадает с планом down | Read миграций | ✅ |
| 4 | `shortcodeToMediaId` на BigInt, target ES2023 — копия в миграции компилируется | `instagram.util.ts`, tsconfig | ✅ |
| 5 | `1793300000000` не ссылается на удаляемые колонки в down | Read | ✅ |
| 6 | `@RequirePermission(` в `monitoring.controller.ts` = 6 (remind с декоратором, history без) | Read controller | ✅ |
| 7 | Ключ `monitoring.commentsCheckedAt` уже есть в ru/ky | python по JSON | ✅ |
| 8 | `monitoring.layk` в ожидаемом списке `locales.test.ts` | Read | ✅ |
| 9 | Удаляемые i18n-ключи используются только в удаляемом коде; `monitoring.likes` — скрапер | grep | ✅ |
| 10 | Потребители `MonitoredPostTimeline`, `like-check` — только страница поста / никого | grep | ✅ |
| 11 | `formatRemindResult` не покрыт `format.test.ts` | Read | ✅ |
| 12 | `monitored-posts.test.tsx` не проверяет открытие диалога cookie | grep | ✅ |
| 13 | `post-reminder-page.test.tsx` — `it.each(['лайк','комментарий'])` | Read | ✅ |
| 14 | Telegram-слой не читает поля summary лайков (кроме `formatCheckResult`) | grep | ✅ |
| 15 | `MailingTemplatesService`/`NotificationChannelService` в телеграм-слое — только Commands (`buildPostNotification`) и Bot (`runNotify`, `channels` только в строке 335) | grep | ✅ |
| 16 | Спеки `telegram-bot.*` создают сервис позиционно с ≤7 аргументами; ts-jest с `isolatedModules` не типизирует спеки — удаление 8-го параметра ничего не ломает | Read спеков, tsconfig | ✅ |
| 17 | `role_permission` имеет `UQ_role_permission (roleId, permission)` — `ON CONFLICT DO NOTHING` в down работает | `1785500000000` | ✅ |
| 18 | Других таблиц с кодами рассылок, кроме `role_permission`, `mailing_template`, `mailing_schedule`, нет | grep entity/migrations | ✅ |
| 19 | `buildReminderText` без вызовов | grep | ✅ |
| 20 | acceptance-grep фазы 2 после правок ловит только `1781300000000`, `1786100000000` и новые миграции | текущий grep, разбор хитов | ✅ |
| 21 | e2e (`backend/test`) лайков не касаются | ls/grep | ✅ |
| 22 | Счётчики каталога рассылок в спеках не захардкожены | grep `toHaveLength` | ❌ → C1 |

---

## Critical Findings

### C1. Захардкоженные размеры каталога рассылок в спеках
- **Dimension:** D10 (тесты) / Missing steps
- **Where:** Phase 2, «Спеки» и Test strategy
- **Problem:** после удаления `mail.likes` из `MAILINGS` (6 → 5) и из каталога шаблонов (7 → 6) падают:
  - `mailing-templates.service.spec.ts:134` `expect(list).toHaveLength(7)` («отдаёт все семь текстов»);
  - `mailings-overview.service.spec.ts:73` `toHaveLength(6)` («шесть встроенных»), `:85` `toHaveLength(7)`, `:86/:91` `rows[6]` (своя рассылка сдвигается на индекс 5).
  План говорил только о замене фикстур `mail.likes` → `mail.comments`.
- **Recommendation:** явно перечислить правки счётчиков и индексов; тест `:109` оставить только с `mail.comments`.
- **Applied:** Yes

---

## Applied Fixes (summary)

- **[C1]** Phase 2: правки `toHaveLength`/индексов/имён тестов в `mailing-templates.service.spec.ts` и `mailings-overview.service.spec.ts` добавлены в «Спеки» и Test strategy.

---

## Unresolved

Нет.

---

## Verdict Rationale

План сверен с кодом рабочего дерева: схемы миграций, DI телеграм-слоя, потребители удаляемых типов/компонентов/ключей i18n, счётчик `@RequirePermission` и acceptance-grep подтверждены. Единственная находка — гарантированное падение двух mailing-спеков из-за захардкоженных размеров каталога; исправлено патчем.

---

## Next Action

Запускать /ship-it по `.claude/plans/remove-likes-check.md`.
