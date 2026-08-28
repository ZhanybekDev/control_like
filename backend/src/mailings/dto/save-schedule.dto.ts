import { IsString, MaxLength } from 'class-validator';

export class SaveScheduleDto {
  /** `ЧЧ:ММ` либо пустая строка — «вернуть исходное». Формат проверяет сервис. */
  @IsString()
  @MaxLength(5)
  sendAt: string;
}
