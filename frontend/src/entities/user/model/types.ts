export type UserRole = 'admin' | 'user'

// A managed application user (login account), as returned by /users*. Never
// carries a password hash.
export interface AppUser {
  id: number
  username: string
  role: UserRole
  createdAt: string
}

export interface CreateUserPayload {
  username: string
  password: string
  role: UserRole
}
