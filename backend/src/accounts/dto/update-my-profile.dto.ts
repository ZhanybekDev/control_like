import { Transform } from 'class-transformer';
import { SecondmentFieldsDto } from './secondment-fields';
import {
  IsBoolean,
  IsIn,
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
import {
  LANGUAGE_MESSAGE,
  LANGUAGES,
  type Language,
} from '../../common/language.constants';
import { IsPinWithBirthDate } from '../../common/pin.validator';
import {
  BIRTH_DATE_REGEX,
  BIRTH_DATE_FORMAT_MESSAGE,
  normalizeBirthDate,
} from '../../common/birth-date.constants';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

// Fields a user may edit on their OWN profile (the about-me page). Deliberately a
// strict subset of UpdateAccountDto: no username / telegramUsername / isActive /
// role. Because the global ValidationPipe is `forbidNonWhitelisted`, a request
// carrying any other field is rejected (400) — this DTO is the security boundary.
export class UpdateMyProfileDto extends SecondmentFieldsDto {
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

  // Показывать ли Instagram-логин коллегам. Сам логин отсюда изменить нельзя —
  // только решение о его видимости.
  @IsOptional()
  @IsBoolean()
  showsInstagram?: boolean;

  // Язык интерфейса и сообщений бота. Меняется тем же запросом, что и профиль:
  // выбор в шапке сайта должен доезжать до бота, иначе он продолжит писать на
  // прежнем языке.
  @IsOptional()
  @IsIn(LANGUAGES, { message: LANGUAGE_MESSAGE })
  language?: Language;
}
