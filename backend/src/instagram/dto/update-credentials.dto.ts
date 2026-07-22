import { IsString, Matches, MaxLength } from 'class-validator';
import { WhenPresent } from '../../common/validation';

const MAX = 512;

// Base32 alphabet plus padding and spacing — authenticator apps hand the seed
// out in groups of four. An empty string is allowed because that is how a seed
// is cleared.
const BASE32 = /^[A-Za-z2-7=\s]*$/;

/**
 * Every field is optional in the "may be omitted" sense only.
 *
 * `@IsOptional()` is deliberately not used: it skips validation for an explicit
 * `null` as well as for an absent field, so `{"password": null}` would reach the
 * service — which tells present from absent by `!== undefined` — and be handed
 * to the cipher as a non-string. `WhenPresent()` keeps the field optional while
 * still validating anything actually sent.
 *
 * Clearing a field is `''`, never `null`.
 */
export class UpdateInstagramCredentialsDto {
  @WhenPresent()
  @IsString()
  @MaxLength(MAX)
  username?: string;

  @WhenPresent()
  @IsString()
  @MaxLength(MAX)
  password?: string;

  @WhenPresent()
  @IsString()
  @MaxLength(MAX)
  @Matches(BASE32)
  totpSeed?: string;
}
