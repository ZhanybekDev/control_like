import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Account } from '../accounts/entities/account.entity';
import { OrgMetricsService } from './org-metrics.service';
import { TASK_STATUS_ACCEPTED } from './org.sql';

describe('OrgMetricsService', () => {
  let service: OrgMetricsService;
  const accounts = { query: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrgMetricsService,
        { provide: getRepositoryToken(Account), useValue: accounts },
      ],
    }).compile();
    service = module.get(OrgMetricsService);
  });

  it('should_ask_the_database_once_for_every_node_on_screen', async () => {
    accounts.query.mockResolvedValue([]);

    await service.forNodes([1, 2, 3], '2026-09');

    expect(accounts.query).toHaveBeenCalledTimes(1);
    const [, parameters] = accounts.query.mock.calls[0] as [string, unknown[]];
    expect(parameters[0]).toEqual([1, 2, 3]);
    expect(parameters[3]).toBe(TASK_STATUS_ACCEPTED);
  });

  // Узел без единой задачи обязан прийти нулями, а не пропасть: пропуск клиент
  // не отличил бы от «метрики не приехали», и подставлять их там нельзя.
  it('should_return_zeroes_for_a_node_the_query_said_nothing_about', async () => {
    accounts.query.mockResolvedValue([
      {
        accountId: 1,
        ownTotal: 2,
        ownDone: 1,
        subtreeTotal: 5,
        subtreeDone: 2,
      },
    ]);

    const rows = await service.forNodes([1, 7], '2026-09');

    expect(rows).toEqual([
      {
        accountId: 1,
        own: { done: 1, total: 2 },
        subtree: { done: 2, total: 5 },
      },
      {
        accountId: 7,
        own: { done: 0, total: 0 },
        subtree: { done: 0, total: 0 },
      },
    ]);
  });

  it('should_keep_the_order_the_caller_asked_for', async () => {
    accounts.query.mockResolvedValue([
      {
        accountId: 3,
        ownTotal: 0,
        ownDone: 0,
        subtreeTotal: 0,
        subtreeDone: 0,
      },
      {
        accountId: 1,
        ownTotal: 0,
        ownDone: 0,
        subtreeTotal: 0,
        subtreeDone: 0,
      },
    ]);

    const rows = await service.forNodes([1, 3], '2026-09');

    expect(rows.map((row) => row.accountId)).toEqual([1, 3]);
  });

  it('should_not_touch_the_database_for_an_empty_request', async () => {
    await expect(service.forNodes([], '2026-09')).resolves.toEqual([]);
    expect(accounts.query).not.toHaveBeenCalled();
  });
});
