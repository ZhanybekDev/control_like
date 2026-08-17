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
});
