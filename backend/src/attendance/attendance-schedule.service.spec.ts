import { Test } from '@nestjs/testing';
import type { Account } from '../accounts/entities/account.entity';
import { TELEGRAM_SENDER } from '../telegram/telegram-sender';
import {
  AttendanceScheduleService,
  inCurrentSlot,
  shiftMinutes,
} from './attendance-schedule.service';
import { MailingRecipientsService } from '../mailings/mailing-recipients.service';
import { AttendanceService } from './attendance.service';
import * as texts from './attendance.texts';
import type { ShiftSchedule } from './entities/shift-schedule.entity';
import { ShiftScheduleService } from './shift-schedule.service';
import { EDITABLE_TEXTS } from '../mailings/mailing-templates.catalog';
import { MailingTemplatesService } from '../mailings/mailing-templates.service';
import { renderTemplate } from '../mailings/template';

// Двойник службы шаблонов отдаёт ВСТРОЕННЫЙ текст из каталога. Благодаря этому
// проверки ниже сравнивают письма с теми же строками, что и до появления
// редактируемых текстов: если встроенный шаблон разойдётся с прежней
// константой, упадут именно они.
const templates = {
  render: jest.fn((code: string, values: Record<string, string>) =>
    renderTemplate(builtInBody(code), values),
  ),
};

function builtInBody(code: string): string {
  const text = EDITABLE_TEXTS.find((item) => item.code === code);
  if (!text) throw new Error(`Нет текста с кодом ${code}`);
  return text.body;
}

// Двойник возвращается к встроенному поведению перед каждым тестом: подменённый
// в одном тесте шаблон иначе достался бы и следующим — `clearAllMocks` чистит
// вызовы, но не подменённую реализацию.
beforeEach(() => {
  templates.render.mockImplementation(
    (code: string, values: Record<string, string>) =>
      renderTemplate(builtInBody(code), values),
  );
});

const account = (
  id: number,
  chatId: string | null,
  pssiName = 'ПССИ Ош',
): Account => ({ id, telegramChatId: chatId, pssiName }) as Account;

const schedule = (
  subdivision: string,
  start: string,
  end: string,
): ShiftSchedule =>
  ({
    subdivision,
    workdayStart: start,
    workdayEnd: end,
    autoCloseHours: 14,
  }) as ShiftSchedule;

// 03:00 UTC = 09:00 в Бишкеке; 12:30 UTC = 18:30.
const atBishkek = (hours: number, minutes: number): Date =>
  new Date(Date.UTC(2026, 7, 17, hours - 6, minutes, 0));

describe('shiftMinutes', () => {
  it('прибавляет минуты внутри часа', () => {
    expect(shiftMinutes('09:00', 15)).toBe('09:15');
  });

  it('переносит через час', () => {
    expect(shiftMinutes('08:50', 15)).toBe('09:05');
  });

  it('не перескакивает в следующие сутки', () => {
    // Иначе напоминание уехало бы на утро следующего дня.
    expect(shiftMinutes('23:55', 15)).toBe('23:59');
  });
});

describe('inCurrentSlot', () => {
  it('время внутри текущего пятиминутного окна', () => {
    expect(inCurrentSlot('09:15', '09:17')).toBe(true);
    expect(inCurrentSlot('09:15', '09:15')).toBe(true);
  });

  it('время из соседнего окна не срабатывает', () => {
    // Шаг расписания равен окну, поэтому каждое время срабатывает ровно один раз.
    expect(inCurrentSlot('09:15', '09:14')).toBe(false);
    expect(inCurrentSlot('09:15', '09:20')).toBe(false);
  });
});

