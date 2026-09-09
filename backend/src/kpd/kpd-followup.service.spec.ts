import { Test } from '@nestjs/testing';
import { KpdFollowupService } from './kpd-followup.service';
import { KpdService } from './kpd.service';
import { BOT_ALREADY_REPORTED, BOT_REPORT_SAVED } from './kpd.texts';
import { BOT_REPORT_SAVED as KY_REPORT_SAVED } from '../common/i18n/kpd.ky';

const REPORT = 'Съездил в район, принял двенадцать заявлений и закрыл три';

describe('KpdFollowupService', () => {
  let service: KpdFollowupService;
  const kpd = {
    findAccountByTelegramId: jest.fn(),
    findReport: jest.fn(),
    saveReport: jest.fn(),
  };

  beforeEach(async () => {
    for (const mock of Object.values(kpd)) mock.mockReset();
    kpd.findReport.mockResolvedValue(null);
    kpd.saveReport.mockResolvedValue({ id: 1 });

    const module = await Test.createTestingModule({
      providers: [KpdFollowupService, { provide: KpdService, useValue: kpd }],
    }).compile();

    service = module.get(KpdFollowupService);
  });

  it('записывает присланный текст как КПД за сегодня', async () => {
    kpd.findAccountByTelegramId.mockResolvedValue({ id: 7, language: 'ru' });

    const result = await service.handleText(100, REPORT);

    expect(result).toEqual({ handled: true, reply: BOT_REPORT_SAVED });
    const [saved] = kpd.saveReport.mock.calls[0] as [{ day: string }];
    expect(saved.day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  // Человек мог прислать вдогонку уточнение в одно слово. Затереть им отчёт на
  // полстраницы — потеря, о которой он узнает не скоро.
  it('второе сообщение не переписывает уже написанный КПД', async () => {
    kpd.findAccountByTelegramId.mockResolvedValue({ id: 7, language: 'ru' });
    kpd.findReport.mockResolvedValue({ id: 1, report: 'длинный отчёт' });

    const result = await service.handleText(100, 'ещё забыл сказать');

    expect(result).toEqual({ handled: true, reply: BOT_ALREADY_REPORTED });
    expect(kpd.saveReport).not.toHaveBeenCalled();
  });

  // Бот отвечает на языке сотрудника: он и напоминание получал на нём же.
  it('отвечает на языке карточки', async () => {
    kpd.findAccountByTelegramId.mockResolvedValue({ id: 7, language: 'ky' });

    const result = await service.handleText(100, REPORT);

    expect(result.reply).toBe(KY_REPORT_SAVED);
  });

  it('чужому чату не отвечает вовсе', async () => {
    kpd.findAccountByTelegramId.mockResolvedValue(null);

    expect(await service.handleText(100, REPORT)).toEqual({ handled: false });
    expect(kpd.saveReport).not.toHaveBeenCalled();
  });

  it('пустое сообщение пропускает дальше по цепочке обработчиков', async () => {
    expect(await service.handleText(100, '   ')).toEqual({ handled: false });
    expect(kpd.findAccountByTelegramId).not.toHaveBeenCalled();
  });
});
