import { Transform } from 'class-transformer';
import { IsOptional, IsString, Matches, MinLength } from 'class-validator';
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
}
