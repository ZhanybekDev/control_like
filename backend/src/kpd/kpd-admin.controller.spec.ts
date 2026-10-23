import type { Response } from 'express';
import { KpdAdminController } from './kpd-admin.controller';
import { KpdActivityService, type ActivityRow } from './kpd-activity.service';
import { KpdService } from './kpd.service';

describe('KpdAdminController export', () => {
  it('сохраняет одну строку, родной район и безопасную отметку командировки', async () => {
    const row: ActivityRow = {
      accountId: 7,
      fullName: 'Сотрудник',
      pssiName: 'Центральный аппарат',
      homePssiName: 'ПССИ Свердловского района',
      secondedTo: '=Центральный;аппарат',
      linked: true,
      reports: 5,
      tasksAccepted: 0,
      tasksTotal: 0,
      proposals: 0,
    };
    const monthSummary = jest
      .fn()
      .mockResolvedValue({ month: '2026-07', rows: [row] });
    const activity = { monthSummary } as unknown as KpdActivityService;
    const response = { setHeader: jest.fn() } as unknown as Response;
    const controller = new KpdAdminController(activity, {} as KpdService);
    const csv = await controller.exportCsv(response, '2026-07');
    expect(csv.split('\r\n').filter(Boolean)).toHaveLength(2);
    expect(csv).toContain('Откомандирован в');
    expect(csv).toContain('ПССИ Свердловского района');
    expect(csv).toContain('"\'=Центральный;аппарат"');
    expect(monthSummary).toHaveBeenCalledWith('2026-07');
  });
});
