import { IsDefined, IsInt, Min, ValidateIf } from 'class-validator';

/**
 * Смена вышестоящей должности.
 *
 * `null` здесь — не пропуск поля, а команда: «сделать корнем, вышестоящей
 * нет». Поэтому `@IsDefined` — отсутствие ключа отвергается, а явный `null`
 * проходит. Без этого различия отвязать должность было бы нечем.
 */
export class SetParentDto {
  @IsDefined({
    message: 'parentId обязателен; null снимает вышестоящую должность',
  })
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: 'parentId — число или null' })
  @Min(1)
  parentId: number | null;
}
