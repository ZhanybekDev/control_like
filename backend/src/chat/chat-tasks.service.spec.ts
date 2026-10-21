import { NotificationChannelService } from '../notifications/notification-channel.service';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { In } from 'typeorm';
import { Cabinet } from '../cabinets/cabinet.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { Task } from '../tasks/task.entity';
import { TasksService } from '../tasks/tasks.service';
import { type TelegramReminderRecipient } from '../telegram/telegram-sender';
import { ChatAccessService, type SeatedPerson } from './chat-access.service';
import {
  ChatDirectoryService,
  type ChatPerson,
} from './chat-directory.service';
import { ChatTasksService } from './chat-tasks.service';
import { ChatViewsService } from './chat-views.service';
import { MiniAppConfig } from '../miniapp/miniapp.config';
import { ChatConfig } from './chat.config';
import { ChatService } from './chat.service';
import { ChatMessage } from './entities/chat-message.entity';
import { ChatRoom } from './entities/chat-room.entity';

const CLIENT_ID = '0b6f3c8e-3d1c-4c47-9a36-6a8f4f0e2b11';
const MY_CABINET = 1;
const PEER_CABINET = 3;
const OTHER_CABINET = 10;

function person(over: Partial<ChatPerson>): ChatPerson {
  return {
    userId: 0,
    username: 'x',
    accountId: 1,
    fullName: null,
    cabinetId: null,
    language: 'ru',
    hasAvatar: false,
    telegramChatId: null,
    ...over,
  };
}

const ANNA: SeatedPerson = {
  ...person({ userId: 5, fullName: 'Анна Director' }),
  cabinetId: MY_CABINET,
};
const IVAN = person({
  userId: 7,
  fullName: 'Иван Бухгалтер',
  cabinetId: PEER_CABINET,
  telegramChatId: '700',
});
const OLEG = person({ userId: 9, cabinetId: OTHER_CABINET });

const ROOM = {
  id: 30,
  cabinetLowId: MY_CABINET,
  cabinetHighId: PEER_CABINET,
} as ChatRoom;

function task(over: Partial<Task> = {}): Task {
  return {
    id: 44,
    title: 'Сверить акты',
    description: '',
    deadline: null,
    status: 'Новое',
    assigneeId: IVAN.userId,
    createdById: ANNA.userId,
    assignedById: ANNA.userId,
    createdAt: new Date('2026-09-28T10:00:00Z'),
    updatedAt: new Date('2026-09-28T10:00:00Z'),
    ...over,
  } as Task;
}

