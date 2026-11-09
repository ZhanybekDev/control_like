import { LOGIN_TRIM_CHARACTERS, loginUsernameOf } from './login-username';

describe('loginUsernameOf', () => {
  it('should_prefer_the_telegram_handle_and_normalise_it', () => {
    expect(
      loginUsernameOf({ username: 'ig', telegramUsername: ' Tg_Handle\t' }),
    ).toBe('tg_handle');
    expect(loginUsernameOf({ username: ' IG ', telegramUsername: null })).toBe(
      'ig',
    );
  });
});

describe('LOGIN_TRIM_CHARACTERS', () => {
  // SQL `btrim(x, LOGIN_TRIM_CHARACTERS)` должен срезать ровно то, что JS
  // `trim()`: иначе проверка ключа логина в базе и ключ в коде разойдутся.
  it('should_match_the_set_that_js_trim_strips', () => {
    const stripped: string[] = [];
    for (let code = 0; code <= 0xffff; code += 1) {
      const char = String.fromCharCode(code);
      if (`${char}x${char}`.trim() === 'x') stripped.push(char);
    }

    expect([...LOGIN_TRIM_CHARACTERS].sort()).toEqual(stripped.sort());
  });
});
