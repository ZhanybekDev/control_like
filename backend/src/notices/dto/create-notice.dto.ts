import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  ValidateIf,
} from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const emptyToNull = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' && value.trim() === '' ? null : trim({ value });

/**
 * Новое обязательное уведомление: заголовок, текст и/или ссылка, получатели
 * — должности и/или сотрудники поимённо. Пустые текст и ссылка разом — отказ сервиса: показывать нечего.
 */
export class CreateNoticeDto {
  /** `zoom` — Zoom-встреча: `linkUrl` — ссылка на встречу, текст необязателен. */
  @IsOptional()
  @IsIn(['regular', 'zoom'])
  kind?: 'regular' | 'zoom';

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

  /** Кыргызский вариант; пустая строка — без перевода. */
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(200)
  titleKy?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(5000)
  bodyKy?: string | null;

  /** Показать получателю состав его ПССИ и спросить, верен ли он. */
  @IsOptional()
  @IsBoolean()
  pssiRoster?: boolean;

  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, value) => value !== null)
  @IsUrl(
    { protocols: ['http', 'https'], require_protocol: true },
    { message: 'Ссылка должна начинаться с http:// или https://' },
  )
  @MaxLength(2000)
  linkUrl?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  positions?: string[];

  /** Сотрудники поимённо. Нужны должности или сотрудники — хотя бы что-то. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsInt({ each: true })
  accountIds?: number[];
}
