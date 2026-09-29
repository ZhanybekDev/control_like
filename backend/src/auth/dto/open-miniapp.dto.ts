import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

// initData — строка параметров от Telegram: пользователь, время, подписи.
// Несколько сотен байт; запас — на длинные имена и новые поля.
const MAX_INIT_DATA = 4096;

export class OpenMiniAppDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_INIT_DATA)
  initData: string;
}
