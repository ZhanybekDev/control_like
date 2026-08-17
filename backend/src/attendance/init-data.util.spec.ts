import {
  buildInitDataForTest,
  checkInitData,
  InitDataError,
} from './init-data.util';

const BOT_TOKEN = '123456:TEST-TOKEN';
const NOW = new Date('2026-08-17T09:00:00.000Z');
const AUTH_DATE = Math.floor(NOW.getTime() / 1000);

const sign = (
  user: Record<string, unknown> = { id: 42, first_name: 'Аида' },
  authDate = AUTH_DATE,
  extra: Record<string, string> = {},
) => buildInitDataForTest(user, BOT_TOKEN, authDate, extra);

const check = (initData: string, token = BOT_TOKEN) =>
  checkInitData(initData, { botToken: token, now: NOW });

describe('checkInitData', () => {
  it('принимает корректную подпись и возвращает пользователя', () => {
    const user = check(
      sign({ id: 42, first_name: 'Аида', last_name: 'К.', username: 'aida' }),
    );

    expect(user).toEqual({
      id: 42,
      firstName: 'Аида',
      lastName: 'К.',
      username: 'aida',
    });
  });

  it('оставляет signature в data-check-string', () => {
    // Bot API 8.0 присылает `signature`. Из строки исключается только `hash`:
    // если убрать и signature (как требует Ed25519-схема), настоящие запросы новых
    // клиентов начнут отвергаться.
    const initData = sign({ id: 7, first_name: 'Т' }, AUTH_DATE, {
      signature: 'abc123_ed25519',
    });

    expect(check(initData).id).toBe(7);
  });

  it('отвергает подделанный hash', () => {
    const forged = sign().replace(/hash=[0-9a-f]+/, `hash=${'0'.repeat(64)}`);

    expect(() => check(forged)).toThrow(InitDataError);
  });

  it('отвергает подпись чужим токеном', () => {
    const foreign = buildInitDataForTest(
      { id: 1, first_name: 'Т' },
      '999:OTHER',
      AUTH_DATE,
    );

    expect(() => check(foreign)).toThrow(InitDataError);
  });

  it('отвергает просроченную подпись', () => {
    expect(() =>
      check(sign({ id: 1, first_name: 'Т' }, AUTH_DATE - 7200)),
    ).toThrow(/просрочен/);
  });

  it('принимает подпись на границе окна свежести', () => {
    expect(check(sign({ id: 1, first_name: 'Т' }, AUTH_DATE - 3600)).id).toBe(
      1,
    );
  });

  it.each([
    ['пустая строка', ''],
    ['не query-строка', 'какой-то мусор'],
  ])('отвергает %s', (_label, value) => {
    expect(() => check(value)).toThrow(InitDataError);
  });

  it('отвергает подписанные данные без user', () => {
    // Подпись верная, но поля user нет: это 401, а не падение по TypeError.
    const initData = buildInitDataForTest(
      { id: 1, first_name: 'Т' },
      BOT_TOKEN,
      AUTH_DATE,
    );
    const withoutUser = new URLSearchParams(initData);
    const hash = withoutUser.get('hash') as string;
    withoutUser.delete('user');
    withoutUser.set('hash', hash);

    expect(() => check(withoutUser.toString())).toThrow(InitDataError);
  });

  it.each([
    ['id строкой', { id: '42', first_name: 'Т' }],
    ['id дробный', { id: 42.5, first_name: 'Т' }],
    ['без first_name', { id: 42 }],
    ['first_name пустой', { id: 42, first_name: '' }],
  ])('отвергает user: %s', (_label, user) => {
    expect(() => check(sign(user as Record<string, unknown>))).toThrow(
      InitDataError,
    );
  });

  it('отвергает user, который не JSON', () => {
    const fields = new URLSearchParams({
      auth_date: String(AUTH_DATE),
      user: '{не json',
    });
    // Подписываем именно испорченное значение, чтобы провалилась проверка user, а не подписи.
    const initData = buildInitDataForTest(
      { id: 1, first_name: 'Т' },
      BOT_TOKEN,
      AUTH_DATE,
    );
    const hash = new URLSearchParams(initData).get('hash') as string;
    fields.set('hash', hash);

    expect(() => check(fields.toString())).toThrow(InitDataError);
  });

  it('отвергает нецелый auth_date', () => {
    const initData = sign({ id: 1, first_name: 'Т' });
    const params = new URLSearchParams(initData);
    params.set('auth_date', 'вчера');

    expect(() => check(params.toString())).toThrow(InitDataError);
  });

  it('отказывается проверять при пустом токене', () => {
    // Иначе подпись считалась бы по пустому секрету и «проверка» ничего не значила.
    expect(() => checkInitData(sign(), { botToken: '', now: NOW })).toThrow(
      /TELEGRAM_BOT_TOKEN/,
    );
  });
});
