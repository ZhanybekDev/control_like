import { Transform } from 'class-transformer';
import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { INSTAGRAM_USERNAME_REGEX } from '../../common/instagram.constants';
import {
  KYRGYZSTAN_PHONE_REGEX,
  PHONE_FORMAT_MESSAGE,
  normalizePhone,
} from '../../common/phone.constants';
import {
  PIN_REGEX,
  PIN_FORMAT_MESSAGE,
  normalizePin,
} from '../../common/pin.constants';
import {
  BIRTH_DATE_REGEX,
  BIRTH_DATE_FORMAT_MESSAGE,
  normalizeBirthDate,
} from '../../common/birth-date.constants';
import {
  TELEGRAM_USERNAME_REGEX,
  TELEGRAM_FORMAT_MESSAGE,
  normalizeTelegramUsername,
} from '../../common/telegram.constants';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const normalizeUsername = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

// Empty after normalization → null (Telegram is optional at registration).
const normalizeTg = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') return value;
  const normalized = normalizeTelegramUsername(value);
  return normalized.length ? normalized : null;
};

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

  // Personal ID number ("ПИН") — 14 digits, required.
  @Transform(normalizePin)
  @IsString()
  @Matches(PIN_REGEX, { message: PIN_FORMAT_MESSAGE })
  pin: string;

  // Date of birth ("Дата рождения") — ISO YYYY-MM-DD, required.
  @Transform(normalizeBirthDate)
  @IsString()
  @Matches(BIRTH_DATE_REGEX, { message: BIRTH_DATE_FORMAT_MESSAGE })
  birthDate: string;

  // Telegram @username — optional.
  @IsOptional()
  @Transform(normalizeTg)
  @IsString()
  @Matches(TELEGRAM_USERNAME_REGEX, { message: TELEGRAM_FORMAT_MESSAGE })
  telegramUsername?: string;

  @Transform(normalizeUsername)
  @IsString()
  @Matches(INSTAGRAM_USERNAME_REGEX, {
    message:
      'instagramUsername must contain only letters, digits, dots or underscores (max 30 chars)',
  })
  instagramUsername: string;
}
