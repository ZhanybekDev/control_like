import { Test } from '@nestjs/testing';
import { AttendanceService } from './attendance.service';
import { AttendanceFollowupService } from './attendance-followup.service';
import * as ru from './attendance.texts';
import * as ky from '../common/i18n/attendance.ky';

/**
 * Бот отвечает на языке сотрудника, а не на языке того, кто писал код.
 *
 * Язык лежит в карточке, а бот знает только telegram-id — значит связь
 * «чат → карточка → язык» обязана работать, иначе двуязычие останется только на
 * сайте, а напоминания и ответы придут по-русски всем.
 */
describe('AttendanceFollowupService — язык ответа', () => {
  const attendance = {
    findAccountByTelegramId: jest.fn(),
    findShiftAwaitingReport: jest.fn(),
    appendReport: jest.fn(),
  };
  let service: AttendanceFollowupService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        AttendanceFollowupService,
        { provide: AttendanceService, useValue: attendance },
      ],
    }).compile();
    service = module.get(AttendanceFollowupService);
  });

  it('отдаёт кыргызские тексты сотруднику, выбравшему кыргызский', async () => {
    attendance.findAccountByTelegramId.mockResolvedValue({ language: 'ky' });

    const texts = await service.textsForTelegramUser(555);

    expect(texts.BOT_MENU_BUTTON).toBe(ky.BOT_MENU_BUTTON);
  });

  it('незнакомому чату — русские: язык он не выбирал', async () => {
    attendance.findAccountByTelegramId.mockResolvedValue(null);

    const texts = await service.textsForTelegramUser(999);

    expect(texts.BOT_MENU_BUTTON).toBe(ru.BOT_MENU_BUTTON);
  });

  it('догоняющий отчёт подтверждается на языке сотрудника', async () => {
    attendance.findAccountByTelegramId.mockResolvedValue({
      id: 7,
      language: 'ky',
    });
    attendance.findShiftAwaitingReport.mockResolvedValue({ id: 42 });
    attendance.appendReport.mockResolvedValue({ id: 42 });

    const outcome = await service.handleText(555, 'Кечээ 18:00до кеттим');

    expect(outcome).toEqual({ handled: true, reply: ky.BOT_REPORT_SAVED });
  });
});
