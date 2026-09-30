import { createHmac, timingSafeEqual } from 'node:crypto';

// Подпись initData считается свежей столько секунд.
export const INIT_DATA_MAX_AGE_S = 3600;

/**
 * Проверка подписи `Telegram.WebApp.initData`.
 *
 * Из data-check-string исключается **только** `hash`. Поле `signature` (Bot API 8.0,
 * Ed25519 для сторонней проверки без токена) в строке остаётся: исключать его нужно
 * лишь в Ed25519-схеме. Убрать его здесь — значит отвергать все настоящие запросы
 * новых клиентов. Сверено с официальной документацией и с реализацией aiogram.
 *
 * Идентификатор берётся только отсюда: ничто в теле запроса не влияет на то, чья это
 * смена.
 */
export class InitDataError extends Error {}

export interface TelegramWebAppUser {
  id: number;
  firstName: string;
  lastName: string | null;
  username: string | null;
}

export interface CheckInitDataOptions {
  botToken: string;
  maxAgeSeconds?: number;
  now?: Date;
}

export function checkInitData(
  initData: string,
  {
    botToken,
    maxAgeSeconds = INIT_DATA_MAX_AGE_S,
    now = new Date(),
  }: CheckInitDataOptions,
): TelegramWebAppUser {
  if (!initData) {
    throw new InitDataError('initData пуст');
  }
  if (!botToken) {
    // Иначе подпись считалась бы по пустому секрету и «проверка» ничего не значила.
    throw new InitDataError(
      'TELEGRAM_BOT_TOKEN не задан — проверить подпись нечем',
    );
  }

  const params = new URLSearchParams(initData);
  const receivedHash = params.get('hash');
  if (!receivedHash) {
    throw new InitDataError('в initData нет поля hash');
  }
  params.delete('hash');

  const checkString = [...params.entries()]
    .map(([key, value]) => `${key}=${value}`)
    .sort()
    .join('\n');

  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const calculated = createHmac('sha256', secret)
    .update(checkString)
    .digest('hex');

  if (!safeEqualHex(calculated, receivedHash)) {
    throw new InitDataError('подпись не совпадает');
  }

  const rawAuthDate = params.get('auth_date');
  if (rawAuthDate === null) {
    throw new InitDataError('в initData нет поля auth_date');
  }
  const authDate = Number(rawAuthDate);
  if (!Number.isInteger(authDate)) {
    throw new InitDataError('auth_date не является целым числом');
  }

  const ageSeconds = now.getTime() / 1000 - authDate;
  if (ageSeconds > maxAgeSeconds) {
    throw new InitDataError(
      `initData просрочен на ${Math.round(ageSeconds - maxAgeSeconds)} с`,
    );
  }

  return parseUser(params.get('user'));
}

function parseUser(raw: string | null): TelegramWebAppUser {
  if (raw === null) {
    throw new InitDataError('в initData нет поля user');
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new InitDataError('поле user не является корректным JSON');
  }

  if (typeof payload !== 'object' || payload === null) {
    throw new InitDataError('поле user не является объектом');
  }

  const {
    id,
    first_name: firstName,
    last_name: lastName,
    username,
  } = payload as Record<string, unknown>;

  if (typeof id !== 'number' || !Number.isInteger(id)) {
    throw new InitDataError('id пользователя не является целым числом');
  }
  if (typeof firstName !== 'string' || firstName === '') {
    // Telegram всегда присылает first_name; его отсутствие означает, что формат не
    // тот, который мы предполагаем, — лучше отказать, чем угадывать.
    throw new InitDataError('в поле user нет first_name');
  }

  return {
    id,
    firstName,
    lastName: typeof lastName === 'string' && lastName !== '' ? lastName : null,
    username: typeof username === 'string' && username !== '' ? username : null,
  };
}

// Сравнение за постоянное время: обычное === на строках выходит раньше на первом
// несовпавшем символе и подсказывает, сколько символов подписи угадано.
function safeEqualHex(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  return timingSafeEqual(Buffer.from(left, 'hex'), Buffer.from(right, 'hex'));
}

/** Собрать подписанный initData. Только для тестов — живёт рядом с проверкой, чтобы
 *  при изменении алгоритма ломались тесты, а не проверялся вчерашний формат. */
export function buildInitDataForTest(
  user: Record<string, unknown>,
  botToken: string,
  authDate: number,
  extra: Record<string, string> = {},
): string {
  const fields: Record<string, string> = {
    auth_date: String(authDate),
    user: JSON.stringify(user),
    ...extra,
  };
  const checkString = Object.entries(fields)
    .map(([key, value]) => `${key}=${value}`)
    .sort()
    .join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const hash = createHmac('sha256', secret).update(checkString).digest('hex');
  return new URLSearchParams({ ...fields, hash }).toString();
}
