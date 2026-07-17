// Shape of the JWT payload we sign and later read back from the token.
export interface JwtPayload {
  sub: number;
  username: string;
}

// User object attached to the request by JwtStrategy after successful validation.
export interface AuthenticatedUser {
  id: number;
  username: string;
}
