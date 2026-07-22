export type UserRole = 'admin' | 'user'

// A managed application user (login account), as returned by /users*. Never
// carries a password hash.
export interface AppUser {
  id: number
  username: string
  role: UserRole
  createdAt: string
}

// A person a task can be given to or received from. Deliberately narrower than
// AppUser: the board never learns anyone's role.
export interface AssignableUser {
  id: number
  username: string
}

export interface CreateUserPayload {
  username: string
  password: string
  role: UserRole
}
