import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, Min } from 'class-validator';

/**
 * Флаг из строки запроса.
 *
 * `?includeInactive=true` приезжает строкой, и `Boolean('false')` — это `true`.
 * Поэтому разбор явный, а всё, кроме `'true'`, читается как «нет»: молча
 * включить выключенных сотрудников из-за опечатки в параметре хуже, чем не
 * включить их.
 */
const asBoolean = ({ value }: { value: unknown }): boolean => value === 'true';

export class OrgChildrenQuery {
  /**
   * Чьих подчинённых отдать. Без параметра — корни дерева.
   *
   * Умолчания «корень такой-то» здесь быть не может: дерево бывает с несколькими
   * корнями, пока иерархия не заполнена целиком.
   */
  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : Number(value)))
  @IsInt({ message: 'parentId должен быть числом' })
  @Min(1)
  parentId?: number;

  /** Показывать ли выключенных сотрудников. По умолчанию — нет. */
  @IsOptional()
  @Transform(asBoolean)
  @IsBoolean()
  includeInactive?: boolean;
}

/** То же для выдачи всего дерева разом — параметр родителя там не нужен. */
export class OrgTreeQuery {
  @IsOptional()
  @Transform(asBoolean)
  @IsBoolean()
  includeInactive?: boolean;
}
