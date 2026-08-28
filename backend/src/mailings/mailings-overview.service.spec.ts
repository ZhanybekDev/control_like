import { Test } from '@nestjs/testing';
import { MAILINGS } from '../auth/permissions';
import { CustomMailingService } from './custom-mailing.service';
import { MailingSchedulesService } from './mailing-schedules.service';
import { MailingTemplatesService } from './mailing-templates.service';
import { MailingsOverviewService } from './mailings-overview.service';

const text = (code: string, mailing: string) => ({
  code,
  mailing,
  name: code,
  hint: 'подсказка подлиннее десяти символов',
  body: 'текст',
  defaultBody: 'текст',
  custom: false,
  placeholders: [],
});

const schedule = (mailing: string, sendAt: string) => ({
  mailing,
  name: mailing,
  hint: 'подсказка',
  sendAt,
  defaultTime: sendAt,
  custom: false,
});

describe('MailingsOverviewService', () => {
  let service: MailingsOverviewService;
  let templates: { list: jest.Mock };
  let schedules: { list: jest.Mock };
  let custom: { findAll: jest.Mock };

  beforeEach(async () => {
    templates = {
      list: jest.fn(() => [
        text('mail.checkin', 'mail.checkin'),
        text('mail.contracts.alert', 'mail.contracts'),
        text('mail.contracts.digest', 'mail.contracts'),
        text('mail.likes', 'mail.likes'),
      ]),
    };
    schedules = {
      list: jest.fn(() => [
        schedule('mail.contracts', '10:00'),
        schedule('mail.kpd', '09:00'),
      ]),
    };
    custom = { findAll: jest.fn().mockResolvedValue([]) };

    const module = await Test.createTestingModule({
      providers: [
        MailingsOverviewService,
        { provide: MailingTemplatesService, useValue: templates },
        { provide: MailingSchedulesService, useValue: schedules },
        { provide: CustomMailingService, useValue: custom },
      ],
    }).compile();
    service = module.get(MailingsOverviewService);
  });

  /**
   * Одна рассылка — одна строка.
   *
   * Ради этого всё и делалось: администратор думает «письмо», а не «текст
   * отдельно, расписание отдельно».
   */
  it('на чистой базе отдаёт восемь встроенных рассылок в порядке каталога', async () => {
    const rows = await service.list();

    expect(rows).toHaveLength(8);
    expect(rows.map((row) => row.id)).toEqual(MAILINGS.map((m) => m.code));
    expect(rows.every((row) => row.kind === 'builtin')).toBe(true);
  });

  it('своя рассылка идёт следом за встроенными', async () => {
    custom.findAll.mockResolvedValue([
      { id: 7, title: 'Собрание', scheduledAt: null },
    ]);

    const rows = await service.list();

    expect(rows).toHaveLength(9);
    expect(rows[8]).toMatchObject({
      id: 'custom:7',
      kind: 'custom',
      name: 'Собрание',
    });
    expect(rows[8].custom).not.toBeNull();
  });

  // У договоров два разных письма: сводка и адресное предупреждение. В списке
  // это одна строка, и оба текста лежат в ней.
  it('у договоров в одной строке два текста', async () => {
    const rows = await service.list();
    const contracts = rows.find((row) => row.id === 'mail.contracts');

    expect(contracts?.texts.map((item) => item.code)).toEqual([
      'mail.contracts.alert',
      'mail.contracts.digest',
    ]);
  });

  describe('почему у строки нет времени', () => {
    // Время прихода и ухода живёт в «Графиках смен»: там оно своё у каждого
    // подразделения и завязано на флаг «опоздание».
    it('приход и уход отмечены как идущие по графику смен', async () => {
      const rows = await service.list();

      for (const code of ['mail.checkin', 'mail.workday_end']) {
        const row = rows.find((item) => item.id === code);
        expect(row?.trigger).toBe('shift-schedule');
        expect(row?.schedule).toBeNull();
      }
    });

    it('лайки и комментарии — отправка кнопкой', async () => {
      const rows = await service.list();

      for (const code of ['mail.likes', 'mail.comments']) {
        expect(rows.find((item) => item.id === code)?.trigger).toBe('manual');
      }
    });

    it('у кого есть час — тот со временем', async () => {
      const rows = await service.list();
      const contracts = rows.find((row) => row.id === 'mail.contracts');

      expect(contracts?.trigger).toBe('time');
      expect(contracts?.schedule?.sendAt).toBe('10:00');
    });

    it('своя рассылка без времени отправляется вручную, с временем — по часам', async () => {
      custom.findAll.mockResolvedValue([
        { id: 1, title: 'Сейчас', scheduledAt: null },
        { id: 2, title: 'Позже', scheduledAt: '2030-05-17T13:00:00.000Z' },
      ]);

      const rows = await service.list();

      expect(rows[8].trigger).toBe('manual');
      expect(rows[9].trigger).toBe('time');
    });
  });

  it('у каждой строки есть название и пояснение', async () => {
    custom.findAll.mockResolvedValue([
      { id: 1, title: 'Собрание', scheduledAt: null },
    ]);

    for (const row of await service.list()) {
      expect(row.name.length).toBeGreaterThan(0);
      expect(row.hint.length).toBeGreaterThan(10);
    }
  });
});
