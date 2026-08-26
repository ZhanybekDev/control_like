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
  // У сотрудника нет настоящего ПИНа — либо его нет вовсе, либо он временный
  // (четырнадцать цифр с ведущими нулями, выданные вместо номера). Тот же
  // диалог просит указать настоящий.
  // false у логина без привязанного профиля (служебный admin).
  mustSetPin: boolean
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

// Мастер первого входа: ПИН и/или постоянный пароль. Поля независимы, потому
// что показываются по разным условиям (нет ПИНа / пароль ещё временный).
export interface CompleteSetupPayload {
  pin?: string
  newPassword?: string
  telegramUsername?: string
  fullName?: string
  position?: string
  birthDate?: string
}

export interface LoginPayload {
  username: string
  password: string
}
