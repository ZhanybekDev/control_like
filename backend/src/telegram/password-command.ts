/**
 * Команда смены пароля из личного чата с ботом.
 *
 * Разбор и тексты вынесены из сервиса отдельно: здесь чистые функции, которые
 * проверяются без поднятия grammY, а в сервисе остаётся работа с чатом.
 */

// Те же границы, что у `ChangePasswordDto` на вебе. Разъехавшись, они дали бы
// пароль, который бот принял, а форма смены пароля потом отказывается принимать.
export const MIN_PASSWORD_LENGTH = 6;
export const MAX_PASSWORD_LENGTH = 128;

/**
 * Кириллическое написание команды.
 *
 * Telegram считает командой только латиницу с цифрами и подчёркиванием, поэтому
 * `/новый-пароль` не подсветится и не попадёт в меню — до бота он доходит
 * обычным текстом. Ловим его отдельно, потому что просили именно это написание,
 * а латинский `/newpassword` живёт рядом как настоящая команда.
 */
export const CYRILLIC_PASSWORD_COMMAND =
  /^\/новый[-_]пароль(?:\s+([\s\S]*))?$/i;

export type ParsedPassword =
  | { ok: true; password: string }
  | { ok: false; reply: string };

export const PASSWORD_USAGE = [
  'Отправьте новый пароль вместе с командой:',
  '',
  '/newpassword ваш-новый-пароль',
  '',
  `Пароль — от ${MIN_PASSWORD_LENGTH} до ${MAX_PASSWORD_LENGTH} символов. Сообщение с паролем я удалю сразу после смены.`,
].join('\n');

export const PASSWORD_TOO_SHORT = `Пароль короче ${MIN_PASSWORD_LENGTH} символов — такой не подойдёт. Пришлите команду ещё раз с паролем подлиннее.`;

export const PASSWORD_TOO_LONG = `Пароль длиннее ${MAX_PASSWORD_LENGTH} символов — такой не подойдёт.`;

// В группе пароль уже прочитали все участники, и удалить чужое сообщение бот
// там не может (для этого нужны права администратора, которых у него нет).
// Единственный честный ответ — сказать, что пароль скомпрометирован.
export const PASSWORD_IN_GROUP = [
  '❗️ Не присылайте пароль в группу — его увидели все участники.',
  '',
  'Удалите своё сообщение и напишите мне в личку.',
].join('\n');

export const PASSWORD_CHANGED = [
  '✅ Пароль изменён.',
  '',
  'Ваше сообщение с паролем удалено, чтобы оно не осталось в переписке.',
  'Входить в систему по-прежнему нужно по номеру телефона — новым паролем.',
].join('\n');

// Сообщение осталось в чате, и человек должен знать об этом: пароль виден
// всякому, кто получит доступ к его Telegram.
export const PASSWORD_CHANGED_BUT_KEPT = [
  '✅ Пароль изменён.',
  '',
  '⚠️ Удалить ваше сообщение не получилось — пароль остался в переписке.',
  'Удалите его вручную.',
].join('\n');

export const PASSWORD_NO_ACCOUNT = [
  'Не понимаю, чей это чат: ваш Telegram не привязан к профилю.',
  '',
  'Отправьте /link и поделитесь номером — после привязки команда заработает.',
].join('\n');

export const PASSWORD_NO_LOGIN = [
  'У вашего профиля нет доступа в систему, менять нечего.',
  '',
  'Обратитесь к администратору.',
].join('\n');

export const PASSWORD_TOO_OFTEN =
  'Слишком много попыток подряд. Подождите несколько минут и повторите.';

/**
 * Достаёт пароль из текста команды.
 *
 * Пробелы по краям снимаются, внутренние остаются: пароль с пробелом внутри —
 * законный пароль, и резать его на первом же пробеле значило бы менять пароль
 * не на тот, который человек прислал.
 */
export function parseNewPassword(raw: string | undefined): ParsedPassword {
  const password = (raw ?? '').trim();
  if (!password) {
    return { ok: false, reply: PASSWORD_USAGE };
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, reply: PASSWORD_TOO_SHORT };
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return { ok: false, reply: PASSWORD_TOO_LONG };
  }
  return { ok: true, password };
}

/**
 * Ограничитель частоты по чату.
 *
 * Нужен не против угона — писать может только владелец чата, — а против того,
 * чтобы каждая присланная строка запускала bcrypt: он намеренно медленный, и
 * поток команд из одного чата занял бы процесс целиком.
 */
export class PasswordAttemptLimiter {
  private readonly attempts = new Map<string, number[]>();

  constructor(
    private readonly maxAttempts = 5,
    private readonly windowMs = 10 * 60 * 1000,
  ) {}

  /** true — попытку можно выполнить; false — лимит исчерпан. */
  allow(chatId: string, now: number = Date.now()): boolean {
    const fresh = (this.attempts.get(chatId) ?? []).filter(
      (at) => now - at < this.windowMs,
    );
    if (fresh.length >= this.maxAttempts) {
      // Запись всё равно обновляем — иначе просроченные метки копились бы.
      this.attempts.set(chatId, fresh);
      return false;
    }
    fresh.push(now);
    this.attempts.set(chatId, fresh);
    return true;
  }
}
