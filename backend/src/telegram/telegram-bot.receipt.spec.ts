import { ConfigService } from '@nestjs/config';
import type { Context } from 'grammy';
import { FundReceiptsService } from '../fund/fund-receipts.service';
import { TelegramCommandsService } from './telegram-commands.service';
import { TelegramBotService } from './telegram-bot.service';

// Минимальный ctx: хендлеру нужны только тип чата, его id, getFile и reply.
function fakeContext({
  chatType,
  chatId = 100,
}: {
  chatType: 'private' | 'group' | 'supergroup';
  chatId?: number;
}) {
  const reply = jest.fn(() => Promise.resolve());
  const getFile = jest.fn(() =>
    Promise.resolve({ file_path: 'photos/file_1.jpg' }),
  );
  return {
    ctx: {
      chat: { id: chatId, type: chatType },
      getFile,
      reply,
    } as unknown as Context,
    reply,
    getFile,
  };
}

describe('TelegramBotService — приём чека', () => {
  let service: TelegramBotService;
  const record = jest.fn(() =>
    Promise.resolve({ status: 'recorded' as const, period: '2026-08' }),
  );

  beforeEach(() => {
    record.mockClear();
    service = new TelegramBotService(
      { get: () => undefined } as unknown as ConfigService,
      {} as TelegramCommandsService,
      { record } as unknown as FundReceiptsService,
    );
    global.fetch = jest.fn(() =>
      Promise.resolve(new Response(new Uint8Array([1, 2, 3]), { status: 200 })),
    );
  });

  // Бот сидит в группах (TELEGRAM_ALLOWED_GROUP_IDS, команда /comments). Без
  // guard'а любое фото оттуда пошло бы в приём чеков, id группы не совпал бы ни
  // с одним аккаунтом, и бот ответил бы «неизвестный отправитель» в саму группу
  // на каждую картинку.
  it('should ignore a photo posted in a group entirely', async () => {
    const { ctx, reply, getFile } = fakeContext({ chatType: 'group' });

    await service.handleReceiptPhoto(ctx);

    expect(record).not.toHaveBeenCalled();
    expect(reply).not.toHaveBeenCalled();
    expect(getFile).not.toHaveBeenCalled();
  });

  it('should ignore a photo posted in a supergroup as well', async () => {
    const { ctx, reply } = fakeContext({ chatType: 'supergroup' });

    await service.handleReceiptPhoto(ctx);

    expect(record).not.toHaveBeenCalled();
    expect(reply).not.toHaveBeenCalled();
  });

  it('should record a photo sent in a private chat', async () => {
    const { ctx, reply } = fakeContext({ chatType: 'private', chatId: 555 });

    await service.handleReceiptPhoto(ctx);

    expect(record).toHaveBeenCalledWith(
      '555',
      expect.any(Buffer),
      'image/jpeg',
      expect.any(Date),
    );
    expect(reply).toHaveBeenCalledWith(expect.stringContaining('2026-08'));
  });

  it('should tell the sender when the download fails instead of staying silent', async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve(new Response(null, { status: 500 })),
    );
    const { ctx, reply } = fakeContext({ chatType: 'private' });

    await service.handleReceiptPhoto(ctx);

    expect(record).not.toHaveBeenCalled();
    expect(reply).toHaveBeenCalledWith(
      expect.stringContaining('Не удалось скачать'),
    );
  });
});
