import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsInt,
  IsIn,
  IsOptional,
  Matches,
  Max,
  Min,
} from 'class-validator';

/**
 * Предел `integer` в PostgreSQL.
 *
 * `@IsInt` его не знает: `Number.isInteger(1e20)` истинно, и такое число
 * доезжает до `::int` в запросе, где падает уже драйвер — клиент получает 500
 * вместо отказа. Границу поэтому держит валидатор, на входе.
 */
export const MAX_DB_INT = 2_147_483_647;

/** Тот же формат периода, что у взносов и у сводки КПД: 'ГГГГ-ММ'. */
export const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * Сколько узлов можно спросить за раз.
 *
 * Не защита от нагрузки, а защита от бессмыслицы: на экране одновременно видно
 * десятки узлов, а не тысячи. Предел назван явно, чтобы запрос со склеенным
 * мусором в параметре отвечал понятной ошибкой, а не разворачивал поддеревья
 * всей организации.
 */
export const MAX_METRIC_NODES = 200;

const asIntArray = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') return value;
  return value
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .map(Number);
};

export class OrgMetricsQuery {
  @IsOptional()
  @IsIn(['true', 'false'])
  includeSecondments?: string;

  /** Узлы, по которым нужны метрики, через запятую: `?nodeIds=3,7,11`. */
  @Transform(asIntArray)
  @ArrayNotEmpty({ message: 'nodeIds не может быть пустым' })
  @ArrayMaxSize(MAX_METRIC_NODES)
  @IsInt({ each: true, message: 'nodeIds — это числа через запятую' })
  @Min(1, { each: true })
  @Max(MAX_DB_INT, { each: true })
  nodeIds: number[];

  /**
   * Месяц обязателен и умолчания не имеет.
   *
   * Подставить текущий значило бы отдать цифры не за тот период человеку,
   * который листал прошлый месяц и перезагрузил страницу.
   */
  @Matches(MONTH_PATTERN, { message: 'month должен быть в формате ГГГГ-ММ' })
  month: string;
}

/** Пара «сделано / всего». */
export interface TaskCount {
  done: number;
  total: number;
}

/** Метрики одной должности: свои и всего поддерева. */
export interface OrgNodeMetrics {
  positionId: number;
  /** Задачи того, кто стоит на этой должности; у вакансии — нули. */
  own: TaskCount;
  /** Держатель плюс все должности под ним на любой глубине. */
  subtree: TaskCount;
}
