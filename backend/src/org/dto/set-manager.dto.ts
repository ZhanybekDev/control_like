import { IsDefined, IsInt, Min, ValidateIf } from 'class-validator';

/**
 * Смена руководителя.
 *
 * `null` здесь — не пропуск поля, а команда: «сделать корнем, руководителя нет».
 * Поэтому `@IsDefined` — отсутствие ключа отвергается, а явный `null` проходит.
 * Без этого различия снять руководителя было бы нечем.
 */
export class SetManagerDto {
  @IsDefined({ message: 'managerId обязателен; null снимает руководителя' })
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: 'managerId — число или null' })
  @Min(1)
  managerId: number | null;
}
