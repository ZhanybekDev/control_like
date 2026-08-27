import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

// Верхняя граница — защита от вставки книги в поле, а не редакторское правило.
const MAX_REPORT_LENGTH = 20_000;

export class SaveOwnReportDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'День указывается как ГГГГ-ММ-ДД, например 2026-08-27.',
  })
  day: string;

  /** Обычный текст — путь для случаев без форматирования. */
  @IsOptional()
  @IsString()
  @MaxLength(MAX_REPORT_LENGTH)
  report?: string;

  /**
   * Документ редактора. Длина меряется по тексту внутри него, а не по объёму
   * разметки, поэтому проверять её валидатором здесь нечем — этим занят сервис.
   */
  @IsOptional()
  doc?: unknown;
}
