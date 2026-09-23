import { Transform } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { MAX_DB_INT } from './org-metrics.query';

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
  @Max(MAX_DB_INT)
  parentId?: number;
}
