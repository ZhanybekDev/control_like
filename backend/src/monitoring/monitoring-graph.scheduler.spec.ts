import { ConflictException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { InstagramGraphTokenService } from '../instagram-graph/instagram-graph-token.service';
import { InstagramGraphRateLimitException } from '../instagram-graph/instagram-graph.errors';
import { MonitoringGraphScheduler } from './monitoring-graph.scheduler';
import { MonitoringGraphService } from './monitoring-graph.service';

describe('MonitoringGraphScheduler', () => {
  let scheduler: MonitoringGraphScheduler;
  const graph = { pollRecent: jest.fn() };
  const tokens = { getStatus: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    tokens.getStatus.mockReturnValue({ configured: true });
    graph.pollRecent.mockResolvedValue({
      imported: 0,
      skipped: 25,
      seen: 25,
      failed: 0,
    });
    const module = await Test.createTestingModule({
      providers: [
        MonitoringGraphScheduler,
        { provide: MonitoringGraphService, useValue: graph },
        { provide: InstagramGraphTokenService, useValue: tokens },
      ],
    }).compile();
    scheduler = module.get(MonitoringGraphScheduler);
  });

  // Пока токен не вставлен, тик молчит: ни запросов, ни ошибки в статусе.
  it('should_skip_the_tick_without_a_token', async () => {
    tokens.getStatus.mockReturnValue({ configured: false });

    await expect(scheduler.poll()).resolves.toBeUndefined();
    expect(graph.pollRecent).not.toHaveBeenCalled();
  });

  it('should_run_the_shared_poll', async () => {
    await scheduler.poll();
    expect(graph.pollRecent).toHaveBeenCalledTimes(1);
  });

  it('should_treat_a_running_manual_sync_as_a_skip', async () => {
    const error = jest.spyOn(scheduler['logger'], 'error');
    graph.pollRecent.mockRejectedValue(
      new ConflictException('Синхронизация уже идёт'),
    );

    await expect(scheduler.poll()).resolves.toBeUndefined();
    expect(error).not.toHaveBeenCalled();
  });

  // Необработанное отклонение из крона уронило бы весь процесс.
  it('should_never_let_an_aborted_run_escape_the_tick', async () => {
    const error = jest
      .spyOn(scheduler['logger'], 'error')
      .mockImplementation(() => undefined);
    graph.pollRecent.mockRejectedValue(
      new InstagramGraphRateLimitException('limit'),
    );

    await expect(scheduler.poll()).resolves.toBeUndefined();
    expect(error).toHaveBeenCalled();
  });
});
