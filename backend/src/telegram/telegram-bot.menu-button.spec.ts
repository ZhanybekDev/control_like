import { ConfigService } from '@nestjs/config';
import type { Bot } from 'grammy';
import { FundReceiptsService } from '../fund/fund-receipts.service';
import { MiniAppConfig } from '../miniapp/miniapp.config';
import { KpdFollowupService } from '../kpd/kpd-followup.service';
import { UsersService } from '../users/users.service';
import { TelegramCommandsService } from './telegram-commands.service';
import { TelegramBotService } from './telegram-bot.service';
import { kpdTexts } from '../common/i18n/kpd-texts';
import { BOT_MENU_BUTTON } from './../kpd/kpd.texts';

const MINI_APP_URL = 'https://ssi-dev.com/app';

function fakeBot() {
  const setChatMenuButton = jest.fn(() => Promise.resolve(true));
  return {
    bot: { api: { setChatMenuButton } } as unknown as Bot,
    setChatMenuButton,
  };
}

function serviceWith(
  miniAppUrl: string | null,
  chatsForMenuButton: jest.Mock,
): TelegramBotService {
  return new TelegramBotService(
    { get: () => undefined } as unknown as ConfigService,
    {} as TelegramCommandsService,
    {} as FundReceiptsService,
    { url: miniAppUrl } as unknown as MiniAppConfig,
    { chatsForMenuButton } as unknown as KpdFollowupService,
    {} as UsersService,
  );
}

// Кнопка меню живёт на стороне Telegram и переживает деплой. При переходе с
// учёта присутствия на КПД адрес Mini App сменился, но у 43 из 45 сотрудников
// осталась персональная кнопка на удалённый /checkin — открывался пустой экран.
describe('TelegramBotService — кнопка меню', () => {
  it('ставит кнопку каждому привязанному чату, а не только дефолтную', async () => {
    const { bot, setChatMenuButton } = fakeBot();
    const chats = jest.fn().mockResolvedValue([
      { chatId: 100, texts: kpdTexts('ru') },
      { chatId: 200, texts: kpdTexts('ru') },
    ]);
    const service = serviceWith(MINI_APP_URL, chats);

    await service['syncMenuButtons'](bot);

    expect(setChatMenuButton).toHaveBeenCalledTimes(2);
    expect(setChatMenuButton.mock.calls.map(([call]) => call)).toEqual([
      {
        chat_id: 100,
        menu_button: {
          type: 'web_app',
          text: BOT_MENU_BUTTON,
          web_app: { url: MINI_APP_URL },
        },
      },
      {
        chat_id: 200,
        menu_button: {
          type: 'web_app',
          text: BOT_MENU_BUTTON,
          web_app: { url: MINI_APP_URL },
        },
      },
    ]);
  });

  // Раньше при пустом адресе метод молча выходил — и оставлял сотруднику
  // кнопку на страницу, которой больше нет. Отсутствие Mini App должно
  // возвращать обычный список команд, а не консервировать прошлый адрес.
  it('без адреса Mini App возвращает чату список команд', async () => {
    const { bot, setChatMenuButton } = fakeBot();
    const chats = jest
      .fn()
      .mockResolvedValue([{ chatId: 100, texts: kpdTexts('ru') }]);
    const service = serviceWith(null, chats);

    await service['syncMenuButtons'](bot);

    expect(setChatMenuButton).toHaveBeenCalledWith({
      chat_id: 100,
      menu_button: { type: 'commands' },
    });
  });

  // Один недоступный чат (сотрудник заблокировал бота) не должен обрывать
  // раскатку — иначе кнопку не получат все, кто стоит в списке за ним. И число
  // отказов обязано попасть в лог: «обновлено 1 из 2» и «обновлено 2 из 2»
  // должны выглядеть по-разному, иначе следующий разъезд найдут сотрудники.
  it('продолжает раскатку после отказа и называет число неудач', async () => {
    const { bot, setChatMenuButton } = fakeBot();
    setChatMenuButton
      .mockRejectedValueOnce(new Error('bot was blocked by the user'))
      .mockResolvedValue(true);
    const chats = jest.fn().mockResolvedValue([
      { chatId: 100, texts: kpdTexts('ru') },
      { chatId: 200, texts: kpdTexts('ru') },
    ]);
    const service = serviceWith(MINI_APP_URL, chats);
    const warn = jest
      .spyOn(service['logger'], 'warn')
      .mockImplementation(() => undefined);

    await service['syncMenuButtons'](bot);

    expect(setChatMenuButton).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('обновлена в 1 чатах из 2, не удалось в 1'),
    );
  });

  // База может быть недоступна ровно в момент старта. Кнопка — удобство: за неё
  // не валят бота, но и терять её молча нельзя.
  it('не роняет старт, когда список чатов не пришёл', async () => {
    const { bot, setChatMenuButton } = fakeBot();
    const chats = jest.fn().mockRejectedValue(new Error('connection refused'));
    const service = serviceWith(MINI_APP_URL, chats);

    await expect(service['syncMenuButtons'](bot)).resolves.toBeUndefined();
    expect(setChatMenuButton).not.toHaveBeenCalled();
  });
});
