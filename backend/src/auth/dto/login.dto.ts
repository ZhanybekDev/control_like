import { Transform } from 'class-transformer';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';
import {
  KYRGYZSTAN_PHONE_REGEX,
  PHONE_FORMAT_MESSAGE,
  normalizePhone,
} from '../../common/phone.constants';

// Вход — номер телефона и пароль. Номер приходит в том виде, в каком его
// показывает маска («+996 (509) 31-13-22»), и приводится к хранимому
// «+996509311322» до проверки.
export class LoginDto {
  @Transform(normalizePhone)
  @IsString()
  @Matches(KYRGYZSTAN_PHONE_REGEX, { message: PHONE_FORMAT_MESSAGE })
  phone: string;

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password: string;
}
