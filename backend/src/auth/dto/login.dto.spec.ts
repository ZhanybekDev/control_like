// Decorator metadata is normally installed by @nestjs/core at bootstrap; this
// spec exercises the DTO in isolation, so it loads the polyfill itself.
import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { LoginDto } from './login.dto';

// Mirrors the global pipe in main.ts.
const PIPE_OPTIONS = { whitelist: true, forbidNonWhitelisted: true } as const;

const parse = (payload: Record<string, unknown>) => {
  const dto = plainToInstance(LoginDto, payload);
  return { dto, errors: validateSync(dto, PIPE_OPTIONS) };
};

describe('LoginDto', () => {
  // Маска входа показывает «+996 (509) 31-13-22» — так номер и может прийти.
  it.each([['+996 (509) 31-13-22'], ['+996509311322'], ['+996 509 311 322']])(
    'should_normalize_%s_to_the_stored_form',
    (phone) => {
      const { dto, errors } = parse({ phone, password: 'secret' });

      expect(errors).toHaveLength(0);
      expect(dto.phone).toBe('+996509311322');
    },
  );

  it.each([
    ['20910200300383', 'ПИН'],
    ['0509311322', 'местная форма'],
    ['+7 (509) 31-13-22', 'чужая страна'],
    ['+996 (509) 31-13', 'не хватает цифр'],
    ['ivan', 'логин'],
  ])('should_reject_%s_(%s)', (phone) => {
    const { errors } = parse({ phone, password: 'secret' });

    expect(errors.map((error) => error.property)).toContain('phone');
  });

  // Старый клиент присылает `username` — честный 400, а не вход наугад.
  it('should_reject_the_old_username_field', () => {
    const { errors } = parse({ username: '20910200300383', password: 'x' });

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['username', 'phone']),
    );
  });

  it('should_require_a_password', () => {
    const { errors } = parse({ phone: '+996509311322', password: '' });

    expect(errors.map((error) => error.property)).toContain('password');
  });
});
