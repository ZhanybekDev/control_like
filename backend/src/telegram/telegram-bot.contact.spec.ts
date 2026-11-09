import { ConfigService } from '@nestjs/config';
import type { Context } from 'grammy';
import { AccountsService } from '../accounts/accounts.service';
import { FundReceiptsService } from '../fund/fund-receipts.service';
import { KpdFollowupService } from '../kpd/kpd-followup.service';
import { MiniAppConfig } from '../miniapp/miniapp.config';
import { NotificationChannelService } from '../notifications/notification-channel.service';
import { UsersService } from '../users/users.service';
import { TelegramCommandsService } from './telegram-commands.service';
import { TelegramBotService } from './telegram-bot.service';

// Привязка по номеру из «поделиться контактом»: бот либо привязывает сразу,
// либо объясняет, почему не вышло, и ждёт Instagram-логин.
describe('TelegramBotService — привязка по номеру из контакта', () => {
  const linkByPhone = jest.fn();
  let service: TelegramBotService;

  const fakeContext = () => {
    const reply = jest.fn(() => Promise.resolve());
    return { ctx: { reply } as unknown as Context, reply };
  };

  beforeEach(() => {
    linkByPhone.mockReset();
    service = new TelegramBotService(
      { get: () => undefined } as unknown as ConfigService,
      { linkByPhone } as unknown as TelegramCommandsService,
      {} as FundReceiptsService,
      {} as MiniAppConfig,
      {} as KpdFollowupService,
      {} as UsersService,
      {} as AccountsService,
      {} as NotificationChannelService,
    );
  });

  const awaitsLogin = (userId: number): boolean =>
    (service as unknown as { awaitingLogin: Set<number> }).awaitingLogin.has(
      userId,
    );

  it('should_reply_with_success_and_not_ask_for_instagram_when_linked', async () => {
    linkByPhone.mockResolvedValue({ linked: true, message: 'привязан' });
    const { ctx, reply } = fakeContext();

    await service.linkBySharedPhone(ctx, 555, 'ivan_tg', '996509311322');

    expect(linkByPhone).toHaveBeenCalledWith('996509311322', 555, 'ivan_tg');
    expect(reply).toHaveBeenCalledWith('привязан', {
      reply_markup: { remove_keyboard: true },
    });
    expect(awaitsLogin(555)).toBe(false);
  });

  // Номер записан у нескольких действующих: привязки нет, человек получает
  // объяснение из `linkByPhone`, а не общий «номер не нашёлся», и может
  // привязаться по Instagram-логину.
  it('should_explain_why_and_wait_for_instagram_when_not_linked', async () => {
    linkByPhone.mockResolvedValue({
      linked: false,
      message: 'номер у нескольких сотрудников',
    });
    const { ctx, reply } = fakeContext();

    await service.linkBySharedPhone(ctx, 556, undefined, '+996509311322');

    expect(reply).toHaveBeenCalledWith('номер у нескольких сотрудников', {
      reply_markup: { remove_keyboard: true },
    });
    expect(awaitsLogin(556)).toBe(true);
  });
});
