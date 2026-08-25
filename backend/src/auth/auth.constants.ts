// Name of the httpOnly cookie that carries the JWT access token.
export const ACCESS_TOKEN_COOKIE = 'access_token';

// Metadata key set by the @Public() decorator to opt a route out of the global guard.
export const IS_PUBLIC_KEY = 'isPublic';

// Metadata key set by @RequirePermission() listing which permissions open a route.
export const PERMISSIONS_KEY = 'permissions';
