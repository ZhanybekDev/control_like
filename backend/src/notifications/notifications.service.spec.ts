import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { RealtimeService } from '../realtime/realtime.service';
import { ServerEvent } from '../realtime/realtime.events';
import { Notification } from './notification.entity';
import { NotificationsConfig } from './notifications.config';
import {
  NotificationsService,
  type NotificationInput,
} from './notifications.service';
import { WebPushService } from './web-push.service';

const ROW: Notification = {
  id: 9,
  userId: 5,
  kind: 'chat_message',
  groupKey: 'chat:30',
  title: 'Каб. 3 · Бухгалтерия',
  body: 'Анна: Акты готовы',
  link: '/chats/3',
  count: 1,
  readAt: null,
  tgDigestDueAt: null,
  tgDigestSentAt: null,
  createdAt: new Date('2026-09-28T10:00:00Z'),
  updatedAt: new Date('2026-09-28T10:00:00Z'),
};

const MESSAGE: NotificationInput = {
  userId: 5,
  kind: 'chat_message',
  groupKey: 'chat:30',
  title: ROW.title,
  body: ROW.body,
  link: ROW.link,
  roomId: 30,
};

describe('NotificationsService.push — куда доставить', () => {
  let service: NotificationsService;

  const presence = {
    isViewingRoom: jest.fn(() => false),
    hasVisible: jest.fn(() => false),
    isOnline: jest.fn(() => false),
  };
  const realtime = { presence, toUser: jest.fn() };
  const webPush = {
    hasTelegram: jest.fn(() => Promise.resolve(true)),
    send: jest.fn(() => Promise.resolve()),
  };
  // UPDATE строки уведомления — отметка срока дайджеста. Что в неё ставится,
  // копится в `changes`.
  interface UpdateChain {
    update(): UpdateChain;
    set(change: { tgDigestDueAt: Date }): UpdateChain;
    where(): UpdateChain;
    andWhere(): UpdateChain;
    execute: jest.Mock;
  }
  const changes: { tgDigestDueAt: Date }[] = [];
  const execute = jest.fn(() => Promise.resolve({ affected: 1 }));
  const builder: UpdateChain = {
    update: () => builder,
    set: (change) => {
      changes.push(change);
      return builder;
    },
    where: () => builder,
    andWhere: () => builder,
    execute,
  };
  const notifications = {
    query: jest.fn(() => Promise.resolve([{ id: ROW.id }])),
    findOneOrFail: jest.fn(() => Promise.resolve(ROW)),
    create: (row: Partial<Notification>) => row,
    save: jest.fn((row: Partial<Notification>) =>
      Promise.resolve({ ...ROW, ...row, id: 10 }),
    ),
    count: jest.fn(() => Promise.resolve(1)),
    createQueryBuilder: () => builder,
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    changes.length = 0;
    webPush.hasTelegram.mockResolvedValue(true);
    presence.isViewingRoom.mockReturnValue(false);
    presence.hasVisible.mockReturnValue(false);
    presence.isOnline.mockReturnValue(false);
    const module = await Test.createTestingModule({
      providers: [
        NotificationsService,
        { provide: getRepositoryToken(Notification), useValue: notifications },
        { provide: RealtimeService, useValue: realtime },
        { provide: WebPushService, useValue: webPush },
        {
          provide: NotificationsConfig,
          useValue: { telegramDigestDelayMs: 5 * 60_000 },
        },
      ],
    }).compile();
    service = module.get(NotificationsService);
  });

  it('should_stay_silent_for_someone_looking_at_the_thread', async () => {
    presence.isViewingRoom.mockReturnValue(true);
    await service.push(MESSAGE);
    expect(notifications.query).not.toHaveBeenCalled();
    expect(realtime.toUser).not.toHaveBeenCalled();
    expect(webPush.send).not.toHaveBeenCalled();
  });

  // Вкладка на экране — тост; уведомление браузера поверх тоста не нужно.
  it('should_only_toast_when_a_tab_is_on_screen', async () => {
    presence.hasVisible.mockReturnValue(true);
    presence.isOnline.mockReturnValue(true);
    await service.push(MESSAGE);
    expect(realtime.toUser).toHaveBeenCalledWith(
      5,
      ServerEvent.NotificationNew,
      expect.anything(),
    );
    expect(webPush.send).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it('should_push_to_the_browser_when_every_tab_is_hidden', async () => {
    presence.isOnline.mockReturnValue(true);
    webPush.hasTelegram.mockResolvedValue(false);
    await service.push(MESSAGE);
    expect(webPush.send).toHaveBeenCalledWith(
      5,
      {
        title: ROW.title,
        body: ROW.body,
        link: ROW.link,
        tag: 'chat:30',
      },
      true,
    );
    // На связи — Telegram не нужен.
    expect(execute).not.toHaveBeenCalled();
  });

  it('should_also_schedule_a_telegram_digest_for_someone_offline', async () => {
    const before = Date.now();
    await service.push(MESSAGE);
    expect(webPush.send).not.toHaveBeenCalled();
    expect(changes).toHaveLength(1);
    const delay = changes[0].tgDigestDueAt.getTime() - before;
    expect(delay).toBeGreaterThanOrEqual(5 * 60_000);
    expect(delay).toBeLessThan(5 * 60_000 + 1000);
  });

  // Назначенная задача уже ушла исполнителю в Telegram — дайджест её не
  // дублирует.
  it('should_not_digest_an_assigned_task', async () => {
    await service.push({ ...MESSAGE, kind: 'task_assigned', groupKey: null });
    expect(webPush.send).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });
  it('не планирует второй канал после Push пользователю без Telegram', async () => {
    webPush.hasTelegram.mockResolvedValueOnce(false);
    await service.push(MESSAGE);
    expect(webPush.send).toHaveBeenCalledTimes(1);
    expect(execute).not.toHaveBeenCalled();
  });
  it('подключение Telegram после выбора Push не планирует второй канал', async () => {
    webPush.hasTelegram.mockResolvedValueOnce(false).mockResolvedValue(true);
    await service.push(MESSAGE);
    expect(webPush.hasTelegram).toHaveBeenCalledTimes(1);
    expect(webPush.send).toHaveBeenCalledWith(5, expect.anything(), true);
    expect(execute).not.toHaveBeenCalled();
  });
});