describe('ChatTasksService', () => {
  let service: ChatTasksService;

  const people = new Map<number, ChatPerson>([
    [ANNA.userId, ANNA],
    [IVAN.userId, IVAN],
    [OLEG.userId, OLEG],
  ]);
  const access = {
    seated: jest.fn(() => Promise.resolve(ANNA)),
    roomWith: jest.fn(() => Promise.resolve(ROOM)),
  };
  const directory = {
    person: jest.fn((id: number) => Promise.resolve(people.get(id) ?? null)),
  };
  const posted: ChatMessage[] = [];
  const chat = {
    ownUnsentAttachments: jest.fn(() => Promise.resolve([])),
    post: jest.fn((room: ChatRoom, input: Partial<ChatMessage>) => {
      const message = {
        ...input,
        id: 100 + posted.length,
        roomId: room.id,
        seq: posted.length + 1,
      } as ChatMessage;
      posted.push(message);
      return Promise.resolve(message);
    }),
    published: jest.fn((_room: ChatRoom, message: ChatMessage) =>
      Promise.resolve({ id: message.id }),
    ),
    updated: jest.fn(() => Promise.resolve({})),
    announceRead: jest.fn(),
  };
  const views = {
    one: jest.fn((message: ChatMessage) => Promise.resolve({ id: message.id })),
  };
  const tasks = {
    insert: jest.fn(() => Promise.resolve(task())),
  };
  const notifications = { push: jest.fn(() => Promise.resolve()) };
  const telegram = {
    isConfigured: jest.fn(() => true),
    sendReminders: jest.fn((recipients: TelegramReminderRecipient[]) =>
      Promise.resolve({ sent: recipients.length, failed: 0 }),
    ),
  };
  // Настоящий выбор кнопки поверх адресов, которые тест меняет.
  const config = {
    siteUrl: 'https://ssi.example' as string | null,
    // Настоящая сборка ссылки Mini App поверх адреса, который тест меняет.
    miniApp: {
      url: null as string | null,
      link(path: string) {
        return MiniAppConfig.prototype.link.call(this, path);
      },
    },
    telegramButton(...args: Parameters<ChatConfig['telegramButton']>) {
      return ChatConfig.prototype.telegramButton.apply(
        this as unknown as ChatConfig,
        args,
      );
    },
  };
  const db = {
    transaction: jest.fn((work: (manager: object) => Promise<unknown>) =>
      work({}),
    ),
  };
  const messages = {
    findOne: jest.fn(() => Promise.resolve(null)),
    find: jest.fn(() => Promise.resolve([] as ChatMessage[])),
  };
  const rooms = { find: jest.fn(() => Promise.resolve([ROOM])) };
  const taskRows = { findOne: jest.fn(() => Promise.resolve(task())) };
  const cabinets = {
    findOne: jest.fn(() =>
      Promise.resolve({ id: MY_CABINET, number: '1', name: 'Приёмная' }),
    ),
    find: jest.fn(() =>
      Promise.resolve([
        { id: PEER_CABINET, number: '3', name: 'Бухгалтерия' } as Cabinet,
      ]),
    ),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    posted.length = 0;
    config.siteUrl = 'https://ssi.example';
    config.miniApp.url = null;
    const module = await Test.createTestingModule({
      providers: [
        ChatTasksService,
        { provide: ChatAccessService, useValue: access },
        { provide: ChatDirectoryService, useValue: directory },
        { provide: ChatService, useValue: chat },
        { provide: ChatViewsService, useValue: views },
        { provide: TasksService, useValue: tasks },
        { provide: NotificationsService, useValue: notifications },
        { provide: ChatConfig, useValue: config },
        { provide: NotificationChannelService, useValue: telegram },
        { provide: getDataSourceToken(), useValue: db },
        { provide: getRepositoryToken(ChatMessage), useValue: messages },
        { provide: getRepositoryToken(ChatRoom), useValue: rooms },
        { provide: getRepositoryToken(Task), useValue: taskRows },
        { provide: getRepositoryToken(Cabinet), useValue: cabinets },
      ],
    }).compile();
    service = module.get(ChatTasksService);
  });

  const flush = () => new Promise((resolve) => setImmediate(resolve));

  describe('create', () => {
    const dto = {
      clientId: CLIENT_ID,
      assigneeId: IVAN.userId,
      title: 'Сверить акты',
    };

    it('should_write_the_task_and_its_card_in_one_transaction', async () => {
      await service.create(ANNA.userId, PEER_CABINET, dto);
      expect(db.transaction).toHaveBeenCalledTimes(1);
      expect(tasks.insert).toHaveBeenCalledWith(
        {},
        ANNA.userId,
        expect.objectContaining({ assigneeId: IVAN.userId, title: dto.title }),
      );
      expect(chat.post).toHaveBeenCalledWith(
        ROOM,
        expect.objectContaining({
          kind: 'task',
          taskId: 44,
          body: 'Сверить акты',
          authorCabinetId: MY_CABINET,
        }),
        { attachmentIds: [], manager: {} },
      );
      expect(chat.published).toHaveBeenCalledTimes(1);
    });

    it('should_400_when_the_assignee_sits_in_another_cabinet', async () => {
      await expect(
        service.create(ANNA.userId, PEER_CABINET, {
          ...dto,
          assigneeId: OLEG.userId,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(tasks.insert).not.toHaveBeenCalled();
    });

    it('should_return_the_first_card_when_the_send_is_repeated', async () => {
      messages.findOne.mockResolvedValueOnce({ id: 555 } as never);
      const view = await service.create(ANNA.userId, PEER_CABINET, dto);
      expect(view).toEqual({ id: 555 });
      expect(tasks.insert).not.toHaveBeenCalled();
    });

    it('should_tell_the_assignee_in_the_bell_and_in_telegram_with_an_open_button', async () => {
      await service.create(ANNA.userId, PEER_CABINET, dto);
      await flush();
      expect(notifications.push).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: IVAN.userId,
          kind: 'task_assigned',
          link: '/tasks/44',
          roomId: ROOM.id,
        }),
      );
      const [recipient] = telegram.sendReminders.mock.calls[0][0];
      expect(recipient.chatId).toBe('700');
      expect(recipient.text).toContain('«Сверить акты»');
      expect(recipient.button).toEqual({
        text: 'Открыть',
        url: 'https://ssi.example/tasks/44',
      });
    });

    // Mini App настроен — кнопка открывает саму задачу прямо в Telegram.
    it('should_open_the_task_in_the_mini_app_when_it_is_configured', async () => {
      config.miniApp.url = 'https://ssi.example/app';
      await service.create(ANNA.userId, PEER_CABINET, dto);
      await flush();
      const [recipient] = telegram.sendReminders.mock.calls[0][0];
      expect(recipient.button).toEqual({
        text: 'Открыть',
        webApp: 'https://ssi.example/app?to=%2Ftasks%2F44',
      });
    });

    it('should_send_telegram_without_a_button_when_the_site_is_not_public', async () => {
      config.siteUrl = null;
      await service.create(ANNA.userId, PEER_CABINET, dto);
      await flush();
      const [recipient] = telegram.sendReminders.mock.calls[0][0];
      expect(recipient.button).toBeUndefined();
    });
  });

  describe('sendCard', () => {
    const dto = { clientId: CLIENT_ID, taskId: 44 };

    it('should_post_a_card_of_an_existing_task_to_the_assignee_cabinet', async () => {
      await service.sendCard(ANNA.userId, PEER_CABINET, dto);
      expect(chat.post).toHaveBeenCalledWith(
        ROOM,
        expect.objectContaining({ kind: 'task', taskId: 44 }),
      );
    });

    it('should_400_a_cabinet_where_neither_side_of_the_task_sits', async () => {
      await expect(
        service.sendCard(ANNA.userId, OTHER_CABINET, dto),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(chat.post).not.toHaveBeenCalled();
    });

    it('should_403_someone_who_is_not_a_participant', async () => {
      taskRows.findOne.mockResolvedValueOnce(
        task({ createdById: 1, assignedById: 1 }),
      );
      await expect(
        service.sendCard(ANNA.userId, PEER_CABINET, dto),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('should_404_a_task_that_does_not_exist', async () => {
      taskRows.findOne.mockResolvedValueOnce(null as never);
      await expect(
        service.sendCard(ANNA.userId, PEER_CABINET, dto),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('cardTargets', () => {
    it('should_offer_the_cabinets_of_the_task_sides_except_my_own', async () => {
      const targets = await service.cardTargets(ANNA.userId, 44);
      expect(cabinets.find).toHaveBeenCalledWith({
        where: { id: In([PEER_CABINET]) },
      });
      expect(targets).toEqual([
        { id: PEER_CABINET, number: '3', name: 'Бухгалтерия' },
      ]);
    });

    it('should_offer_nothing_when_both_sides_sit_in_my_cabinet', async () => {
      taskRows.findOne.mockResolvedValueOnce(task({ assigneeId: ANNA.userId }));
      await expect(service.cardTargets(ANNA.userId, 44)).resolves.toEqual([]);
      expect(cabinets.find).not.toHaveBeenCalled();
    });
  });

  describe('task events', () => {
    const card = { id: 200, roomId: ROOM.id, kind: 'task' } as ChatMessage;

    it('should_log_the_status_in_every_thread_with_a_card_and_redraw_the_cards', async () => {
      messages.find.mockResolvedValueOnce([card]);
      taskRows.findOne.mockResolvedValueOnce(task({ status: 'В работе' }));
      await service.onStatusChanged({
        taskId: 44,
        actorId: IVAN.userId,
        previousStatus: 'Новое',
        status: 'В работе',
      });
      expect(chat.post).toHaveBeenCalledWith(
        ROOM,
        expect.objectContaining({
          kind: 'system',
          authorId: null,
          payload: {
            event: 'task_status',
            taskId: 44,
            taskTitle: 'Сверить акты',
            status: 'В работе',
            actorName: 'Иван Бухгалтер',
          },
        }),
      );
      expect(chat.updated).toHaveBeenCalledWith(ROOM, card);
    });

    it('should_notify_the_other_side_of_the_task_not_the_actor', async () => {
      taskRows.findOne.mockResolvedValueOnce(task({ status: 'Выполнено' }));
      await service.onStatusChanged({
        taskId: 44,
        actorId: IVAN.userId,
        previousStatus: 'В работе',
        status: 'Выполнено',
      });
      expect(notifications.push).toHaveBeenCalledTimes(1);
      expect(notifications.push).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: ANNA.userId,
          kind: 'task_status',
          groupKey: 'task:44',
          body: '«Сверить акты» — Выполнено',
        }),
      );
    });

    it('should_redraw_cards_when_the_task_is_removed', async () => {
      messages.find.mockResolvedValueOnce([card]);
      await service.onTaskRemoved({ taskId: 44 });
      expect(chat.updated).toHaveBeenCalledWith(ROOM, card);
      expect(chat.post).not.toHaveBeenCalled();
    });
  });
});
