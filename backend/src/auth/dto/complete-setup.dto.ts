import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { normalizeBirthDate } from '../../common/birth-date.constants';
import { IsBirthDate } from '../../common/birth-date.validator';

// Минимальная длина пароля — та же, что проверяет форма смены пароля.
const MIN_PASSWORD_LENGTH = 6;

// Тот же предел, что у полей профиля в UpdateMyProfileDto.
const MAX_TEXT_LENGTH = 255;

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

// Мастер первого входа. Поля независимы: пароль спрашивается, когда он ещё
// временный, а поля профиля — когда они пусты, и эти условия совпадают не
// всегда. Чего не прислали — то и не меняется; полностью пустой запрос
// отвергает сервис.
export class CompleteSetupDto {
  @IsOptional()
  @IsString()
  @MinLength(MIN_PASSWORD_LENGTH)
  newPassword?: string;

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
  @Transform(normalizeBirthDate)
  @IsString()
  @IsBirthDate()
  birthDate?: string;
}
