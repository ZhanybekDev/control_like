import { IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { MIN_REPORT_LENGTH } from '../attendance.constants';

// Верхняя граница — защита от вставки книги в поле, а не редакторское правило.
const MAX_REPORT_LENGTH = 20_000;

export class SaveOwnReportDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'День указывается как ГГГГ-ММ-ДД, например 2026-08-27.',
  })
  day: string;

  @IsString()
  @MinLength(MIN_REPORT_LENGTH)
  @MaxLength(MAX_REPORT_LENGTH)
  report: string;
}