describe('AttendanceScheduleService', () => {
  let service: AttendanceScheduleService;
  let attendance: {
    autoCloseStale: jest.Mock;
    accountsAwaitingReport: jest.Mock;
    accountsWithoutOpenShift: jest.Mock;
    accountsWithOpenShift: jest.Mock;
  };
  let schedules: { findAll: jest.Mock };
  let mailings: { subscribedIds: jest.Mock };
  let sender: {
    isConfigured: jest.Mock;
    sendReminders: jest.Mock;
    sendPhotos: jest.Mock;
  };

  beforeEach(async () => {
    attendance = {
      autoCloseStale: jest.fn().mockResolvedValue([]),
      accountsAwaitingReport: jest.fn().mockResolvedValue([]),
      accountsWithoutOpenShift: jest.fn().mockResolvedValue([]),
      accountsWithOpenShift: jest.fn().mockResolvedValue([]),
    };
    schedules = { findAll: jest.fn().mockResolvedValue([]) };
    // По умолчанию подписаны все — иначе каждый тест этого файла проверял бы
    // заодно и подписку, а он про графики.
    mailings = {
      subscribedIds: jest.fn((_mailing: string, ids: readonly number[]) =>
        Promise.resolve(new Set(ids)),
      ),
    };
    sender = {
      isConfigured: jest.fn().mockReturnValue(true),
      sendReminders: jest.fn().mockResolvedValue({ sent: 1, failed: 0 }),
      sendPhotos: jest.fn(),
    };

    const module = await Test.createTestingModule({
      providers: [
        AttendanceScheduleService,
        { provide: AttendanceService, useValue: attendance },
        { provide: ShiftScheduleService, useValue: schedules },
        { provide: TELEGRAM_SENDER, useValue: sender },
        { provide: MailingRecipientsService, useValue: mailings },
        { provide: MailingTemplatesService, useValue: templates },
      ],
    }).compile();

    service = module.get(AttendanceScheduleService);
  });

  it('автозакрытие возвращает число закрытых смен', async () => {
    attendance.autoCloseStale.mockResolvedValue([{ id: 1 }, { id: 2 }]);

    await expect(service.autoCloseStaleShifts()).resolves.toBe(2);
  });

  /**
   * Переписанный администратором текст доходит до письма.
   *
   * Проверяется здесь, а не только в службе шаблонов: между ней и сотрудником
   * стоит вся цепочка отправки, и толку от правильного шаблона нет, если
   * напоминание всё равно собирается из старой константы.
   */
  it('свой текст уходит вместо встроенного', async () => {
    templates.render.mockReturnValue('Не забудьте про КПД, пожалуйста.');
    attendance.accountsAwaitingReport.mockResolvedValue([account(1, '100')]);

    await service.askForMissingReports();

    expect(sender.sendReminders).toHaveBeenCalledWith([
      { chatId: '100', text: 'Не забудьте про КПД, пожалуйста.' },
    ]);
  });

  it('роль, отписанная от утреннего вопроса, его не получает', async () => {
    mailings.subscribedIds.mockImplementation(
      (mailing: string, ids: readonly number[]) =>
        Promise.resolve(
          mailing === 'mail.kpd' ? new Set<number>() : new Set(ids),
        ),
    );
    attendance.accountsAwaitingReport.mockResolvedValue([account(1, '100')]);

    await expect(service.askForMissingReports()).resolves.toBe(0);
    expect(sender.sendReminders).not.toHaveBeenCalled();
  });

  it('утренний вопрос уходит тем, у кого день не завершён', async () => {
    attendance.accountsAwaitingReport.mockResolvedValue([account(1, '100')]);

    await service.askForMissingReports();

    expect(sender.sendReminders).toHaveBeenCalledWith([
      { chatId: '100', text: texts.BOT_MORNING_FOLLOWUP },
    ]);
  });

  describe('напоминания по графикам подразделений', () => {
    it('в 09:15 напоминает о приходе только подразделению с началом дня в 09:00', async () => {
      schedules.findAll.mockResolvedValue([
        schedule('ПССИ Ош', '09:00', '18:30'),
        schedule('ПССИ Нарын', '10:00', '19:00'),
      ]);
      attendance.accountsWithoutOpenShift.mockResolvedValue([
        account(1, '100', 'ПССИ Ош'),
        account(2, '200', 'ПССИ Нарын'),
      ]);

      await service.sendDueReminders(atBishkek(9, 15));

      expect(sender.sendReminders).toHaveBeenCalledWith([
        { chatId: '100', text: texts.BOT_REMINDER_CHECKIN },
      ]);
    });

    it('в 10:15 напоминает уже другому подразделению', async () => {
      schedules.findAll.mockResolvedValue([
        schedule('ПССИ Ош', '09:00', '18:30'),
        schedule('ПССИ Нарын', '10:00', '19:00'),
      ]);
      attendance.accountsWithoutOpenShift.mockResolvedValue([
        account(1, '100', 'ПССИ Ош'),
        account(2, '200', 'ПССИ Нарын'),
      ]);

      await service.sendDueReminders(atBishkek(10, 15));

      expect(sender.sendReminders).toHaveBeenCalledWith([
        { chatId: '200', text: texts.BOT_REMINDER_CHECKIN },
      ]);
    });

    it('в конец дня напоминает завершить смену', async () => {
      schedules.findAll.mockResolvedValue([
        schedule('ПССИ Ош', '09:00', '18:30'),
      ]);
      attendance.accountsWithOpenShift.mockResolvedValue([
        account(1, '100', 'ПССИ Ош'),
      ]);

      await service.sendDueReminders(atBishkek(18, 30));

      expect(sender.sendReminders).toHaveBeenCalledWith([
        { chatId: '100', text: texts.BOT_REMINDER_CHECKOUT },
      ]);
    });

    it('вне окна не отправляет ничего', async () => {
      schedules.findAll.mockResolvedValue([
        schedule('ПССИ Ош', '09:00', '18:30'),
      ]);
      attendance.accountsWithoutOpenShift.mockResolvedValue([
        account(1, '100'),
      ]);

      await expect(service.sendDueReminders(atBishkek(13, 0))).resolves.toBe(0);
      expect(sender.sendReminders).not.toHaveBeenCalled();
    });

    it('без графиков вообще ничего не делает', async () => {
      await expect(service.sendDueReminders(atBishkek(9, 15))).resolves.toBe(0);
      expect(attendance.accountsWithoutOpenShift).not.toHaveBeenCalled();
    });

    it('сотрудник без привязанного Telegram пропускается, а не ломает рассылку', async () => {
      schedules.findAll.mockResolvedValue([
        schedule('ПССИ Ош', '09:00', '18:30'),
      ]);
      attendance.accountsWithoutOpenShift.mockResolvedValue([
        account(1, null),
        account(2, '200'),
      ]);

      await service.sendDueReminders(atBishkek(9, 15));

      expect(sender.sendReminders).toHaveBeenCalledWith([
        { chatId: '200', text: texts.BOT_REMINDER_CHECKIN },
      ]);
    });

    it('роль, отписанная от напоминания о приходе, его не получает', async () => {
      mailings.subscribedIds.mockImplementation(
        (mailing: string, ids: readonly number[]) =>
          Promise.resolve(
            mailing === 'mail.checkin' ? new Set<number>() : new Set(ids),
          ),
      );
      schedules.findAll.mockResolvedValue([
        schedule('ПССИ Ош', '09:00', '18:30'),
      ]);
      attendance.accountsWithoutOpenShift.mockResolvedValue([
        account(1, '100', 'ПССИ Ош'),
      ]);

      await expect(service.sendDueReminders(atBishkek(9, 15))).resolves.toBe(0);
      expect(sender.sendReminders).not.toHaveBeenCalled();
    });

    it('отписка от прихода не отменяет напоминание о завершении дня', async () => {
      // Два разных повода написать человеку — и две разные галочки.
      mailings.subscribedIds.mockImplementation(
        (mailing: string, ids: readonly number[]) =>
          Promise.resolve(
            mailing === 'mail.checkin' ? new Set<number>() : new Set(ids),
          ),
      );
      schedules.findAll.mockResolvedValue([
        schedule('ПССИ Ош', '09:00', '18:30'),
      ]);
      attendance.accountsWithOpenShift.mockResolvedValue([
        account(1, '100', 'ПССИ Ош'),
      ]);

      await service.sendDueReminders(atBishkek(18, 30));

      expect(sender.sendReminders).toHaveBeenCalledWith([
        { chatId: '100', text: texts.BOT_REMINDER_CHECKOUT },
      ]);
    });

    it('при ненастроенном боте ничего не отправляет и не делает вид, что отправил', async () => {
      // Локально токен может быть пустым намеренно.
      sender.isConfigured.mockReturnValue(false);
      schedules.findAll.mockResolvedValue([
        schedule('ПССИ Ош', '09:00', '18:30'),
      ]);
      attendance.accountsWithOpenShift.mockResolvedValue([account(1, '100')]);

      await expect(service.sendDueReminders(atBishkek(18, 30))).resolves.toBe(
        0,
      );
      expect(sender.sendReminders).not.toHaveBeenCalled();
    });
  });
});
