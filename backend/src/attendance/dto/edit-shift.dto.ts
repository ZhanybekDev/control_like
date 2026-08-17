import { Type } from 'class-transformer';
import { IsDate, IsOptional, IsString, ValidateIf } from 'class-validator';

/**
 * Правка смены администратором.
 *
 * `checkoutAt: null` означает «смена снова открыта» — это допустимый исход правки, если
 * ночной сценарий закрыл её ошибочно. Поэтому поле не «необязательное», а именно
 * принимающее null.
 */
export class EditShiftDto {
  @Type(() => Date)
  @IsDate({ message: 'Приход: ожидается дата и время.' })
  checkinAt: Date;

  @ValidateIf((_, value) => value !== null)
  @IsOptional()
  @Type(() => Date)
  @IsDate({ message: 'Уход: ожидается дата и время.' })
  checkoutAt: Date | null;

  // Длина проверяется в сервисе: правило одно и для сотрудника, и для админской правки,
  // и сообщение должно быть человеческим.
  @ValidateIf((_, value) => value !== null)
  @IsOptional()
  @IsString()
  report: string | null;
}
