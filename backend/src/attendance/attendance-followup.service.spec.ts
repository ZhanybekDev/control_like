import { Test } from '@nestjs/testing';
import type { Account } from '../accounts/entities/account.entity';
import { AttendanceFollowupService } from './attendance-followup.service';
import { AttendanceService } from './attendance.service';
import type { Shift } from './entities/shift.entity';

describe('AttendanceFollowupService', () => {
  let followup: AttendanceFollowupService;
  let attendance: {
    findAccountByTelegramId: jest.Mock;
    findShiftAwaitingReport: jest.Mock;
    appendReport: jest.Mock;
  };

  const account = { id: 7 } as Account;
  const shift = { id: 42 } as Shift;

  beforeEach(async () => {
    attendance = {
      findAccountByTelegramId: jest.fn().mockResolvedValue(account),
      findShiftAwaitingReport: jest.fn().mockResolvedValue(shift),
      appendReport: jest.fn().mockResolvedValue(shift),
    };

    const module = await Test.createTestingModule({
      providers: [
        AttendanceFollowupService,
        { provide: AttendanceService, useValue: attendance },
      ],
    }).compile();

    followup = module.get(AttendanceFollowupService);
  });

  it('дописывает ответ в незавершённый день', async () => {
    const result = await followup.handleText(
      555,
      '  Ушёл в 19:40, закрыл отчётность.  ',
    );

    expect(result.handled).toBe(true);
    expect(result.reply).toContain('Записал');
    expect(attendance.appendReport).toHaveBeenCalledWith(
      42,
      'Ушёл в 19:40, закрыл отчётность.',
    );
  });

  it('не трогает сообщение, если у сотрудника нет незавершённого дня', async () => {
    // Иначе бот начал бы отвечать на каждое случайное сообщение и перехватывал бы
    // существующие сценарии.
    attendance.findShiftAwaitingReport.mockResolvedValue(null);

    await expect(followup.handleText(555, 'привет')).resolves.toEqual({
      handled: false,
    });
    expect(attendance.appendReport).not.toHaveBeenCalled();
  });

  it('молчит на сообщение от того, кого нет в списке сотрудников', async () => {
    attendance.findAccountByTelegramId.mockResolvedValue(null);

    await expect(followup.handleText(999, 'что-то')).resolves.toEqual({
      handled: false,
    });
    expect(attendance.findShiftAwaitingReport).not.toHaveBeenCalled();
  });

  it('пустой текст не считается отчётом', async () => {
    await expect(followup.handleText(555, '   ')).resolves.toEqual({
      handled: false,
    });
    expect(attendance.findAccountByTelegramId).not.toHaveBeenCalled();
  });

  it('второе сообщение подряд не перезаписывает отчёт', async () => {
    attendance.appendReport.mockResolvedValue(null);

    await expect(followup.handleText(555, 'и ещё кое-что')).resolves.toEqual({
      handled: false,
    });
  });
});
