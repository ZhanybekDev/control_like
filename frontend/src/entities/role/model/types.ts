import type { Permission } from '@/shared/model'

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
  // Ждут ли КПД от людей этой роли. У водителя или охранника день такой же —
  // приход и уход, — но рассказывать о нём нечего.
  writesKpd: boolean
  permissions: Permission[]
  // Сколько активных логинов сидит на роли. Роль с людьми не удаляется.
  memberCount: number
}

export interface CreateRolePayload {
  code: string
  name: string
  writesKpd: boolean
}
