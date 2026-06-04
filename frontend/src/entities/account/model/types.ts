export interface Account {
  id: number
  username: string
  fullName: string | null
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface CreateAccountPayload {
  username: string
  fullName?: string
  isActive?: boolean
}

export type UpdateAccountPayload = Partial<CreateAccountPayload>
