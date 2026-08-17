// Зеркало серверного `UserRole`. `hr` («Кадровик») — реестр контрактов и ничего
// больше: администратор может всё, что может кадровик, но не наоборот.
export type UserRole = 'admin' | 'hr' | 'user'

export interface SessionUser {
  id: number
  username: string
  role: UserRole
  // True until the user sets their own password — forces the change dialog.
  mustChangePassword: boolean
  // Сотрудник вошёл по номеру и ещё не задал ПИН — тот же диалог просит и ПИН.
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
