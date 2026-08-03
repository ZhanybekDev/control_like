export type UserRole = 'admin' | 'user'

export interface SessionUser {
  id: number
  username: string
  role: UserRole
  // True until the user sets their own password — forces the change dialog.
  mustChangePassword: boolean
  // Сотрудник вошёл по номеру и ещё не задал ПИН — тот же диалог просит и ПИН.
  // false у логина без привязанного профиля (служебный admin).
  mustSetPin: boolean
  // Не задан Telegram-хэндл: без него напоминания бота до человека не доходят.
  mustSetTelegram: boolean
}

// Мастер первого входа: ПИН и/или постоянный пароль. Поля независимы, потому
// что показываются по разным условиям (нет ПИНа / пароль ещё временный).
export interface CompleteSetupPayload {
  pin?: string
  newPassword?: string
  telegramUsername?: string
}

export interface LoginPayload {
  username: string
  password: string
}
