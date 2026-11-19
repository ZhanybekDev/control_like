import type { AuthenticatedUser } from '../auth/auth.types';
import type { KpdActivityService } from './kpd-activity.service';
import type { KpdReceiptService } from './kpd-receipt.service';
import type { KpdService } from './kpd.service';
import { MyKpdController } from './my-kpd.controller';
import { workDateOf } from './work-date';

const ACCOUNT = { id: 7, telegramChatId: '700', language: 'ru' };
const REPORT = 'Сверил акты с бухгалтерией и отправил в ПССИ';

const SITE: AuthenticatedUser = {
  id: 5,
  username: 'anna_k',
  role: 'user',
  roleName: 'Сотрудник',
  permissions: [],
  isSuperuser: false,
  mustChangePassword: false,
};
const MINIAPP: AuthenticatedUser = { ...SITE, scope: 'miniapp' };

function setup(existingReport: string | null) {
  const kpd = {
    resolveAccountByLogin: jest.fn(() => Promise.resolve(ACCOUNT)),
    saveReport: jest.fn((input: { day?: string }) =>
      Promise.resolve({ workDate: input.day ?? workDateOf(new Date()) }),
    ),
  };
  const activity = {
    ownDay: jest.fn((_account: unknown, day: string) =>
      Promise.resolve({
        day,
        report: existingReport,
        reportFormat: 'text',
        editedByAdmin: false,
        mode: 'text',
      }),
    ),
  };
  const receipt = { confirm: jest.fn(() => Promise.resolve()) };
  const controller = new MyKpdController(
    kpd as unknown as KpdService,
    activity as unknown as KpdActivityService,
    receipt as unknown as KpdReceiptService,
  );
  return { controller, receipt };
}

// Раньше расписку в чат слал отдельный публичный маршрут Mini App. Теперь
// Mini App пишет КПД тем же путём, что и сайт, и расписка обязана остаться —
// человек пишет из Telegram и ждёт ответа там же.
describe('MyKpdController — расписка в Telegram', () => {
  it('should_confirm_a_new_report_written_today_from_the_miniapp', async () => {
    const { controller, receipt } = setup(null);
    await controller.saveReport(MINIAPP, { report: REPORT });
    expect(receipt.confirm).toHaveBeenCalledWith(ACCOUNT, { updated: false });
  });

  it('should_say_updated_when_today_was_already_written', async () => {
    const { controller, receipt } = setup('Утром разобрал почту и звонки');
    await controller.saveReport(MINIAPP, { report: REPORT });
    expect(receipt.confirm).toHaveBeenCalledWith(ACCOUNT, { updated: true });
  });

  // Текст расписки — «за сегодня»; за прошедший день он был бы неправдой.
  it('should_not_confirm_a_past_day', async () => {
    const { controller, receipt } = setup(null);
    await controller.saveReport(MINIAPP, { day: '2026-09-01', report: REPORT });
    expect(receipt.confirm).not.toHaveBeenCalled();
  });

  it('should_not_write_to_telegram_about_a_report_saved_on_the_site', async () => {
    const { controller, receipt } = setup(null);
    await controller.saveReport(SITE, { report: REPORT });
    expect(receipt.confirm).not.toHaveBeenCalled();
  });
});
