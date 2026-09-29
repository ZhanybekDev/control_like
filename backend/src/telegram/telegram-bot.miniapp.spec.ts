import { ConfigService } from '@nestjs/config';
import type { Bot, Context } from 'grammy';
import { AccountsService } from '../accounts/accounts.service';
import { kpdTexts } from '../common/i18n/kpd-texts';
import { FundReceiptsService } from '../fund/fund-receipts.service';
import { KpdFollowupService } from '../kpd/kpd-followup.service';
import { MiniAppConfig } from '../miniapp/miniapp.config';
import { UsersService } from '../users/users.service';
import { TelegramCommandsService } from './telegram-commands.service';
import { TelegramBotService } from './telegram-bot.service';

type Handler = (ctx: Context) => Promise<void>;

/** Бот, который запоминает обработчики команд вместо того, чтобы их слушать. */
function recordingBot(): { bot: Bot; commands: Map<string, Handler> } {
  const commands = new Map<string, Handler>();
  const bot = {
    api: { setChatMenuButton: jest.fn(() => Promise.resolve(true)) },
    command: (name: string, handler: Handler) => commands.set(name, handler),
    on: jest.fn(),
    hears: jest.fn(),
  } as unknown as Bot;
  return { bot, commands };
}

function privateChat(): { ctx: Context; reply: jest.Mock } {
  const reply = jest.fn(() => Promise.resolve());
  const ctx = {
    chat: { id: 100, type: 'private' },
    from: { id: 100 },
    reply,
  } as unknown as Context;
  return { ctx, reply };
}

function serviceWith(miniAppUrl: string | null): TelegramBotService {
  return new TelegramBotService(
    { get: () => undefined } as unknown as ConfigService,
    {} as TelegramCommandsService,
    {} as FundReceiptsService,
    new MiniAppConfig({
      get: () => miniAppUrl ?? undefined,
    } as unknown as ConfigService),
    {
      textsForTelegramUser: () => Promise.resolve(kpdTexts('ru')),
    } as unknown as KpdFollowupService,
    {} as UsersService,
    {
      findByTelegramChatId: () => Promise.resolve({ language: 'ru' }),
    } as unknown as AccountsService,
  );
}

async function run(
  miniAppUrl: string | null,
  command: string,
): Promise<jest.Mock> {
  const { bot, commands } = recordingBot();
  serviceWith(miniAppUrl)['registerCommands'](bot);
  const handler = commands.get(command);
  if (handler === undefined) throw new Error(`/${command} не зарегистрирована`);
  const { ctx, reply } = privateChat();
  await handler(ctx);
  return reply;
}

// Mini App, открытый кнопкой reply-клавиатуры, не получает initData —
// войти ему нечем. Поэтому обе команды отвечают inline-кнопкой.
describe('TelegramBotService — /day и /chat открывают Mini App', () => {
  const URL = 'https://ssi-dev.com/app';

  it('/day — inline-кнопка сразу на сегодняшний КПД', async () => {
    const reply = await run(URL, 'day');
    expect(reply).toHaveBeenCalledWith(kpdTexts('ru').BOT_DAY_PROMPT, {
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: 'Написать КПД',
              web_app: { url: 'https://ssi-dev.com/app?to=%2Fkpd%2Ftoday' },
            },
          ],
        ],
      },
    });
  });

  it('/chat — inline-кнопка сразу на чаты', async () => {
    const reply = await run(URL, 'chat');
    expect(reply).toHaveBeenCalledWith(expect.any(String), {
      reply_markup: {
        inline_keyboard: [
          [
            expect.objectContaining({
              web_app: { url: 'https://ssi-dev.com/app?to=%2Fchats' },
            }),
          ],
        ],
      },
    });
  });

  it('без адреса Mini App /day отвечает без кнопки', async () => {
    const reply = await run(null, 'day');
    expect(reply).toHaveBeenCalledWith(kpdTexts('ru').BOT_DAY_PROMPT);
  });
});
