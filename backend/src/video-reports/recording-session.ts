import { ForbiddenException, GoneException } from '@nestjs/common';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { RECORDING_SESSION_TTL_MS } from './video-reports.constants';
import * as texts from './video-reports.texts';

/**
 * Сессия записи видеоотчёта.
 *
 * Время старта ставит сервер: клиент получает подписанную сессию до записи и
 * загружает видео под ней. Так время на кадре нельзя подвинуть, старый файл не
 * загрузить из интерфейса, а дело не подменить после проверки — номер дела
 * входит в подпись.
 *
 * Токен — `base64url(JSON).base64url(подпись)`, а не JWT: формат входа другой,
 * и подписанное для одного назначения не принимается другим. Ключ выводится
 * из `JWT_SECRET` своей меткой назначения (`sessionKeyOf`).
 */

const KEY_PURPOSE = 'video-recording-session';
const SIGNATURE_ALGORITHM = 'sha256';
const TOKEN_SEPARATOR = '.';
// Токен с номером дела в 64 символа — около 350 знаков. Длиннее — не наш, и
// разбирать его незачем.
const MAX_TOKEN_LENGTH = 1024;
const UUID_FORMAT =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

interface SessionPayload {
  sid: string;
  acc: number;
  case: string;
  start: number;
  exp: number;
}

export interface IssuedSession {
  token: string;
  sessionId: string;
  startedAt: Date;
  expiresInMs: number;
}

export interface VerifiedSession {
  sessionId: string;
  caseNumber: string;
  startedAt: Date;
}

/** Ключ подписи сессий: свой для этого назначения, из секрета приложения. */
export function sessionKeyOf(appSecret: string): Buffer {
  return createHmac(SIGNATURE_ALGORITHM, appSecret)
    .update(KEY_PURPOSE)
    .digest();
}

export function issueSession(
  key: Buffer,
  accountId: number,
  caseNumber: string,
  now: Date,
): IssuedSession {
  const payload: SessionPayload = {
    sid: randomUUID(),
    acc: accountId,
    case: caseNumber,
    start: now.getTime(),
    exp: now.getTime() + RECORDING_SESSION_TTL_MS,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return {
    token: `${body}${TOKEN_SEPARATOR}${sign(key, body).toString('base64url')}`,
    sessionId: payload.sid,
    startedAt: now,
    expiresInMs: RECORDING_SESSION_TTL_MS,
  };
}

/**
 * Проверяет сессию для загрузки этим сотрудником в этот момент.
 *
 * Подделка, чужой аккаунт и испорченный токен — 403: загружать под этой
 * сессией нельзя никогда. Истёкшая — 410: сессия была настоящей, но её время
 * вышло, и сделать можно одно — снять заново.
 */
export function verifySession(
  key: Buffer,
  token: string,
  accountId: number,
  now: Date,
): VerifiedSession {
  const payload = readPayload(key, token);
  if (payload === null || payload.acc !== accountId) {
    throw new ForbiddenException(texts.SESSION_INVALID);
  }
  if (now.getTime() > payload.exp) {
    throw new GoneException(texts.SESSION_EXPIRED);
  }
  return {
    sessionId: payload.sid,
    caseNumber: payload.case,
    startedAt: new Date(payload.start),
  };
}

function sign(key: Buffer, body: string): Buffer {
  return createHmac(SIGNATURE_ALGORITHM, key).update(body).digest();
}

function readPayload(key: Buffer, token: string): SessionPayload | null {
  if (token.length > MAX_TOKEN_LENGTH) return null;
  const parts = token.split(TOKEN_SEPARATOR);
  if (parts.length !== 2) return null;
  const [body, signature] = parts;

  const expected = sign(key, body);
  const given = Buffer.from(signature, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    // Подпись сошлась, а JSON нет — такой токен мы не выпускали.
    return null;
  }
  return isPayload(parsed) ? parsed : null;
}

function isPayload(value: unknown): value is SessionPayload {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.sid === 'string' &&
    UUID_FORMAT.test(candidate.sid) &&
    Number.isSafeInteger(candidate.acc) &&
    typeof candidate.case === 'string' &&
    candidate.case !== '' &&
    Number.isSafeInteger(candidate.start) &&
    Number.isSafeInteger(candidate.exp)
  );
}
