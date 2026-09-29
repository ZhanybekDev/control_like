// Shape of the JWT payload we sign and later read back from the token.
// Role is deliberately NOT stored here — JwtStrategy re-reads the user from the
// DB on every request, so the role is always current and can't go stale in a
// long-lived token.
export interface JwtPayload {
  sub: number;
  username: string;
  // Токен Mini App: открывает только маршруты с @MiniAppScope(). У токена
  // входа на сайт поля нет — он открывает всё, что позволяет роль.
  scope?: TokenScope;
}

export const MINIAPP_TOKEN_SCOPE = 'miniapp';
export type TokenScope = typeof MINIAPP_TOKEN_SCOPE;

// User object attached to the request by JwtStrategy after successful validation.
export interface AuthenticatedUser {
  id: number;
  username: string;
  // Код роли — то же значение, что лежит в user.role и в role.code.
  role: string;
  // Человеческое название роли для интерфейса («Кадровик»).
  roleName: string;
  // Права роли на момент запроса. Собираются в JwtStrategy из БД, а не из
  // токена: снятое право должно действовать сразу, а не после истечения куки.
  permissions: string[];
  // Роль с полным доступом отвечает «да» на любое право, включая те, что
  // появятся в каталоге позже. Guard проверяет флаг раньше списка.
  //
  // Внимание: у такой роли `permissions` придёт ПУСТЫМ — прав ей поимённо не
  // выдавали, они ей и не нужны. Любая проверка доступа обязана смотреть этот
  // флаг перед списком, иначе администратор окажется «бесправным».
  // (В ответе GET /api/roles та же роль показана со всеми правами разом —
  // там это список для матрицы, а не то, что лежит в базе.)
  isSuperuser: boolean;
  // True until the user has set their own password (forces the change dialog).
  mustChangePassword: boolean;
  // Есть только у токена Mini App — см. TokenScopeGuard.
  scope?: TokenScope;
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
  // Какие поля профиля у сотрудника пустые — мастер спрашивает ровно их.
  // `pssiName` и `phone` сюда не попадают: у первого есть значение по умолчанию,
  // второй NOT NULL, пустыми они не бывают.
  missingProfile: ProfileField[];
}

// Поля профиля, которые мастер первого входа может добрать. `telegram` — не
// колонка: это признак «бот может писать сотруднику», см. toSessionUser.
export type ProfileField = 'fullName' | 'birthDate' | 'position' | 'telegram';

// Колонки аккаунта, которые мастер добирает как есть.
export const ACCOUNT_PROFILE_FIELDS = [
  'fullName',
  'birthDate',
  'position',
] as const;
