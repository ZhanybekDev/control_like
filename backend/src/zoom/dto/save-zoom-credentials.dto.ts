import { IsString, Length } from 'class-validator';
import { TrimmedString } from '../../common/validation';

/**
 * Три значения со страницы приложения Server-to-Server OAuth в Zoom
 * Marketplace. Границы длины отсекают пустую и случайную вставку, точный
 * формат Zoom не угадываем.
 */
export class SaveZoomCredentialsDto {
  @TrimmedString()
  @IsString()
  @Length(5, 200)
  accountId: string;

  @TrimmedString()
  @IsString()
  @Length(5, 200)
  clientId: string;

  @TrimmedString()
  @IsString()
  @Length(10, 500)
  clientSecret: string;
}
