import { IsString, MaxLength } from 'class-validator';

// Предел Telegram на одно сообщение — 4096 символов.
const MAX_BODY = 4096;

export class SaveTemplateDto {
  /** Пустая строка означает «вернуть исходный текст». */
  @IsString()
  @MaxLength(MAX_BODY)
  body: string;
}
