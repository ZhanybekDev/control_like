import { ConfigService } from '@nestjs/config';
import type { Bot } from 'grammy';
import { AccountsService } from '../accounts/accounts.service';
import { FundReceiptsService } from '../fund/fund-receipts.service';
import { MiniAppConfig } from '../miniapp/miniapp.config';
import { KpdFollowupService } from '../kpd/kpd-followup.service';
import { UsersService } from '../users/users.service';
import { TelegramCommandsService } from './telegram-commands.service';
import { TelegramBotService } from './telegram-bot.service';

// Без списка команд у тестового бота не было ни «Меню», ни /chat в подсказках:
// кнопку КПД без адреса Mini App бот заменяет списком команд, а список пуст.
describe('TelegramBotService — команды в меню', () => {
  it('регистрирует команды сотрудника в личке — русские общие, кыргызские для приложения на кыргызском', async () => {
    const setMyCommands = jest.fn(() => Promise.resolve(true));
    const bot = { api: { setMyCommands } } as unknown as Bot;
    const service = new TelegramBotService(
      { get: () => undefined } as unknown as ConfigService,
      {} as TelegramCommandsService,
      {} as FundReceiptsService,
      { url: null } as unknown as MiniAppConfig,
      {} as KpdFollowupService,
      {} as UsersService,
      {} as AccountsService,
    );

    await service['setEmployeeCommands'](bot);

    expect(setMyCommands).toHaveBeenCalledTimes(2);
    const [[ruCommands, ruOptions], [kyCommands, kyOptions]] = setMyCommands
      .mock.calls as unknown as [
      { command: string; description: string }[],
      Record<string, unknown>,
    ][];
    expect(ruOptions).toEqual({ scope: { type: 'all_private_chats' } });
    expect(kyOptions).toEqual({
      scope: { type: 'all_private_chats' },
      language_code: 'ky',
    });
    expect(ruCommands.map((item) => item.command)).toEqual([
      'chat',
      'day',
      'newpassword',
      'link',
    ]);
    expect(kyCommands.map((item) => item.command)).toEqual(
      ruCommands.map((item) => item.command),
    );
    expect(kyCommands[0].description).not.toBe(ruCommands[0].description);
  });
});
