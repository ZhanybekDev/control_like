// Право — строка вида `{раздел}.{операция}`. Список приходит с сервера
// (GET /api/roles/permissions), а не дублируется здесь: каталог живёт в коде
// бэкенда, и вторая его копия на фронте рано или поздно разошлась бы с первой.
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

export interface Role {
  id: number
  code: string
  name: string
  // Системную роль нельзя удалить: на ней держится вход в приложение.
  isSystem: boolean
  // Полный доступ, включая права, которых ещё нет в каталоге.
  isSuperuser: boolean
  // Эту роль получают новые логины.
  isDefault: boolean
  permissions: Permission[]
  // Сколько активных логинов сидит на роли. Роль с людьми не удаляется.
  memberCount: number
}

export interface CreateRolePayload {
  code: string
  name: string
}
