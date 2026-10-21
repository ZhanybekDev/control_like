import { ConfigService } from '@nestjs/config';
import { TelegramSenderService } from './telegram-sender.service';

// Подменяем сам транспорт: сервис создаёт `new Api(token)` в конструкторе, и
// подсунуть двойника иначе некуда. Ставится до импорта grammY самим сервисом.
const sendMessage = jest.fn();
jest.mock('grammy', () => ({
  Api: jest.fn().mockImplementation(() => ({ sendMessage })),
  InputFile: jest.fn(),
}));

const tooManyRequests = (retryAfter: number): Error =>
  Object.assign(new Error('Too Many Requests'), {
    parameters: { retry_after: retryAfter },
  });

const senderWithToken = (): TelegramSenderService =>
  new TelegramSenderService({
    get: () => 'test-token',
  } as unknown as ConfigService);

describe('TelegramSenderService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  /** Прокрутить очередь таймеров, пока обещание не завершится. */
  const settle = async <T>(promise: Promise<T>): Promise<T> => {
    const done = promise.then((value) => value);
    await jest.runAllTimersAsync();
    return done;
  };

  it('без токена не шлёт и не делает вид, что отправил', async () => {
    const sender = new TelegramSenderService({
      get: () => undefined,
    } as unknown as ConfigService);

    await expect(
      sender.sendReminders([{ chatId: '100', text: 'привет' }]),
    ).resolves.toEqual({ sent: 0, failed: 0 });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  /**
   * 429 без повтора уходил в `failed`, и веерная рассылка отчитывалась
   * «отправлено 37 из 40» без всякой причины: администратор видел потерю и не
   * мог понять, чья она.
   */
  it('повторяет отправку, когда Telegram попросил подождать', async () => {
    sendMessage
      .mockRejectedValueOnce(tooManyRequests(2))
      .mockResolvedValueOnce({});
    const sender = senderWithToken();

    const result = await settle(
      sender.sendReminders([{ chatId: '100', text: 'привет' }]),
    );

    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(result).toEqual({ sent: 1, failed: 0 });
  });

  it('повтор ровно один — второй отказ честно считается потерей', async () => {
    sendMessage.mockRejectedValue(tooManyRequests(1));
    const sender = senderWithToken();

    const result = await settle(
      sender.sendReminders([{ chatId: '100', text: 'привет' }]),
    );

    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(result).toEqual({ sent: 0, failed: 1 });
  });

  // Больше пяти минут ожидания — это не всплеск, а меры против рассылки. Ждать
  // столько внутри запроса бессмысленно, и притворяться, что письмо ушло, тоже.
  it('слишком долгую паузу не выжидает', async () => {
    sendMessage.mockRejectedValue(tooManyRequests(3600));
    const sender = senderWithToken();

    const result = await settle(
      sender.sendReminders([{ chatId: '100', text: 'привет' }]),
    );

    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ sent: 0, failed: 1 });
  });

  it('обычную ошибку не повторяет', async () => {
    sendMessage.mockRejectedValue(new Error('chat not found'));
    const sender = senderWithToken();

    const result = await settle(
      sender.sendReminders([{ chatId: '100', text: 'привет' }]),
    );

    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ sent: 0, failed: 1 });
  });
  it.each([400, 403, 429])(
    'передаёт подтверждённый отказ %s для резервного канала',
    async (code) => {
      sendMessage.mockRejectedValue(
        Object.assign(new Error('rejected'), { error_code: code }),
      );
      const result = await settle(
        senderWithToken().sendReminders(
          [{ chatId: '100', text: 'проверка' }],
          true,
        ),
      );
      expect(result).toEqual({
        sent: 0,
        failed: 1,
        failures: [{ chatId: '100', definite: true }],
      });
    },
  );

  it('сетевой сбой имеет неизвестный исход и не разрешает дубль', async () => {
    sendMessage.mockRejectedValue(new Error('connection reset'));
    const result = await settle(
      senderWithToken().sendReminders(
        [{ chatId: '100', text: 'проверка' }],
        true,
      ),
    );
    expect(result).toEqual({
      sent: 0,
      failed: 1,
      failures: [{ chatId: '100', definite: false }],
    });
  });
});
