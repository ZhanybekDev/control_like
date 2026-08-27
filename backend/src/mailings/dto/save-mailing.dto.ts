import {
  ArrayUnique,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

const MAX_TITLE = 120;
// Предел Telegram на одно сообщение — 4096 символов. Резать текст молча нельзя,
// поэтому отказ приходит на сохранении, пока автор ещё в форме.
const MAX_BODY = 4096;

export class SaveMailingDto {
  @IsString()
  @MaxLength(MAX_TITLE)
  title: string;

  @IsString()
  @MaxLength(MAX_BODY)
  body: string;

  @IsIn(['all', 'filtered'])
  audienceKind: 'all' | 'filtered';

  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  roleCodes: string[];

  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  subdivisions: string[];

  /**
   * Дата и время отправки ровно так, как их ввёл человек, либо `null` у черновика.
   *
   * Момент из них собирает бэкенд по зоне приложения: «19:00» значит 19:00 в
   * Бишкеке независимо от того, где стоит ноутбук автора. Присылай сюда уже
   * готовый момент — и уехавший в другую зону промахнулся бы на шесть часов.
   */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Дата отправки: ГГГГ-ММ-ДД' })
  scheduledDate: string | null;

  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'Время отправки: ЧЧ:ММ' })
  scheduledTime: string | null;
}
