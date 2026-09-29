import type { ConfigService } from '@nestjs/config';
import type { CookieOptions } from 'express';

/**
 * `secure` требует HTTPS. По умолчанию включён в production; переопределяется
 * COOKIE_SECURE ("true"/"false") — например, "false" для сайта по голому HTTP
 * внутри Tailscale/WireGuard, где трафик и так шифрует туннель.
 */
function cookieIsSecure(config: ConfigService): boolean {
  const override = config.get<string>('COOKIE_SECURE');
  return override !== undefined && override !== ''
    ? override === 'true'
    : config.get<string>('NODE_ENV') === 'production';
}

/**
 * Опции куки сессии (`access_token`).
 *
 * `embedded` — Telegram Mini App. В Telegram Web он открывается во фрейме чужого
 * сайта, и обычная Lax-кука во фрейм не придёт: нужна межсайтовая
 * (SameSite=None) и секционированная (Partitioned, CHIPS) — её браузер
 * хранит отдельно для этого фрейма и не путает с сессией сайта. Межсайтовая
 * кука бывает только Secure, поэтому на http-стенде Mini App получает обычную
 * Lax: там он открывается не во фрейме.
 */
export function sessionCookieOptions(
  config: ConfigService,
  { maxAgeMs, embedded = false }: { maxAgeMs: number; embedded?: boolean },
): CookieOptions {
  const secure = cookieIsSecure(config);
  const crossSite = embedded && secure;
  return {
    httpOnly: true,
    sameSite: crossSite ? 'none' : 'lax',
    secure,
    ...(crossSite ? { partitioned: true } : {}),
    path: '/',
    maxAge: maxAgeMs,
  };
}
