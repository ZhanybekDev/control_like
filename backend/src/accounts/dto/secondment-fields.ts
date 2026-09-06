import { Transform } from 'class-transformer';
import { IsOptional, IsString, Matches, ValidateIf } from 'class-validator';
import {
  ISO_DATE_FORMAT_MESSAGE,
  ISO_DATE_REGEX,
  normalizeIsoDate,
} from '../../common/iso-date.constants';

/**
 * Поля командировки, общие для карточки сотрудника и своего профиля.
 *
 * Здесь проверяется только форма каждого поля. Согласованность их между собой
 * (место без даты, возврат раньше отъезда, командировка в своё же
 * подразделение) проверяет `secondmentProblem` в сервисе: частичный `PATCH`
 * присылает по одному полю, и судить о нём можно лишь вместе с тем, что уже
 * лежит в базе.
 *
 * `null` — не пропуск, а команда: им командировку снимают.
 */
export class SecondmentFieldsDto {
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  secondedTo?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Transform(normalizeIsoDate)
  @IsString()
  @Matches(ISO_DATE_REGEX, { message: ISO_DATE_FORMAT_MESSAGE })
  secondedFrom?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Transform(normalizeIsoDate)
  @IsString()
  @Matches(ISO_DATE_REGEX, { message: ISO_DATE_FORMAT_MESSAGE })
  secondedUntil?: string | null;
}
