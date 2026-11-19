import { ForbiddenException, GoneException } from '@nestjs/common';
import { issueSession, sessionKeyOf, verifySession } from './recording-session';
import { RECORDING_SESSION_TTL_MS } from './video-reports.constants';

const KEY = sessionKeyOf('test-secret');
const NOW = new Date('2026-11-18T05:00:00.000Z');
const CASE = '12-345/2026 А';

const later = (ms: number): Date => new Date(NOW.getTime() + ms);

describe('сессия записи видеоотчёта', () => {
  it('выданная сессия проходит проверку тем же сотрудником в срок', () => {
    const issued = issueSession(KEY, 7, CASE, NOW);

    const verified = verifySession(KEY, issued.token, 7, later(60_000));

    expect(verified).toEqual({
      sessionId: issued.sessionId,
      caseNumber: CASE,
      startedAt: NOW,
    });
    expect(issued.expiresInMs).toBe(RECORDING_SESSION_TTL_MS);
  });

  // Кириллица номера дела едет в сегменте пути — токен обязан быть URL-safe.
  it('токен годится для сегмента пути и переносит кириллицу', () => {
    const issued = issueSession(KEY, 7, 'ИШ-№5 Ё', NOW);

    expect(issued.token).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect(verifySession(KEY, issued.token, 7, NOW).caseNumber).toBe('ИШ-№5 Ё');
  });

  it('чужому сотруднику — 403', () => {
    const issued = issueSession(KEY, 7, CASE, NOW);

    expect(() => verifySession(KEY, issued.token, 8, NOW)).toThrow(
      ForbiddenException,
    );
  });

  it('после срока — 410', () => {
    const issued = issueSession(KEY, 7, CASE, NOW);

    expect(() =>
      verifySession(KEY, issued.token, 7, later(RECORDING_SESSION_TTL_MS + 1)),
    ).toThrow(GoneException);
  });

  // Номер дела под подписью: подменить дело после проверки нельзя.
  it('подменённый номер дела — 403', () => {
    const issued = issueSession(KEY, 7, CASE, NOW);
    const [body, signature] = issued.token.split('.');
    const payload = JSON.parse(
      Buffer.from(body, 'base64url').toString('utf8'),
    ) as Record<string, unknown>;
    const forged = Buffer.from(
      JSON.stringify({ ...payload, case: 'ДРУГОЕ-1' }),
    ).toString('base64url');

    expect(() => verifySession(KEY, `${forged}.${signature}`, 7, NOW)).toThrow(
      ForbiddenException,
    );
  });

  it('подпись другим ключом — 403', () => {
    const issued = issueSession(sessionKeyOf('other-secret'), 7, CASE, NOW);

    expect(() => verifySession(KEY, issued.token, 7, NOW)).toThrow(
      ForbiddenException,
    );
  });

  // Ключ выведен с меткой назначения: секрет приложения сам по себе — не он.
  it('голый секрет приложения ключом сессии не служит', () => {
    const raw = Buffer.from('test-secret');
    const issued = issueSession(raw, 7, CASE, NOW);

    expect(() => verifySession(KEY, issued.token, 7, NOW)).toThrow(
      ForbiddenException,
    );
  });

  it.each(['', 'abc', 'a.b.c', '.', 'x'.repeat(2000)])(
    'мусор вместо токена — 403: %p',
    (token) => {
      expect(() => verifySession(KEY, token, 7, NOW)).toThrow(
        ForbiddenException,
      );
    },
  );
});
