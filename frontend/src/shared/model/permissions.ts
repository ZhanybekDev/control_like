// Право — строка вида `{раздел}.{операция}`, например `contracts.manage`.
// Каталог живёт в коде бэкенда (backend/src/auth/permissions.ts) и приезжает
// на фронт запросом GET /api/roles/permissions: вторая копия списка здесь
// рано или поздно разошлась бы с первой. См. docs/ROLES.md.
//
// Тип лежит в shared, а не в entities/role, потому что им пользуются оба
// слайса — и `role` (матрица прав), и `session` (права текущего человека).
// Держать его в одном из них значило бы связать слайсы одного слоя по кругу.
export type Permission = string

// Именованная операция сверх пары «просмотр/изменение». Нужна там, где двух
// операций не хватает: рассылку по контрактам запускает администратор, но не
// кадровик, хотя реестр кадровик ведёт.
export interface ExtraOperation {
  code: string
  name: string
  hint: string
}

export interface PermissionSection {
  code: string
  name: string
  hint: string
  extras: ExtraOperation[]
}

/**
 * Подписка на рассылку — это НЕ право.
 *
 * Право отвечает «что человек может» и проверяется на маршруте. Подписка —
 * «что человеку присылать». Раньше сводка о договорах уходила по праву вести
 * реестр, и отписать кадровика от ежедневного письма, оставив ему реестр, было
 * нечем. Хранятся подписки рядом с правами, но в своём пространстве `mail.*`.
 */
export interface Mailing {
  code: string
  name: string
  hint: string
  /** `responsible` — письмо о чужих делах, `employee` — о собственных. */
  audience: 'responsible' | 'employee'
}

/** Что отдаёт GET /api/roles/permissions. */
export interface PermissionCatalog {
  sections: PermissionSection[]
  mailings: Mailing[]
}

export const isMailingCode = (code: Permission): boolean =>
  code.startsWith('mail.')
