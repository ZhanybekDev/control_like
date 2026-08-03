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

// То, что отдаётся на /auth/login и /auth/me. `mustSetPin` считается отдельным
// запросом к аккаунту, поэтому он НЕ в `AuthenticatedUser`: тот собирается в
// JwtStrategy на каждый авторизованный запрос, и лишний SELECT висел бы на
// каждом опросе списков. Здесь же он нужен ровно дважды за сессию.
export interface SessionUser extends AuthenticatedUser {
  // Сотрудник вошёл по номеру и ещё не задал свой ПИН — показать мастер
  // «ПИН + пароль». false для логина без привязанного аккаунта (служебный admin):
  // проставлять ПИН некому.
  mustSetPin: boolean;
  // Не задан Telegram-хэндл: без него бот не упомянет человека в группе и не
  // напишет в личку — то есть напоминания до него физически не доходят.
  mustSetTelegram: boolean;
}
