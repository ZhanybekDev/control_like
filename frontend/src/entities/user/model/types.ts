// `hr` («Кадровик») — реестр контрактов и ничего больше.
export type UserRole = 'admin' | 'hr' | 'user'

// A managed application user (login account), as returned by /users*. Never
// carries a password hash.
export interface AppUser {
  id: number
  username: string
  role: UserRole
  createdAt: string
}

// A person a task can be given to or received from. Deliberately narrower than
// AppUser: the board never learns anyone's role. `fullName` is the display name
// (null when the person has no account/name on file — fall back to `username`).
export interface AssignableUser {
  id: number
  username: string
  fullName: string | null
}

export interface CreateUserPayload {
  username: string
  password: string
  role: UserRole
}
