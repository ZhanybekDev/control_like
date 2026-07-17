import { UserRole } from '../users/entities/user.entity';

// Shape of the JWT payload we sign and later read back from the token.
// Role is deliberately NOT stored here — JwtStrategy re-reads the user from the
// DB on every request, so the role is always current and can't go stale in a
// long-lived token.
export interface JwtPayload {
  sub: number;
  username: string;
}

// User object attached to the request by JwtStrategy after successful validation.
export interface AuthenticatedUser {
  id: number;
  username: string;
  role: UserRole;
  // True until the user has set their own password (forces the change dialog).
  mustChangePassword: boolean;
}
