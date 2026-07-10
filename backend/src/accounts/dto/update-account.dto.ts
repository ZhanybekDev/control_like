import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  KYRGYZSTAN_PHONE_REGEX,
  PHONE_FORMAT_MESSAGE,
  normalizePhone,
} from '../../common/phone.constants';
import {
  TELEGRAM_USERNAME_REGEX,
  TELEGRAM_FORMAT_MESSAGE,
  normalizeTelegramUsername,
} from '../../common/telegram.constants';

const INSTAGRAM_USERNAME = /^[a-zA-Z0-9._]{1,30}$/;

const normalizeUsername = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

// Empty after normalization → null (lets a client clear the login).
const normalizeTg = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') return value;
  const normalized = normalizeTelegramUsername(value);
  return normalized.length ? normalized : null;
};

export class UpdateAccountDto {
  @IsOptional()
  @Transform(normalizeUsername)
  @IsString()
  @Matches(INSTAGRAM_USERNAME, {
    message:
      'username must contain only letters, digits, dots or underscores (max 30 chars)',
  })
  username?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  fullName?: string;

  // null явно стирает ник; @IsOptional пропускает null мимо @Matches.
  @IsOptional()
  @Transform(normalizeTg)
  @IsString()
  @Matches(TELEGRAM_USERNAME_REGEX, { message: TELEGRAM_FORMAT_MESSAGE })
  telegramUsername?: string | null;

  @IsOptional()
  @Transform(normalizePhone)
  @IsString()
  @Matches(KYRGYZSTAN_PHONE_REGEX, { message: PHONE_FORMAT_MESSAGE })
  phone?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
