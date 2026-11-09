import {
  CYRILLIC_PASSWORD_COMMAND,
  MAX_PASSWORD_LENGTH,
  PASSWORD_CHANGED,
  PASSWORD_TOO_LONG,
  PASSWORD_TOO_SHORT,
  PASSWORD_USAGE,
  PasswordAttemptLimiter,
  parseNewPassword,
} from './password-command';

describe('parseNewPassword', () => {
  it('should_ask_for_a_password_when_the_command_came_bare', () => {
    expect(parseNewPassword(undefined)).toEqual({
      ok: false,
      reply: PASSWORD_USAGE,
    });
    expect(parseNewPassword('   ')).toEqual({
      ok: false,
      reply: PASSWORD_USAGE,
    });
  });

  it('should_reject_a_password_shorter_than_the_web_form_accepts', () => {
    expect(parseNewPassword('12345')).toEqual({
      ok: false,
      reply: PASSWORD_TOO_SHORT,
    });
  });

  it('should_reject_an_absurdly_long_password', () => {
    expect(parseNewPassword('x'.repeat(MAX_PASSWORD_LENGTH + 1))).toEqual({
      ok: false,
      reply: PASSWORD_TOO_LONG,
    });
  });

  // Пробел внутри — законная часть пароля. Резать строку по первому пробелу
  // значило бы сменить пароль не на тот, который человек прислал, и он потом
  // не смог бы войти тем, что видел у себя в чате.
  it('should_keep_spaces_inside_the_password_and_trim_only_the_edges', () => {
    expect(parseNewPassword('  два слова  ')).toEqual({
      ok: true,
      password: 'два слова',
    });
  });
});

describe('CYRILLIC_PASSWORD_COMMAND', () => {
  // Telegram считает командой только латиницу, поэтому кириллическое написание
  // приходит обычным текстом и ловится этим выражением.
  it('should_capture_the_password_after_the_cyrillic_command', () => {
    expect(
      '/новый-пароль секрет123'.match(CYRILLIC_PASSWORD_COMMAND)?.[1],
    ).toBe('секрет123');
    expect(
      '/новый_пароль секрет123'.match(CYRILLIC_PASSWORD_COMMAND)?.[1],
    ).toBe('секрет123');
  });

  it('should_match_the_bare_command_so_the_usage_hint_can_be_shown', () => {
    const match = '/новый-пароль'.match(CYRILLIC_PASSWORD_COMMAND);
    expect(match).not.toBeNull();
    expect(match?.[1]).toBeUndefined();
  });

  it('should_not_match_ordinary_text_that_merely_mentions_the_words', () => {
    expect('хочу новый-пароль'.match(CYRILLIC_PASSWORD_COMMAND)).toBeNull();
  });
});

describe('PasswordAttemptLimiter', () => {
  // Ограничитель нужен не против угона — писать может только владелец чата, —
  // а против того, чтобы поток сообщений запускал bcrypt без остановки.
  it('should_allow_the_first_attempts_and_refuse_the_rest_within_the_window', () => {
    const limiter = new PasswordAttemptLimiter(3, 1000);

    expect(limiter.allow('7', 0)).toBe(true);
    expect(limiter.allow('7', 1)).toBe(true);
    expect(limiter.allow('7', 2)).toBe(true);
    expect(limiter.allow('7', 3)).toBe(false);
  });

  it('should_forget_attempts_once_the_window_has_passed', () => {
    const limiter = new PasswordAttemptLimiter(1, 1000);

    expect(limiter.allow('7', 0)).toBe(true);
    expect(limiter.allow('7', 500)).toBe(false);
    expect(limiter.allow('7', 1500)).toBe(true);
  });

  it('should_count_each_chat_separately', () => {
    const limiter = new PasswordAttemptLimiter(1, 1000);

    expect(limiter.allow('7', 0)).toBe(true);
    expect(limiter.allow('8', 0)).toBe(true);
  });
});

describe('PASSWORD_CHANGED', () => {
  // Вход — по номеру телефона; ПИНа в системе больше нет.
  it('should_send_the_person_to_log_in_by_phone', () => {
    expect(PASSWORD_CHANGED).toContain('по номеру телефона');
    expect(PASSWORD_CHANGED).not.toMatch(/ПИН/);
  });
});
