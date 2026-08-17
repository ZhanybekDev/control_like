// Decorator metadata is normally installed by @nestjs/core at bootstrap; this
// spec exercises the DTOs in isolation, so it loads the polyfill itself.
import 'reflect-metadata';
import { plainToInstance, type ClassConstructor } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CompleteSetupDto } from '../auth/dto/complete-setup.dto';
import { CreateAccountDto } from '../accounts/dto/create-account.dto';
import { UpdateAccountDto } from '../accounts/dto/update-account.dto';
import { UpdateMyProfileDto } from '../accounts/dto/update-my-profile.dto';
import { CreateSubmissionDto } from '../submissions/dto/create-submission.dto';

// Every way a ПИН can enter the system. Registration, the first-login wizard and
// both admin forms must agree on what a ПИН is — a rule that holds in one form
// and not another is how an employee ends up with a ПИН they cannot log in with.
const DTOS = [
  ['CreateSubmissionDto', CreateSubmissionDto],
  ['CompleteSetupDto', CompleteSetupDto],
  ['CreateAccountDto', CreateAccountDto],
  ['UpdateAccountDto', UpdateAccountDto],
  ['UpdateMyProfileDto', UpdateMyProfileDto],
] as const;

// Only the ПИН is under test; other required fields of a DTO error separately.
const pinMessages = (dto: ClassConstructor<object>, pin: string): string[] =>
  validateSync(plainToInstance(dto, { pin }))
    .filter((error) => error.property === 'pin')
    .flatMap((error) => Object.values(error.constraints ?? {}));

describe.each(DTOS)('%s pin', (_name, dto) => {
  it('should_accept_a_pin_that_decodes_to_a_birth_date', () => {
    expect(pinMessages(dto, '20910200300383')).toHaveLength(0);
  });

  it.each([
    ['2091020030038', '14 digits'],
    ['30910200300383', '1 or 2'],
    ['12345678901234', 'DDMMYYYY'],
  ])('should_reject_%s_naming_the_broken_part', (pin, expected) => {
    expect(pinMessages(dto, pin).join(' ')).toContain(expected);
  });
});
