import { Test } from '@nestjs/testing';
import { CustomMailingScheduler } from './custom-mailing.scheduler';
import { CustomMailingService } from './custom-mailing.service';

describe('CustomMailingScheduler', () => {
  let scheduler: CustomMailingScheduler;
  let mailings: { dispatchDue: jest.Mock };

  beforeEach(async () => {
    mailings = { dispatchDue: jest.fn().mockResolvedValue(0) };
    const module = await Test.createTestingModule({
      providers: [
        CustomMailingScheduler,
        { provide: CustomMailingService, useValue: mailings },
      ],
    }).compile();
    scheduler = module.get(CustomMailingScheduler);
  });

  it('разбирает очередь на каждом тике', async () => {
    mailings.dispatchDue.mockResolvedValue(2);

    await expect(scheduler.dispatchDue()).resolves.toBe(2);
  });

  /**
   * Отклонённое обещание из крона никто не ждёт, а необработанное отклонение в
   * Node валит процесс целиком. Упал бы не модуль рассылок — упало бы всё
   * приложение: учёт дня, контракты, вход.
   */
  it('отказ базы не выпускает исключение из тика', async () => {
    mailings.dispatchDue.mockRejectedValue(new Error('соединение потеряно'));

    await expect(scheduler.dispatchDue()).resolves.toBe(0);
  });
});
