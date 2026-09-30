import { ConfigService } from '@nestjs/config';
import { sessionCookieOptions } from './session-cookie';

const HOUR = 60 * 60 * 1000;

describe('sessionCookieOptions', () => {
  const https = new ConfigService({ NODE_ENV: 'production' });
  const http = new ConfigService({ COOKIE_SECURE: 'false' });

  it('should_keep_the_site_session_same_site', () => {
    expect(sessionCookieOptions(https, { maxAgeMs: HOUR })).toEqual({
      httpOnly: true,
      sameSite: 'lax',
      secure: true,
      path: '/',
      maxAge: HOUR,
    });
  });

  // Telegram Web открывает Mini App во фрейме: Lax-куку браузер туда не
  // пошлёт, а несекционированную межсайтовую — отбросит.
  it('should_make_the_mini_app_cookie_cross_site_and_partitioned_over_https', () => {
    expect(
      sessionCookieOptions(https, { maxAgeMs: HOUR, embedded: true }),
    ).toEqual({
      httpOnly: true,
      sameSite: 'none',
      secure: true,
      partitioned: true,
      path: '/',
      maxAge: HOUR,
    });
  });

  // SameSite=None без Secure браузер не примет — на http-стенде обычная Lax.
  it('should_fall_back_to_a_plain_cookie_on_the_http_stand', () => {
    expect(
      sessionCookieOptions(http, { maxAgeMs: HOUR, embedded: true }),
    ).toEqual({
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      path: '/',
      maxAge: HOUR,
    });
  });
});
