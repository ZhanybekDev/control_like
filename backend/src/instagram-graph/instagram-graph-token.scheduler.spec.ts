import { Test } from '@nestjs/testing';
import { InstagramGraphRequestError } from './instagram-graph.errors';
import { InstagramGraphTokenScheduler } from './instagram-graph-token.scheduler';
import { InstagramGraphTokenService } from './instagram-graph-token.service';

describe('InstagramGraphTokenScheduler', () => {
  let scheduler: InstagramGraphTokenScheduler;
  const tokens = { refreshIfDue: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        InstagramGraphTokenScheduler,
        { provide: InstagramGraphTokenService, useValue: tokens },
      ],
    }).compile();
    scheduler = module.get(InstagramGraphTokenScheduler);
  });

  it('should_refresh_a_due_token_on_the_tick', async () => {
    tokens.refreshIfDue.mockResolvedValue('refreshed');

    await expect(scheduler.refreshToken()).resolves.toBe('refreshed');
  });

  it('should_skip_quietly_when_nothing_is_due', async () => {
    tokens.refreshIfDue.mockResolvedValue('not-due');

    await expect(scheduler.refreshToken()).resolves.toBe('not-due');
  });

  // Ошибку в статус уже записал сервис — внутри очереди с сохранением токена;
  // тику остаётся лог и гарантия, что процесс не упадёт.
  it('should_log_a_refresh_failure_without_throwing', async () => {
    const error = jest
      .spyOn(scheduler['logger'], 'error')
      .mockImplementation(() => undefined);
    tokens.refreshIfDue.mockRejectedValue(
      new InstagramGraphRequestError('refresh refused'),
    );

    await expect(scheduler.refreshToken()).resolves.toBeNull();
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('refresh refused'),
    );
  });
});
