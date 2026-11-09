// Код роли — строка, а не перечисление: роли заводит администратор на странице
// «Роли и доступы», и новая роль не должна требовать правки фронта. Что человеку
// можно, решает не код роли, а список прав ниже. См. docs/ROLES.md.
export type UserRole = string

import type { Permission } from '@/shared/model'

export interface SessionUser {
  id: number
  username: string
  role: UserRole
  // Человеческое название роли для интерфейса («Кадровик»).
  roleName: string
  // Права роли на момент запроса — по ним прячутся пункты меню и кнопки.
  // Решение всё равно принимает сервер: спрятанная кнопка не защита.
  permissions: Permission[]
  // Роль с полным доступом отвечает «да» на любое право, включая те, что
  // появятся в системе позже.
  isSuperuser: boolean
  // True until the user sets their own password — forces the change dialog.
  mustChangePassword: boolean
  // Какие поля профиля пусты — мастер спрашивает ровно их.
  missingProfile: ProfileField[]
}

// Поля профиля, которые мастер первого входа умеет добрать. `telegram` — это
// «бот может писать сотруднику» (на сервере — наличие чата, а не @username,
// которого у человека может не быть вовсе).
export type ProfileField =
  | 'fullName'
  | 'birthDate'
  | 'position'
  | 'telegram'

// Мастер первого входа: постоянный пароль и/или недостающие поля профиля. Поля
// независимы, потому что показываются по разным условиям (пароль ещё временный
// / поле профиля пустое).
export interface CompleteSetupPayload {
  newPassword?: string
  telegramUsername?: string
  fullName?: string
  position?: string
  birthDate?: string
}

// Вход — номер в каноническом виде «+996XXXXXXXXX» и пароль.
export interface LoginPayload {
  phone: string
  password: string
}
