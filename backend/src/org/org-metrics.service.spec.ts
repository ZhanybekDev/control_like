import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { OrgPosition } from './entities/org-position.entity';
import { OrgMetricsService } from './org-metrics.service';
import { TASK_STATUS_ACCEPTED } from './org.sql';

describe('OrgMetricsService', () => {
  let service: OrgMetricsService;
  const positions = { query: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrgMetricsService,
        { provide: getRepositoryToken(OrgPosition), useValue: positions },
      ],
    }).compile();
    service = module.get(OrgMetricsService);
  });

  it('should_ask_the_database_once_for_every_node_on_screen', async () => {
    positions.query.mockResolvedValue([]);

    await service.forNodes([1, 2, 3], '2026-09');

    expect(positions.query).toHaveBeenCalledTimes(1);
    const [, parameters] = positions.query.mock.calls[0] as [string, unknown[]];
    expect(parameters[0]).toEqual([1, 2, 3]);
    expect(parameters[3]).toBe(TASK_STATUS_ACCEPTED);
  });

  // Узел без единой задачи обязан прийти нулями, а не пропасть: пропуск клиент
  // не отличил бы от «метрики не приехали», и подставлять их там нельзя.
  it('should_return_zeroes_for_a_node_the_query_said_nothing_about', async () => {
    positions.query.mockResolvedValue([
      {
        positionId: 1,
        subtreeTotal: 5,
        subtreeDone: 2,
        // Как отдаёт драйвер: числа из JSON приходят числами, но Number()
        // на них — страховка от строк из count()::int в других драйверах.
        holders: [{ accountId: 10, done: 1, total: 2 }],
      },
    ]);

    const rows = await service.forNodes([1, 7], '2026-09');

    expect(rows).toEqual([
      {
        positionId: 1,
        holders: [{ accountId: 10, done: 1, total: 2 }],
        subtree: { done: 2, total: 5 },
      },
      {
        positionId: 7,
        holders: [],
        subtree: { done: 0, total: 0 },
      },
    ]);
  });

  it('should_keep_the_order_the_caller_asked_for', async () => {
    positions.query.mockResolvedValue([
      {
        positionId: 3,
        subtreeTotal: 0,
        subtreeDone: 0,
        holders: [],
      },
      {
        positionId: 1,
        subtreeTotal: 0,
        subtreeDone: 0,
        holders: [],
      },
    ]);

    const rows = await service.forNodes([1, 3], '2026-09');

    expect(rows.map((row) => row.positionId)).toEqual([1, 3]);
  });

  it('should_not_touch_the_database_for_an_empty_request', async () => {
    await expect(service.forNodes([], '2026-09')).resolves.toEqual([]);
    expect(positions.query).not.toHaveBeenCalled();
  });
});
