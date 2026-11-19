import { Test } from '@nestjs/testing';
import { KpdFollowupService } from './kpd-followup.service';
import { KpdService } from './kpd.service';
import {
  BOT_ALREADY_REPORTED,
  BOT_REPORT_SAVED,
  BOT_VIDEO_ONLY,
} from './kpd.texts';
import { BOT_VIDEO_ONLY as KY_VIDEO_ONLY } from '../common/i18n/kpd.ky';
import { BOT_REPORT_SAVED as KY_REPORT_SAVED } from '../common/i18n/kpd.ky';
import { BOT_MENU_BUTTON as KY_MENU_BUTTON } from '../common/i18n/kpd.ky';
import { BOT_MENU_BUTTON as RU_MENU_BUTTON } from './kpd.texts';

const REPORT = 'Съездил в район, принял двенадцать заявлений и закрыл три';

describe('KpdFollowupService', () => {
  let service: KpdFollowupService;
  const kpd = {
    findAccountByTelegramId: jest.fn(),
    findReport: jest.fn(),
    saveReport: jest.fn(),
    linkedTelegramChats: jest.fn(),
  };

  beforeEach(async () => {
    for (const mock of Object.values(kpd)) mock.mockReset();
    kpd.findReport.mockResolvedValue(null);
    kpd.saveReport.mockResolvedValue({ id: 1 });
    kpd.linkedTelegramChats.mockResolvedValue([]);

    const module = await Test.createTestingModule({
      providers: [KpdFollowupService, { provide: KpdService, useValue: kpd }],
    }).compile();

    service = module.get(KpdFollowupService);
  });

  it('записывает присланный текст как КПД за сегодня', async () => {
    kpd.findAccountByTelegramId.mockResolvedValue({ id: 7, language: 'ru' });

    const result = await service.handleText(100, REPORT);

    expect(result).toEqual({ handled: true, reply: BOT_REPORT_SAVED });
    const [saved] = kpd.saveReport.mock.calls[0] as [{ day: string }];
    expect(saved.day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  // Человек мог прислать вдогонку уточнение в одно слово. Затереть им отчёт на
  // полстраницы — потеря, о которой он узнает не скоро.
  it('второе сообщение не переписывает уже написанный КПД', async () => {
    kpd.findAccountByTelegramId.mockResolvedValue({ id: 7, language: 'ru' });
    kpd.findReport.mockResolvedValue({ id: 1, report: 'длинный отчёт' });

    const result = await service.handleText(100, 'ещё забыл сказать');

    expect(result).toEqual({ handled: true, reply: BOT_ALREADY_REPORTED });
    expect(kpd.saveReport).not.toHaveBeenCalled();
  });

  // Бот отвечает на языке сотрудника: он и напоминание получал на нём же.
  it('отвечает на языке карточки', async () => {
    kpd.findAccountByTelegramId.mockResolvedValue({ id: 7, language: 'ky' });

    const result = await service.handleText(100, REPORT);

    expect(result.reply).toBe(KY_REPORT_SAVED);
  });

  // КПД судисполнителя — видео с выезда. Отказ раньше проверки «уже записан»:
  // иначе ответ подсказал бы, что текст здесь принимается.
  it('судисполнителю отвечает, что КПД сдаётся видео, и ничего не пишет', async () => {
    kpd.findAccountByTelegramId.mockResolvedValue({
      id: 7,
      language: 'ru',
      position: 'Сот аткаруучу',
    });
    kpd.findReport.mockResolvedValue({ id: 1, report: 'старый текст' });

    const result = await service.handleText(100, REPORT);

    expect(result).toEqual({ handled: true, reply: BOT_VIDEO_ONLY });
    expect(kpd.findReport).not.toHaveBeenCalled();
    expect(kpd.saveReport).not.toHaveBeenCalled();
  });

  it('отказ судисполнителю — на языке карточки', async () => {
    kpd.findAccountByTelegramId.mockResolvedValue({
      id: 7,
      language: 'ky',
      position: 'Сот аткаруучунун м.а.',
    });

    const result = await service.handleText(100, REPORT);

    expect(result.reply).toBe(KY_VIDEO_ONLY);
  });

  it('чужому чату не отвечает вовсе', async () => {
    kpd.findAccountByTelegramId.mockResolvedValue(null);

    expect(await service.handleText(100, REPORT)).toEqual({ handled: false });
    expect(kpd.saveReport).not.toHaveBeenCalled();
  });

  it('пустое сообщение пропускает дальше по цепочке обработчиков', async () => {
    expect(await service.handleText(100, '   ')).toEqual({ handled: false });
    expect(kpd.findAccountByTelegramId).not.toHaveBeenCalled();
  });
});

describe('KpdFollowupService — чаты для кнопки меню', () => {
  let service: KpdFollowupService;
  const kpd = { linkedTelegramChats: jest.fn() };

  beforeEach(async () => {
    kpd.linkedTelegramChats.mockReset();
    const module = await Test.createTestingModule({
      providers: [KpdFollowupService, { provide: KpdService, useValue: kpd }],
    }).compile();
    service = module.get(KpdFollowupService);
  });

  it('даёт подпись кнопки на языке владельца чата', async () => {
    kpd.linkedTelegramChats.mockResolvedValue([
      { chatId: '100', language: 'ru' },
      { chatId: '200', language: 'ky' },
    ]);

    const chats = await service.chatsForMenuButton();

    expect(chats.map((chat) => chat.chatId)).toEqual([100, 200]);
    expect(chats[0].texts.BOT_MENU_BUTTON).toBe(RU_MENU_BUTTON);
    expect(chats[1].texts.BOT_MENU_BUTTON).toBe(KY_MENU_BUTTON);
  });

  // Незаполненный язык — обычное состояние старой карточки, а не повод остаться
  // без кнопки: русский тут дефолт по документированному контракту kpdTexts.
  it('без языка в карточке подписывает кнопку по-русски', async () => {
    kpd.linkedTelegramChats.mockResolvedValue([
      { chatId: '100', language: null },
    ]);

    const [chat] = await service.chatsForMenuButton();

    expect(chat.texts.BOT_MENU_BUTTON).toBe(RU_MENU_BUTTON);
  });

  // chatId лежит в базе строкой, и мусор в ней встречается: пустое поле после
  // ручной правки, остаток чужого формата. Отдать такое в Bot API — получить
  // ошибку на каждом старте вместо кнопки.
  it('пропускает записи, из которых не выходит номер чата', async () => {
    kpd.linkedTelegramChats.mockResolvedValue([
      { chatId: '100', language: 'ru' },
      { chatId: '', language: 'ru' },
      { chatId: 'не число', language: 'ru' },
      { chatId: '0', language: 'ru' },
    ]);

    const chats = await service.chatsForMenuButton();

    expect(chats.map((chat) => chat.chatId)).toEqual([100]);
  });
});
