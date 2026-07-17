export interface Account {
  id: number
  username: string
  fullName: string | null
  // Unit name ("Название ПССИ"). Never null (defaults to the central office).
  pssiName: string
  // Job title ("Должность"). null = not captured (legacy rows, bot-added accounts).
  position: string | null
  // Personal ID number ("ПИН") — 14 digits. null = not captured.
  pin: string | null
  // Date of birth ("Дата рождения") — ISO "YYYY-MM-DD". null = not captured.
  birthDate: string | null
  // Telegram @username for group mentions. null = not set.
  telegramUsername: string | null
  phone: string
  isActive: boolean
  // Whether the account follows the subscription target. null = never checked.
  isSubscribed: boolean | null
  subscriptionCheckedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface CreateAccountPayload {
  username: string
  fullName?: string
  pssiName?: string
  position?: string
  pin?: string
  birthDate?: string
  // null explicitly clears the stored value on update (undefined = leave as is).
  telegramUsername?: string | null
  phone: string
  isActive?: boolean
}

export type UpdateAccountPayload = Partial<CreateAccountPayload>
