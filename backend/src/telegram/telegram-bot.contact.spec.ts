import { ConfigService } from '@nestjs/config';
import type { Bot, Context } from 'grammy';
import { AccountsService } from '../accounts/accounts.service';
import { kpdTexts } from '../common/i18n/kpd-texts';
import { FundReceiptsService } from '../fund/fund-receipts.service';
import { KpdFollowupService } from '../kpd/kpd-followup.service';
import { MiniAppConfig } from '../miniapp/miniapp.config';
import { NotificationChannelService } from '../notifications/notification-channel.service';
import { UsersService } from '../users/users.service';
import { TelegramCommandsService } from './telegram-commands.service';
import { TelegramBotService } from './telegram-bot.service';

type Handler = (ctx: Context) => Promise<void>;

/** Бот, который запоминает обработчики вместо того, чтобы их слушать. */
function recordingBot(): {
  bot: Bot;
  commands: Map<string, Handler>;
  events: Map<string, Handler>;
} {
  const commands = new Map<string, Handler>();
  const events = new Map<string, Handler>();
  const bot = {
    api: { setChatMenuButton: jest.fn(() => Promise.resolve(true)) },
    command: (name: string, handler: Handler) => commands.set(name, handler),
    on: (filter: string, handler: Handler) => events.set(filter, handler),
    hears: jest.fn(),
  } as unknown as Bot;
  return { bot, commands, events };
}

function handlerOf(map: Map<string, Handler>, name: string): Handler {
  const handler = map.get(name);
  if (handler === undefined) throw new Error(`${name} не зарегистрирован`);
  return handler;
}

// Привязка по номеру из «поделиться контактом»: бот либо привязывает сразу,
// либо объясняет, что делать. Запасного пути по Instagram-логину нет: логины
// публичны, и по ним кто угодно привязывал свой Telegram к чужой карточке.
describe('TelegramBotService — привязка по номеру из контакта', () => {
  const commands = {
    linkByPhone: jest.fn(),
    linkByToken: jest.fn(),
    completeTelegramHandshake: jest.fn(),
    handshakePromptText: jest.fn(() => 'поделитесь номером'),
  };
  const accounts = {
    linkTelegramChatByPhone: jest.fn(),
    linkTelegramChatByToken: jest.fn(),
    linkTelegramChatToAccount: jest.fn(),
  };
  const kpdFollowup = {
    handleText: jest.fn(() => Promise.resolve({ handled: false })),
    textsForTelegramUser: jest.fn(() => Promise.resolve(kpdTexts('ru'))),
  };
  let service: TelegramBotService;

  const fakeContext = () => {
    const reply = jest.fn(() => Promise.resolve());
    return { ctx: { reply } as unknown as Context, reply };
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new TelegramBotService(
      { get: () => undefined } as unknown as ConfigService,
      commands as unknown as TelegramCommandsService,
      {} as FundReceiptsService,
      { url: null } as unknown as MiniAppConfig,
      kpdFollowup as unknown as KpdFollowupService,
      {} as UsersService,
      accounts as unknown as AccountsService,
      {} as NotificationChannelService,
    );
  });

  it('should_reply_with_success_when_linked', async () => {
    commands.linkByPhone.mockResolvedValue({
      linked: true,
      message: 'привязан',
    });
    const { ctx, reply } = fakeContext();

    await service.linkBySharedPhone(ctx, 555, 'ivan_tg', '996509311322');

    expect(commands.linkByPhone).toHaveBeenCalledWith(
      '996509311322',
      555,
      'ivan_tg',
    );
    expect(reply).toHaveBeenCalledWith('привязан', {
      reply_markup: { remove_keyboard: true },
    });
  });

  // Номер не нашёлся или записан у нескольких действующих: привязки нет, а
  // следующий текст боту — просто текст. Раньше бот ждал Instagram-логин и
  // привязывал по нему без проверки владения: это и был захват чужой карточки.
  it('should_bind_nothing_by_a_text_sent_after_a_failed_phone_link', async () => {
    commands.linkByPhone.mockResolvedValue({
      linked: false,
      message: 'номер у нескольких сотрудников',
    });
    const { bot, events } = recordingBot();
    service['registerCommands'](bot);
    const { ctx, reply } = fakeContext();

    await service.linkBySharedPhone(ctx, 556, undefined, '+996509311322');

    expect(reply).toHaveBeenCalledWith('номер у нескольких сотрудников', {
      reply_markup: { remove_keyboard: true },
    });

    const textReply = jest.fn(() => Promise.resolve());
    await handlerOf(
      events,
      'message:text',
    )({
      chat: { id: 556, type: 'private' },
      from: { id: 556 },
      message: { text: 'victim.login' },
      reply: textReply,
    } as unknown as Context);

    expect(kpdFollowup.handleText).toHaveBeenCalledWith(556, 'victim.login');
    expect(accounts.linkTelegramChatByPhone).not.toHaveBeenCalled();
    expect(accounts.linkTelegramChatByToken).not.toHaveBeenCalled();
    expect(accounts.linkTelegramChatToAccount).not.toHaveBeenCalled();
    expect(commands.linkByPhone).toHaveBeenCalledTimes(1);
    expect(commands.linkByToken).not.toHaveBeenCalled();
    expect(textReply).not.toHaveBeenCalled();
  });

  // Токен персональной ссылки свой, но Telegram-хэндл совпал с чужим ключом
  // логина. Бот объясняет отказ и не принимает токен за заявку с сайта: иначе
  // следующий контакт ушёл бы в хендшейк заявки, а не в привязку по номеру.
  it('should_explain_a_refused_token_link_and_not_treat_it_as_an_application', async () => {
    commands.linkByToken.mockResolvedValue({
      ok: false,
      message: 'username совпадает с логином другого сотрудника',
    });
    commands.linkByPhone.mockResolvedValue({ linked: false, message: 'нет' });
    const { bot, commands: registered, events } = recordingBot();
    service['registerCommands'](bot);
    const reply = jest.fn(() => Promise.resolve());
    const from = { id: 557, username: 'victim_tg' };

    await handlerOf(
      registered,
      'start',
    )({
      chat: { id: 557, type: 'private' },
      from,
      match: 'tok',
      reply,
    } as unknown as Context);

    expect(commands.linkByToken).toHaveBeenCalledWith('tok', 557, 'victim_tg');
    expect(reply).toHaveBeenCalledWith(
      'username совпадает с логином другого сотрудника',
      { reply_markup: { remove_keyboard: true } },
    );
    expect(commands.handshakePromptText).not.toHaveBeenCalled();

    await handlerOf(
      events,
      'message:contact',
    )({
      chat: { id: 557, type: 'private' },
      from,
      message: { contact: { user_id: 557, phone_number: '+996509311322' } },
      reply,
    } as unknown as Context);

    expect(commands.completeTelegramHandshake).not.toHaveBeenCalled();
    expect(commands.linkByPhone).toHaveBeenCalledWith(
      '+996509311322',
      557,
      'victim_tg',
    );
  });
});
