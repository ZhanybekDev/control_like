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
import {
  KYRGYZSTAN_PHONE_REGEX,
  PHONE_FORMAT_MESSAGE,
  normalizePhone,
} from '../../common/phone.constants';
import { normalizePin } from '../../common/pin.constants';
import { IsPinWithBirthDate } from '../../common/pin.validator';
import {
  BIRTH_DATE_REGEX,
  BIRTH_DATE_FORMAT_MESSAGE,
  normalizeBirthDate,
} from '../../common/birth-date.constants';

const INSTAGRAM_USERNAME = /^[a-zA-Z0-9._]{1,30}$/;

const normalizeUsername = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

// Empty after normalization → null (lets a client clear the login).
export class UpdateAccountDto extends SecondmentFieldsDto {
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

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(255)
  pssiName?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(255)
  position?: string;

  @IsOptional()
  @Transform(normalizePin)
  @IsString()
  @IsPinWithBirthDate()
  pin?: string;

  @IsOptional()
  @Transform(normalizeBirthDate)
  @IsString()
  @Matches(BIRTH_DATE_REGEX, { message: BIRTH_DATE_FORMAT_MESSAGE })
  birthDate?: string;

  @IsOptional()
  @Transform(normalizePhone)
  @IsString()
  @Matches(KYRGYZSTAN_PHONE_REGEX, { message: PHONE_FORMAT_MESSAGE })
  phone?: string;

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
