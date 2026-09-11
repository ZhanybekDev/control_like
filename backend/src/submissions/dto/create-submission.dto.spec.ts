// Decorator metadata is normally installed by @nestjs/core at bootstrap; this
// spec exercises the DTO in isolation, so it loads the polyfill itself.
import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateSubmissionDto } from './create-submission.dto';

// Mirrors the global pipe in main.ts, so a payload that passes here passes in
// production and vice versa.
const PIPE_OPTIONS = { whitelist: true, forbidNonWhitelisted: true } as const;

const valid = (
  over: Record<string, unknown> = {},
): Record<string, unknown> => ({
  fullName: 'Иван Иванов',
  whatsapp: '+996509311322',
  pssiName: 'Маркетинг',
  position: 'SMM',
  pin: '20910200300383',
  password: 'ivanpass1',
  instagramUsername: 'ivan',
  ...over,
});

const errorsFor = (payload: Record<string, unknown>) =>
  validateSync(plainToInstance(CreateSubmissionDto, payload), PIPE_OPTIONS);

const messagesFor = (payload: Record<string, unknown>): string[] =>
  errorsFor(payload).flatMap((error) => Object.values(error.constraints ?? {}));

describe('CreateSubmissionDto', () => {
  it('should_accept_a_registration_without_a_birth_date_field', () => {
    expect(errorsFor(valid())).toHaveLength(0);
  });

  it('should_reject_a_stray_birth_date_instead_of_silently_dropping_it', () => {
    // The date now comes out of the ПИН; a client sending its own could only
    // ever disagree with it, so the whitelist rejects the payload outright.
    const errors = errorsFor(valid({ birthDate: '1990-06-15' }));
    expect(errors.map((error) => error.property)).toContain('birthDate');
  });

  it('should_accept_a_pin_typed_with_spaces', () => {
    expect(errorsFor(valid({ pin: '2091 0200 3003 83' }))).toHaveLength(0);
  });

  it.each([
    ['2091020030038', '14 digits'],
    ['30910200300383', '1 or 2'],
    ['13202200300383', 'DDMMYYYY'],
  ])('should_reject_pin_%s_naming_the_broken_part', (pin, expected) => {
    expect(messagesFor(valid({ pin })).join(' ')).toContain(expected);
  });

  // Пароль задаётся при подаче заявки, чтобы регистрация заканчивалась в одну
  // сессию — без временного пароля в переписке и мастера при первом входе.
  describe('пароль', () => {
    it('should_require_a_password', () => {
      const payload = valid();
      delete payload.password;

      expect(messagesFor(payload)).toContain(
        'password must be longer than or equal to 6 characters',
      );
    });

    it('should_reject_a_password_shorter_than_six_characters', () => {
      expect(messagesFor(valid({ password: '12345' }))).toContain(
        'password must be longer than or equal to 6 characters',
      );
    });

    // bcrypt молча игнорирует всё после 72 байт: без явного отказа пароль на 80
    // символов совпал бы со своим 72-символьным префиксом.
    it('should_reject_a_password_longer_than_bcrypt_reads', () => {
      expect(messagesFor(valid({ password: 'a'.repeat(73) }))).toContain(
        'password must be shorter than or equal to 72 characters',
      );
    });

    // Пробелы по краям — часть пароля, а не форматирование: обрежь мы их, как
    // у имени, человек не смог бы войти тем, что задал.
    it('should_keep_surrounding_spaces_as_part_of_the_password', () => {
      const dto = plainToInstance(
        CreateSubmissionDto,
        valid({ password: ' secret ' }),
      );

      expect(dto.password).toBe(' secret ');
    });
  });
});
