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
  birthDate: '1990-06-15',
  password: 'ivanpass1',
  instagramUsername: 'ivan',
  ...over,
});

const errorsFor = (payload: Record<string, unknown>) =>
  validateSync(plainToInstance(CreateSubmissionDto, payload), PIPE_OPTIONS);

const messagesFor = (payload: Record<string, unknown>): string[] =>
  errorsFor(payload).flatMap((error) => Object.values(error.constraints ?? {}));

describe('CreateSubmissionDto', () => {
  it('should_accept_a_registration_with_a_birth_date', () => {
    expect(errorsFor(valid())).toHaveLength(0);
  });

  it('should_require_a_birth_date', () => {
    const payload = valid();
    delete payload.birthDate;

    expect(errorsFor(payload).map((error) => error.property)).toContain(
      'birthDate',
    );
  });

  it.each([
    ['2026-02-31', 'несуществующая дата'],
    ['1899-12-31', 'раньше 1900 года'],
    ['2999-01-01', 'в будущем'],
    ['15.06.1990', 'не ISO'],
  ])('should_reject_birth_date_%s_(%s)', (birthDate) => {
    expect(
      errorsFor(valid({ birthDate })).map((error) => error.property),
    ).toContain('birthDate');
  });

  // ПИНа в заявке больше нет: клиент со старой формой получает 400, а не
  // молчаливо отброшенное поле.
  it('should_reject_a_stray_pin', () => {
    expect(
      errorsFor(valid({ pin: '20910200300383' })).map(
        (error) => error.property,
      ),
    ).toContain('pin');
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
