import { Test } from '@nestjs/testing';
import { TELEGRAM_SENDER } from '../telegram/telegram-sender';
import { KpdReceiptService } from './kpd-receipt.service';

const EMPLOYEE = { id: 7, telegramChatId: '100', language: 'ru' };

describe('KpdReceiptService', () => {
  let service: KpdReceiptService;
  const sender = { isConfigured: jest.fn(), sendReminders: jest.fn() };

  beforeEach(async () => {
    for (const mock of Object.values(sender)) mock.mockReset();
    sender.isConfigured.mockReturnValue(true);
    sender.sendReminders.mockResolvedValue({ sent: 1, failed: 0 });

    const module = await Test.createTestingModule({
      providers: [
        KpdReceiptService,
        { provide: TELEGRAM_SENDER, useValue: sender },
      ],
    }).compile();

    service = module.get(KpdReceiptService);
  });

  it('should_write_to_the_employees_chat_when_the_report_is_new', async () => {
    await service.confirm(EMPLOYEE, { updated: false });

    expect(sender.sendReminders).toHaveBeenCalledWith([
      { chatId: '100', text: 'Записал за сегодня. Спасибо.' },
    ]);
  });

  it('should_say_the_report_was_updated_when_one_already_existed', async () => {
    await service.confirm(EMPLOYEE, { updated: true });

    expect(sender.sendReminders).toHaveBeenCalledWith([
      { chatId: '100', text: 'Обновил КПД за сегодня. Спасибо.' },
    ]);
  });

  it('should_write_in_the_employees_language', async () => {
    await service.confirm({ ...EMPLOYEE, language: 'ky' }, { updated: false });

    expect(sender.sendReminders).toHaveBeenCalledWith([
      { chatId: '100', text: 'Бүгүнкү күнгө жаздым. Рахмат.' },
    ]);
  });

  it('should_stay_silent_when_the_bot_is_not_configured', async () => {
    sender.isConfigured.mockReturnValue(false);

    await service.confirm(EMPLOYEE, { updated: false });

    expect(sender.sendReminders).not.toHaveBeenCalled();
  });

  it('should_stay_silent_when_the_employee_has_no_chat', async () => {
    await service.confirm(
      { ...EMPLOYEE, telegramChatId: null },
      { updated: false },
    );

    expect(sender.sendReminders).not.toHaveBeenCalled();
  });

  // КПД к этому моменту уже в базе. Проброшенная отсюда ошибка превратилась бы
  // для сотрудника в «не удалось сохранить» над сохранённым отчётом.
  it('should_not_throw_when_sending_blows_up', async () => {
    sender.sendReminders.mockRejectedValue(new Error('Telegram недоступен'));

    await expect(
      service.confirm(EMPLOYEE, { updated: false }),
    ).resolves.toBeUndefined();
  });
});
