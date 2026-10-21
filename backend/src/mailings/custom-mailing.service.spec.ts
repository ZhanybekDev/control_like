import { NotificationChannelService } from '../notifications/notification-channel.service';
import {
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { FindOperator } from 'typeorm';
import { CustomMailingService } from './custom-mailing.service';
import { CustomMailing } from './entities/custom-mailing.entity';
import { MailingRecipientsService } from './mailing-recipients.service';

const mailing = (over: Partial<CustomMailing> = {}): CustomMailing =>
  ({
    id: 1,
    title: 'Собрание',
    body: 'Завтра в 10:00 собрание в актовом зале',
    audienceKind: 'all',
    roleCodes: [],
    subdivisions: [],
    status: 'draft',
    scheduledAt: null,
    sentAt: null,
    audienceCount: 0,
    reachableCount: 0,
    sentCount: 0,
    failedCount: 0,
    createdById: 7,
    createdAt: new Date('2026-08-27T06:00:00Z'),
    updatedAt: new Date('2026-08-27T06:00:00Z'),
    ...over,
  }) as CustomMailing;

const input = (over: Record<string, unknown> = {}) => ({
  title: 'Собрание',
  body: 'Завтра в 10:00 собрание в актовом зале',
  audienceKind: 'all' as const,
  roleCodes: [],
  subdivisions: [],
  scheduledDate: null,
  scheduledTime: null,
  ...over,
});

describe('CustomMailingService', () => {
  let service: CustomMailingService;
  let repo: {
    find: jest.Mock;
    findOneBy: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
  };
  let recipients: { audienceFor: jest.Mock };
  let sender: {
    isConfigured: jest.Mock;
    sendReminders: jest.Mock;
    canReach: jest.Mock;
  };

  beforeEach(async () => {
    repo = {
      find: jest.fn().mockResolvedValue([]),
      findOneBy: jest.fn(),
      create: jest.fn((data: Partial<CustomMailing>) => mailing(data)),
      save: jest.fn((row: CustomMailing) => Promise.resolve(row)),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    recipients = { audienceFor: jest.fn().mockResolvedValue([]) };
    sender = {
      canReach: jest.fn(
        (person: { chatId: string | null; pushEnabled?: boolean }) =>
          person.chatId !== null || person.pushEnabled === true,
      ),
      isConfigured: jest.fn().mockReturnValue(true),
      sendReminders: jest.fn().mockResolvedValue({ sent: 2, failed: 0 }),
    };

    const module = await Test.createTestingModule({
      providers: [
        CustomMailingService,
        { provide: getRepositoryToken(CustomMailing), useValue: repo },
        { provide: MailingRecipientsService, useValue: recipients },
        { provide: NotificationChannelService, useValue: sender },
      ],
    }).compile();

    service = module.get(CustomMailingService);
  });

  describe('сохранение', () => {
    it('пустой текст не сохраняется', async () => {
      await expect(
        service.create(input({ body: '   ' }), 7),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repo.save).not.toHaveBeenCalled();
    });

    /**
     * Пустой набор — это «никого», а не «всем».
     *
     * Иначе снятая по недосмотру галочка отправляла бы письмо всей организации:
     * ровно это уже было граблями в подписках системных рассылок.
     */
    it('«выбранным» без единой роли и подразделения — ошибка, а не «всем»', async () => {
      await expect(
        service.create(input({ audienceKind: 'filtered' }), 7),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('время в прошлом отклоняется', async () => {
      await expect(
        service.create(
          input({ scheduledDate: '2020-01-01', scheduledTime: '09:00' }),
          7,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    // Половина ввода — ошибка, а не «подставим полночь»: подставленное значение
    // отправило бы письмо не тогда, когда человек рассчитывал.
    // 31 февраля движок не отвергает, а переносит на 3 марта: рассылка ушла бы
    // в другой день, и человек узнал бы об этом из полученного письма.
    it('несуществующая дата отклоняется, а не переезжает', async () => {
      await expect(
        service.create(
          input({ scheduledDate: '2030-02-31', scheduledTime: '19:00' }),
          7,
        ),
      ).rejects.toThrow('Такой даты нет');
    });

    it('дата без времени — ошибка', async () => {
      await expect(
        service.create(input({ scheduledDate: '2030-01-01' }), 7),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('со временем в будущем рассылка становится запланированной', async () => {
      const created = await service.create(
        input({ scheduledDate: '2030-05-17', scheduledTime: '19:00' }),
        7,
      );

      expect(created.status).toBe('scheduled');
    });

    /**
     * «19:00» — это 19:00 в Бишкеке, а не в зоне браузера автора.
     *
     * Тесты идут под `TZ=UTC`, и наивный разбор дал бы 19:00 UTC — на шесть
     * часов позже задуманного. Ровно так промахнулся бы администратор, уехавший
     * с ноутбуком.
     */
    it('введённое время читается по зоне приложения, а не по зоне сервера', async () => {
      const created = await service.create(
        input({ scheduledDate: '2030-05-17', scheduledTime: '19:00' }),
        7,
      );

      expect(created.scheduledAt).toBe('2030-05-17T13:00:00.000Z');
    });

    it('без времени остаётся черновиком', async () => {
      const created = await service.create(input(), 7);

      expect(created.status).toBe('draft');
    });

    it('отправленную нельзя изменить или удалить', async () => {
      repo.findOneBy.mockResolvedValue(mailing({ status: 'sent' }));

      await expect(service.update(1, input())).rejects.toBeInstanceOf(
        ConflictException,
      );
      await expect(service.remove(1)).rejects.toBeInstanceOf(ConflictException);
      expect(repo.delete).not.toHaveBeenCalled();
    });
  });

  describe('отправка по кнопке', () => {
    it('шлёт текст всем, у кого есть чат с ботом', async () => {
      repo.findOneBy.mockResolvedValue(mailing());
      recipients.audienceFor.mockResolvedValue([
        { accountId: 1, chatId: '100' },
        { accountId: 2, chatId: '200' },
      ]);

      const sent = await service.sendNow(1);

      expect(sender.sendReminders).toHaveBeenCalledWith([
        {
          accountId: 1,
          chatId: '100',
          text: 'Завтра в 10:00 собрание в актовом зале',
          title: 'Собрание',
        },
        {
          accountId: 2,
          chatId: '200',
          text: 'Завтра в 10:00 собрание в актовом зале',
          title: 'Собрание',
        },
      ]);
      expect(sent.status).toBe('sent');
      expect(sent.sentCount).toBe(2);
    });

    // «Человека это касается» и «ему есть куда написать» — разные числа, и
    // администратор должен видеть оба, иначе «отправлено 2» из четверых читается
    // как потеря.
    it('считает отдельно аудиторию и тех, до кого можно дописаться', async () => {
      repo.findOneBy.mockResolvedValue(mailing());
      recipients.audienceFor.mockResolvedValue([
        { accountId: 1, chatId: '100' },
        { accountId: 2, chatId: null },
        { accountId: 3, chatId: null },
      ]);
      sender.sendReminders.mockResolvedValue({ sent: 1, failed: 0 });

      const sent = await service.sendNow(1);

      expect(sent.audienceCount).toBe(3);
      expect(sent.reachableCount).toBe(1);
      expect(sent.sentCount).toBe(1);
    });

    it('доставляет пользователю с Push без Telegram и учитывает его в доступных', async () => {
      repo.findOneBy.mockResolvedValue(mailing());
      recipients.audienceFor.mockResolvedValue([
        { accountId: 3, chatId: null, pushEnabled: true },
      ]);
      sender.sendReminders.mockResolvedValue({ sent: 1, failed: 0 });
      const sent = await service.sendNow(1);
      expect(sent.reachableCount).toBe(1);
      expect(sent.sentCount).toBe(1);
      expect(sender.sendReminders).toHaveBeenCalledWith([
        expect.objectContaining({ accountId: 3, chatId: null }),
      ]);
    });

    it('без получателей отвечает отказом и не трогает статус', async () => {
      repo.findOneBy.mockResolvedValue(mailing());
      recipients.audienceFor.mockResolvedValue([]);

      await expect(service.sendNow(1)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(repo.update).not.toHaveBeenCalled();
      expect(sender.sendReminders).not.toHaveBeenCalled();
    });

    it('при ненастроенном боте отвечает явно, а не отправляет ноль', async () => {
      repo.findOneBy.mockResolvedValue(mailing());
      sender.isConfigured.mockReturnValue(false);

      await expect(service.sendNow(1)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(repo.update).not.toHaveBeenCalled();
    });

    /**
     * Крон и кнопка могут прийти в одну секунду.
     *
     * Выигрывает тот, чей `UPDATE` затронул строку. Проигравший обязан молчать:
     * иначе сотрудники получат одно и то же письмо дважды.
     */
    it('проигравший гонку не шлёт ничего', async () => {
      repo.findOneBy.mockResolvedValue(mailing());
      recipients.audienceFor.mockResolvedValue([
        { accountId: 1, chatId: '100' },
      ]);
      repo.update.mockResolvedValue({ affected: 0 });

      await expect(service.sendNow(1)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(sender.sendReminders).not.toHaveBeenCalled();
    });

    it('уже отправленную второй раз не шлёт', async () => {
      repo.findOneBy.mockResolvedValue(mailing({ status: 'sent' }));

      await expect(service.sendNow(1)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(sender.sendReminders).not.toHaveBeenCalled();
    });

    /**
     * Письма уже у людей — вернуть строку в очередь нельзя.
     *
     * Не записался только итог. Возврат в `scheduled` означал бы, что через
     * минуту крон отправит то же самое всей компании второй раз, — а это худшее
     * из возможного.
     */
    it('упавшая запись итога не возвращает рассылку в очередь', async () => {
      repo.findOneBy.mockResolvedValue(
        mailing({
          status: 'scheduled',
          scheduledAt: new Date(Date.now() + 3_600_000),
        }),
      );
      recipients.audienceFor.mockResolvedValue([
        { accountId: 1, chatId: '100' },
      ]);
      repo.save.mockRejectedValueOnce(new Error('база недоступна'));

      await expect(service.sendNow(1)).rejects.toThrow('база недоступна');
      // Единственный update — захват строки. Возврата статуса не было.
      expect(repo.update).toHaveBeenCalledTimes(1);
      const [, patch] = repo.update.mock.calls[0] as [
        unknown,
        { status: string },
      ];
      expect(patch).toEqual({ status: 'sending' });
    });

    it('сбой отправки возвращает рассылку в прежнее состояние', async () => {
      repo.findOneBy.mockResolvedValue(
        mailing({
          status: 'scheduled',
          scheduledAt: new Date(Date.now() + 3_600_000),
        }),
      );
      recipients.audienceFor.mockResolvedValue([
        { accountId: 1, chatId: '100' },
      ]);
      sender.sendReminders.mockRejectedValue(new Error('сеть недоступна'));

      await expect(service.sendNow(1)).rejects.toThrow('сеть недоступна');
      // Второй вызов update — возврат из `sending`: иначе строка застряла бы в
      // нём навсегда и не досталась бы ни крону, ни кнопке.
      expect(repo.update).toHaveBeenLastCalledWith(1, { status: 'scheduled' });
    });
  });

  describe('отправка по расписанию', () => {
    const now = new Date('2026-08-27T10:00:00Z');

    it('берёт наступившие и не берёт будущие', async () => {
      await service.dispatchDue(now);

      const [{ where }] = repo.find.mock.calls[0] as [
        { where: { status: string; scheduledAt: FindOperator<Date> } },
      ];
      expect(where.status).toBe('scheduled');
      // LessThanOrEqual, а не равенство: тик, пришедшийся на перезапуск
      // контейнера, иначе потерял бы рассылку навсегда.
      expect(where.scheduledAt.type).toBe('lessThanOrEqual');
      expect(where.scheduledAt.value).toEqual(now);
    });

    it('просроченная уходит на первом же тике после простоя', async () => {
      repo.find.mockResolvedValue([
        mailing({
          status: 'scheduled',
          scheduledAt: new Date('2026-08-27T09:00:00Z'),
        }),
      ]);
      recipients.audienceFor.mockResolvedValue([
        { accountId: 1, chatId: '100' },
      ]);

      await expect(service.dispatchDue(now)).resolves.toBe(1);
      expect(sender.sendReminders).toHaveBeenCalled();
    });

    it('при ненастроенном боте ничего не шлёт и не делает вид, что отправил', async () => {
      repo.find.mockResolvedValue([mailing({ status: 'scheduled' })]);
      sender.isConfigured.mockReturnValue(false);

      await expect(service.dispatchDue(now)).resolves.toBe(0);
      expect(repo.update).not.toHaveBeenCalled();
    });

    // Роль удалили или людей отключили уже после планирования. Оставить строку в
    // `scheduled` нельзя — крон дёргал бы её каждую минуту; ноль в счётчиках
    // виден на странице.
    it('опустевшую аудиторию закрывает нулями, а не крутит вечно', async () => {
      repo.find.mockResolvedValue([mailing({ status: 'scheduled' })]);
      recipients.audienceFor.mockResolvedValue([]);

      await expect(service.dispatchDue(now)).resolves.toBe(0);
      expect(sender.sendReminders).not.toHaveBeenCalled();
      const [saved] = repo.save.mock.calls[0] as [CustomMailing];
      expect(saved.status).toBe('sent');
      expect(saved.audienceCount).toBe(0);
    });

    /**
     * Одна сломанная строка не задерживает очередь.
     *
     * Иначе рассылка, которая падает каждый раз, блокировала бы все следующие
     * на каждом тике — и молча, потому что крон никто не смотрит.
     */
    it('падение на одной рассылке не мешает следующей', async () => {
      repo.find.mockResolvedValue([
        mailing({ id: 1, status: 'scheduled' }),
        mailing({ id: 2, status: 'scheduled', title: 'Вторая' }),
      ]);
      recipients.audienceFor.mockResolvedValue([
        { accountId: 1, chatId: '100' },
      ]);
      sender.sendReminders
        .mockRejectedValueOnce(new Error('сеть недоступна'))
        .mockResolvedValueOnce({ sent: 1, failed: 0 });

      await expect(service.dispatchDue(now)).resolves.toBe(1);
      expect(sender.sendReminders).toHaveBeenCalledTimes(2);
    });

    it('строку, уже занятую кнопкой, пропускает', async () => {
      repo.find.mockResolvedValue([mailing({ status: 'scheduled' })]);
      // Получатели есть — значит единственное, что мешает отправке, это
      // проигранный захват строки. Без этой строки тест проходил бы и на
      // сломанном захвате: пустая аудитория остановила бы отправку сама.
      recipients.audienceFor.mockResolvedValue([
        { accountId: 1, chatId: '100' },
      ]);
      repo.update.mockResolvedValue({ affected: 0 });

      await expect(service.dispatchDue(now)).resolves.toBe(0);
      expect(sender.sendReminders).not.toHaveBeenCalled();
    });
  });

  /**
   * Контейнер пересобирается каждым деплоем, и попасть в окно отправки можно.
   * Сама строка из `sending` не выберется: ни крон, ни кнопка такой статус не
   * берут.
   */
  describe('разбор завалов при старте', () => {
    it('прерванную отправку возвращает в черновики', async () => {
      repo.update.mockResolvedValue({ affected: 2 });

      await service.onModuleInit();

      expect(repo.update).toHaveBeenCalledWith(
        { status: 'sending' },
        { status: 'draft', scheduledAt: null },
      );
    });

    // Дослать автоматически нельзя: неизвестно, сколько успело уйти, и повтор
    // означал бы второе письмо тем, кто его уже получил.
    it('ничего не досылает сам', async () => {
      repo.update.mockResolvedValue({ affected: 1 });

      await service.onModuleInit();

      expect(sender.sendReminders).not.toHaveBeenCalled();
    });
  });

  describe('отмена', () => {
    it('возвращает запланированную в черновики и снимает время', async () => {
      repo.findOneBy.mockResolvedValue(
        mailing({ status: 'scheduled', scheduledAt: new Date() }),
      );

      const cancelled = await service.cancel(1);

      expect(cancelled.status).toBe('draft');
      expect(cancelled.scheduledAt).toBeNull();
    });

    it('черновик отменять нечего', async () => {
      repo.findOneBy.mockResolvedValue(mailing({ status: 'draft' }));

      await expect(service.cancel(1)).rejects.toBeInstanceOf(ConflictException);
    });
  });
  it('частичная доставка фиксируется как завершённая и не отправляется заново', async () => {
    const record = mailing();
    repo.findOneBy.mockResolvedValue(record);
    recipients.audienceFor.mockResolvedValue([
      { accountId: 1, chatId: '100' },
      { accountId: 2, chatId: null, pushEnabled: true },
      { accountId: 3, chatId: '300' },
    ]);
    sender.sendReminders.mockResolvedValue({ sent: 2, failed: 1 });
    const result = await service.sendNow(1);
    expect(result).toMatchObject({
      status: 'sent',
      sentCount: 2,
      failedCount: 1,
    });
    repo.findOneBy.mockResolvedValue({ ...record, status: 'sent' });
    await expect(service.sendNow(1)).rejects.toThrow(
      'Эта рассылка уже отправлена',
    );
    expect(sender.sendReminders).toHaveBeenCalledTimes(1);
  });
});
