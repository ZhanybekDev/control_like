import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { OrgHolderMetrics, OrgNodeMetrics } from './dto/org-metrics.query';
import { OrgPosition } from './entities/org-position.entity';
import { monthRange } from './month-range';
import { SUBTREE_TASK_METRICS_SQL, TASK_STATUS_ACCEPTED } from './org.sql';

interface MetricsRow {
  positionId: number;
  subtreeTotal: number;
  subtreeDone: number;
  holders: OrgHolderMetrics[];
}

/**
 * Метрики задач по узлам оргструктуры — по должностям и их поддеревьям.
 *
 * Отдельная служба, а не метод `OrgService`: дерево открыто любому сотруднику,
 * метрики закрыты правом `org.view`. Держать их в одном классе значило бы
 * однажды позвать не тот метод не из того контроллера.
 *
 * Считает ЗАДАЧИ, а не КПД. Задача принадлежит тому, кому она выдана
 * (`assigneeId`), и закрытой считается со статусом «Принято» — тем же, по
 * которому её считает раздел КПД. «Выполнено» ставит себе сам исполнитель, и
 * засчитывать его значило бы мерить работу отдела его собственным словом.
 */
@Injectable()
export class OrgMetricsService {
  constructor(
    @InjectRepository(OrgPosition)
    private readonly positions: Repository<OrgPosition>,
  ) {}

  /**
   * Метрики запрошенных узлов за месяц — одним запросом на весь экран.
   *
   * Узел, у которого за месяц не было ни одной задачи, приходит нулями, а не
   * пропускается: интерфейсу нужно отличить «ноль из нуля» от «метрики не
   * приехали», и решать это подстановкой на клиенте нельзя.
   */
  async forNodes(
    nodeIds: readonly number[],
    month: string,
  ): Promise<OrgNodeMetrics[]> {
    if (nodeIds.length === 0) return [];
    const { start, end } = monthRange(month);

    const rows = await this.positions.query<MetricsRow[]>(
      SUBTREE_TASK_METRICS_SQL,
      [[...nodeIds], start, end, TASK_STATUS_ACCEPTED],
    );

    const byId = new Map(rows.map((row) => [Number(row.positionId), row]));

    return nodeIds.map((id) => {
      const row = byId.get(id);
      return {
        positionId: id,
        holders: (row?.holders ?? []).map((holder) => ({
          accountId: Number(holder.accountId),
          done: Number(holder.done),
          total: Number(holder.total),
        })),
        subtree: {
          done: row?.subtreeDone ?? 0,
          total: row?.subtreeTotal ?? 0,
        },
      };
    });
  }
}
