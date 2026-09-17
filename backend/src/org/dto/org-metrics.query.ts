import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayNotEmpty, IsInt, Matches } from 'class-validator';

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
  /** Узлы, по которым нужны метрики, через запятую: `?nodeIds=3,7,11`. */
  @Transform(asIntArray)
  @ArrayNotEmpty({ message: 'nodeIds не может быть пустым' })
  @ArrayMaxSize(MAX_METRIC_NODES)
  @IsInt({ each: true, message: 'nodeIds — это числа через запятую' })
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

/** Задачи одного человека на должности. */
export interface OrgHolderMetrics {
  accountId: number;
  done: number;
  total: number;
}

/** Метрики одной должности: по каждому, кто на ней стоит, и всего поддерева. */
export interface OrgNodeMetrics {
  positionId: number;
  /** Задачи каждого держателя этой должности; вакансия — пустой список. */
  holders: OrgHolderMetrics[];
  /** Держатели плюс все должности под ними на любой глубине. */
  subtree: { done: number; total: number };
}
