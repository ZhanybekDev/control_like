import { Transform } from 'class-transformer';
import { SecondmentFieldsDto } from './secondment-fields';
import {
  IsBoolean,
  IsInt,
  Min,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { INSTAGRAM_USERNAME_REGEX } from '../../common/instagram.constants';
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
import { normalizePin } from '../../common/pin.constants';
import { IsPinWithBirthDate } from '../../common/pin.validator';
import {
  BIRTH_DATE_REGEX,
  BIRTH_DATE_FORMAT_MESSAGE,
  normalizeBirthDate,
} from '../../common/birth-date.constants';

const normalizeUsername = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

// Empty after normalization → null (lets a client clear the login).
const normalizeTg = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') return value;
  const normalized = normalizeTelegramUsername(value);
  return normalized.length ? normalized : null;
};

export class CreateAccountDto extends SecondmentFieldsDto {
  @Transform(normalizeUsername)
  @IsString()
  @Matches(INSTAGRAM_USERNAME_REGEX, {
    message:
      'username must contain only letters, digits, dots or underscores (max 30 chars)',
  })
  username: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  fullName?: string;

  // Unit name ("Название ПССИ"). Optional at the API boundary — the bot's /add
  // and submission approval create accounts without it and fall back to the
  // central-office default; the web form requires it.
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(255)
  pssiName?: string;

  // Job title ("Должность"). Optional — the bot's /add and legacy accounts have none.
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(255)
  position?: string;

  // Personal ID number ("ПИН") — 14 digits when provided.
  @IsOptional()
  @Transform(normalizePin)
  @IsString()
  @IsPinWithBirthDate()
  pin?: string;

  // Date of birth ("Дата рождения") — ISO YYYY-MM-DD when provided.
  @IsOptional()
  @Transform(normalizeBirthDate)
  @IsString()
  @Matches(BIRTH_DATE_REGEX, { message: BIRTH_DATE_FORMAT_MESSAGE })
  birthDate?: string;

  @IsOptional()
  @Transform(normalizeTg)
  @IsString()
  @Matches(TELEGRAM_USERNAME_REGEX, { message: TELEGRAM_FORMAT_MESSAGE })
  telegramUsername?: string;

  @Transform(normalizePhone)
  @IsString()
  @Matches(KYRGYZSTAN_PHONE_REGEX, { message: PHONE_FORMAT_MESSAGE })
  phone: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsBoolean()
  isContractor?: boolean;

  // Кабинет, где сидит сотрудник; null — снять с кабинета (и с чата).
  @IsOptional()
  @IsInt()
  @Min(1)
  cabinetId?: number | null;
}
