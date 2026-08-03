import { Transform } from 'class-transformer';
import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  BIRTH_DATE_FORMAT_MESSAGE,
  BIRTH_DATE_REGEX,
} from '../../common/birth-date.constants';
import {
  PIN_FORMAT_MESSAGE,
  PIN_REGEX,
  normalizePin,
} from '../../common/pin.constants';
import {
  TELEGRAM_FORMAT_MESSAGE,
  TELEGRAM_USERNAME_REGEX,
  normalizeTelegramUsername,
} from '../../common/telegram.constants';

// Минимальная длина пароля — та же, что проверяет форма смены пароля.
const MIN_PASSWORD_LENGTH = 6;

// Тот же предел, что у полей профиля в UpdateMyProfileDto.
const MAX_TEXT_LENGTH = 255;

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

// Тот же приём, что в create/update аккаунта: '@' срезается, пустое — null.
const normalizeTg = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') return value;
  const normalized = normalizeTelegramUsername(value);
  return normalized.length ? normalized : null;
};

// Мастер первого входа. Поля независимы: ПИН спрашивается, когда его нет, а
// пароль — когда он ещё временный, и эти условия совпадают не всегда. Что
// прислали пустым — то и не меняется; полностью пустой запрос отвергает сервис.
export class CompleteSetupDto {
  @IsOptional()
  @Transform(normalizePin)
  @IsString()
  @Matches(PIN_REGEX, { message: PIN_FORMAT_MESSAGE })
  pin?: string;

  @IsOptional()
  @IsString()
  @MinLength(MIN_PASSWORD_LENGTH)
  newPassword?: string;

  // Telegram-хэндл без '@' — нормализация та же, что у остальных форм.
  @IsOptional()
  @Transform(normalizeTg)
  @IsString()
  @Matches(TELEGRAM_USERNAME_REGEX, { message: TELEGRAM_FORMAT_MESSAGE })
  telegramUsername?: string;

  // Обычные поля профиля: мастер спрашивает только те, что пусты. Правила те же,
  // что на странице «Обо мне», — их же путём они и сохраняются.
  @IsOptional()
  @IsString()
  @MaxLength(MAX_TEXT_LENGTH)
  fullName?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(MAX_TEXT_LENGTH)
  position?: string;

  @IsOptional()
  @IsString()
  @Matches(BIRTH_DATE_REGEX, { message: BIRTH_DATE_FORMAT_MESSAGE })
  birthDate?: string;
}
