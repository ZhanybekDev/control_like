import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateInstagramCredentialsDto } from './update-credentials.dto';

// Mirrors main.ts so the DTO is exercised the way the running app does.
async function errorsFor(payload: object): Promise<string[]> {
  const dto = plainToInstance(UpdateInstagramCredentialsDto, payload);
  const errors = await validate(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return errors.map((error) => error.property);
}

describe('UpdateInstagramCredentialsDto', () => {
  it('should_accept_an_omitted_field', async () => {
    expect(await errorsFor({ username: 'ssi.gp.bot' })).toEqual([]);
  });

  it('should_accept_an_empty_string_as_a_clear', async () => {
    expect(await errorsFor({ password: '', totpSeed: '' })).toEqual([]);
  });

  it('should_reject_an_explicit_null_password', async () => {
    // @IsOptional() would let this through unvalidated and hand null to the
    // cipher — the defect fixed in 43b2ece, not repeated here.
    expect(await errorsFor({ password: null })).toEqual(['password']);
  });

  it('should_reject_an_explicit_null_username_or_seed', async () => {
    expect(await errorsFor({ username: null })).toEqual(['username']);
    expect(await errorsFor({ totpSeed: null })).toEqual(['totpSeed']);
  });

  it('should_reject_a_non_string_password', async () => {
    expect(await errorsFor({ password: 12345 })).toEqual(['password']);
  });

  it('should_accept_a_spaced_base32_seed', async () => {
    expect(await errorsFor({ totpSeed: 'JBSW Y3DP EHPK 3PXP' })).toEqual([]);
  });

  it('should_reject_a_seed_outside_the_base32_alphabet', async () => {
    // Caught at save time rather than mid-login, where it would look like a
    // rejected 2FA code.
    expect(await errorsFor({ totpSeed: 'not-base32!' })).toEqual(['totpSeed']);
  });

  it('should_reject_an_unknown_property', async () => {
    expect((await errorsFor({ sessionid: 'x' })).length).toBeGreaterThan(0);
  });
});
