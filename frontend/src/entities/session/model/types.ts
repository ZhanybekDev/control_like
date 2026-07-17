export type UserRole = 'admin' | 'user'

export interface SessionUser {
  id: number
  username: string
  role: UserRole
  // True until the user sets their own password — forces the change dialog.
  mustChangePassword: boolean
}

export interface LoginPayload {
  username: string
  password: string
}
