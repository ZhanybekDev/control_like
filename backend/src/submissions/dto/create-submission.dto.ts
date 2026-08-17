import { Transform } from 'class-transformer';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { INSTAGRAM_USERNAME_REGEX } from '../../common/instagram.constants';
import {
  KYRGYZSTAN_PHONE_REGEX,
  PHONE_FORMAT_MESSAGE,
  normalizePhone,
} from '../../common/phone.constants';
import { normalizePin } from '../../common/pin.constants';
import { IsPinWithBirthDate } from '../../common/pin.validator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const normalizeUsername = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class CreateSubmissionDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  fullName: string;

  @Transform(normalizePhone)
  @IsString()
  @Matches(KYRGYZSTAN_PHONE_REGEX, { message: PHONE_FORMAT_MESSAGE })
  whatsapp: string;

  // Unit name ("Название ПССИ") — required.
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  pssiName: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  position: string;

  // Personal ID number ("ПИН") — 14 digits that also carry the date of birth in
  // digits 2-9, which is why the form has no separate date field: the server
  // derives it (see `birthDateFromPin`) rather than trusting a second input.
  @Transform(normalizePin)
  @IsString()
  @IsPinWithBirthDate()
  pin: string;

  @Transform(normalizeUsername)
  @IsString()
  @Matches(INSTAGRAM_USERNAME_REGEX, {
    message:
      'instagramUsername must contain only letters, digits, dots or underscores (max 30 chars)',
  })
  instagramUsername: string;
}
