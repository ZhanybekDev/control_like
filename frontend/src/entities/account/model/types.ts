export interface Account {
  id: number
  username: string
  fullName: string | null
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
  // null explicitly clears the stored value on update (undefined = leave as is).
  telegramUsername?: string | null
  phone: string
  isActive?: boolean
}

export type UpdateAccountPayload = Partial<CreateAccountPayload>
