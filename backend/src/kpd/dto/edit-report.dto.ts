import { IsOptional, IsString, MaxLength } from 'class-validator';

const MAX_REPORT_LENGTH = 20_000;

/**
 * Правка чужого КПД администратором. Дня здесь нет: день записи не меняется —
 * переносить отчёт в другое число значит переписывать историю, а не исправлять
 * опечатку.
 */
export class EditReportDto {
  @IsOptional()
  @IsString()
  @MaxLength(MAX_REPORT_LENGTH)
  report?: string;

  @IsOptional()
  doc?: unknown;
}
