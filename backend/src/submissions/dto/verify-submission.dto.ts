import { Transform } from 'class-transformer';
import { IsString, Matches } from 'class-validator';
import { INSTAGRAM_USERNAME_REGEX } from '../../common/instagram.constants';

const normalizeUsername = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

// Verification reads the bio, so the applicant only identifies their login —
// no code is typed in (the code lives in their Instagram bio).
export class VerifySubmissionDto {
  @Transform(normalizeUsername)
  @IsString()
  @Matches(INSTAGRAM_USERNAME_REGEX, {
    message:
      'instagramUsername must contain only letters, digits, dots or underscores (max 30 chars)',
  })
  instagramUsername: string;
}
