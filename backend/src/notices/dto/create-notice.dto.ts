import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  ValidateIf,
} from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/**
 * Новое обязательное уведомление: заголовок, текст и/или ссылка, должности
 * получателей. Пустые текст и ссылка разом — отказ сервиса: показывать нечего.
 */
export class CreateNoticeDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Заголовок обязателен' })
  @MaxLength(200)
  title: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(5000)
  body?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && value.trim() === '' ? null : trim({ value }),
  )
  @ValidateIf((_, value) => value !== null)
  @IsUrl(
    { protocols: ['http', 'https'], require_protocol: true },
    { message: 'Ссылка должна начинаться с http:// или https://' },
  )
  @MaxLength(2000)
  linkUrl?: string | null;

  @IsArray()
  @ArrayMinSize(1, { message: 'Выберите хотя бы одну должность' })
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  positions: string[];
}
