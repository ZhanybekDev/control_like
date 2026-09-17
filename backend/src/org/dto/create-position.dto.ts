import { Transform } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/**
 * Новая должность — вакантная, ради структуры.
 *
 * Занятые должности заводить не нужно: они появляются сами, когда кому-то
 * проставили должность в карточке. Этот маршрут — для мест, на которых пока
 * никого: «Начальник ПССИ», под которого уже надо подвесить специалистов.
 *
 * Название и подразделение — те же значения, что в справочнике карточки:
 * стоит завести должность с другим написанием, и человек с тем же названием
 * в карточке окажется на другой, соседней.
 */
export class CreatePositionDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Название должности обязательно' })
  @MaxLength(200)
  title: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Подразделение обязательно' })
  @MaxLength(200)
  pssiName: string;

  /** Кому подчиняется; без него или с `null` — корень. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: 'parentId — число или null' })
  @Min(1)
  parentId?: number | null;
}
