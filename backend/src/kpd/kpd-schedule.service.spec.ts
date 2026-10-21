import { NotificationChannelService } from '../notifications/notification-channel.service';
import { Test } from '@nestjs/testing';
import { MailingRecipientsService } from '../mailings/mailing-recipients.service';
import { MailingSchedulesService } from '../mailings/mailing-schedules.service';
import { MailingTemplatesService } from '../mailings/mailing-templates.service';
import { SettingsService } from '../settings/settings.service';
import {
  KpdScheduleService,
  KPD_REMINDER_SENT_KEY,
} from './kpd-schedule.service';
import { KpdService } from './kpd.service';

// Вторник и суббота в зоне приложения: 06:00 UTC = 12:00 в Бишкеке.
const TUESDAY = new Date('2026-09-08T06:00:00Z');
const SATURDAY = new Date('2026-09-12T06:00:00Z');

describe('KpdScheduleService', () => {
  let service: KpdScheduleService;
  const kpd = { accountsWithoutReportToday: jest.fn() };
  const sender = { isConfigured: jest.fn(), sendReminders: jest.fn() };
  const mailings = { subscribedIds: jest.fn() };
  const templates = { render: jest.fn() };
  const settings = { get: jest.fn(), set: jest.fn() };
  const schedules = { timePassed: jest.fn() };

  beforeEach(async () => {
    for (const group of [
      kpd,
      sender,
      mailings,
      templates,
      settings,
      schedules,
    ]) {
      for (const mock of Object.values(group)) mock.mockReset();
    }
    kpd.accountsWithoutReportToday.mockResolvedValue([
      { id: 7, telegramChatId: '100' },
    ]);
    sender.isConfigured.mockReturnValue(true);
    sender.sendReminders.mockResolvedValue({ sent: 1, failed: 0 });
    mailings.subscribedIds.mockResolvedValue(new Set([7]));
    templates.render.mockReturnValue('Напишите КПД');
    settings.get.mockReturnValue(null);
    settings.set.mockResolvedValue(undefined);
    schedules.timePassed.mockReturnValue(true);

    const module = await Test.createTestingModule({
      providers: [
        KpdScheduleService,
        { provide: KpdService, useValue: kpd },
        { provide: NotificationChannelService, useValue: sender },
        { provide: MailingRecipientsService, useValue: mailings },
        { provide: MailingTemplatesService, useValue: templates },
        { provide: SettingsService, useValue: settings },
        { provide: MailingSchedulesService, useValue: schedules },
      ],
    }).compile();

    service = module.get(KpdScheduleService);
  });

  it('напоминает тем, кто сегодня не написал', async () => {
    expect(await service.remindAboutKpd(TUESDAY)).toBe(1);
    expect(sender.sendReminders).toHaveBeenCalledWith([
      { accountId: 7, chatId: '100', text: 'Напишите КПД', link: '/activity' },
    ]);
  });

  // Напоминание не по делу приучает отмахиваться от бота заодно и в будни.
  it('в выходной не пишет никому', async () => {
    expect(await service.remindAboutKpd(SATURDAY)).toBe(0);
    expect(kpd.accountsWithoutReportToday).not.toHaveBeenCalled();
  });

  it('второй раз за день не повторяется', async () => {
    settings.get.mockReturnValue('2026-09-08');

    expect(await service.remindAboutKpd(TUESDAY)).toBe(0);
    expect(sender.sendReminders).not.toHaveBeenCalled();
  });

  it('до назначенного часа молчит', async () => {
    schedules.timePassed.mockReturnValue(false);

    expect(await service.remindAboutKpd(TUESDAY)).toBe(0);
    expect(settings.set).not.toHaveBeenCalled();
  });

  // Иначе служба переспрашивала бы базу каждую минуту до полуночи.
  it('отмечает день даже когда напоминать оказалось некому', async () => {
    kpd.accountsWithoutReportToday.mockResolvedValue([]);

    expect(await service.remindAboutKpd(TUESDAY)).toBe(0);
    expect(settings.set).toHaveBeenCalledWith(
      KPD_REMINDER_SENT_KEY,
      '2026-09-08',
    );
  });

  it('отписанная роль напоминания не получает', async () => {
    mailings.subscribedIds.mockResolvedValue(new Set());

    expect(await service.remindAboutKpd(TUESDAY)).toBe(0);
    expect(sender.sendReminders).not.toHaveBeenCalled();
  });

  // Отклонённое обещание из крона никто не ждёт, а необработанное отклонение в
  // Node валит процесс целиком.
  it('падение отправки не роняет процесс', async () => {
    sender.sendReminders.mockRejectedValue(new Error('телеграм лёг'));

    await expect(service.remindAboutKpd(TUESDAY)).resolves.toBe(0);
  });
});
