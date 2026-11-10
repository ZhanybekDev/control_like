import { NotificationChannelService } from '../notifications/notification-channel.service';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { MonitoringService } from './monitoring.service';
import { MonitoringGraphService } from './monitoring-graph.service';
import {
  MonitoredPost,
  type MonitoredPostComment,
} from './entities/monitored-post.entity';
import { AccountsService } from '../accounts/accounts.service';
import { MailingRecipientsService } from '../mailings/mailing-recipients.service';
import { Account } from '../accounts/entities/account.entity';
import { type TelegramReminderRecipient } from '../telegram/telegram-sender';
import { EDITABLE_TEXTS } from '../mailings/mailing-templates.catalog';
import { MailingTemplatesService } from '../mailings/mailing-templates.service';
import { renderTemplate } from '../mailings/template';
import { InstagramGraphRateLimitException } from '../instagram-graph/instagram-graph.errors';

// Двойник службы шаблонов отдаёт ВСТРОЕННЫЙ текст из каталога. Благодаря этому
// проверки ниже сравнивают письма с теми же строками, что и до появления
// редактируемых текстов: если встроенный шаблон разойдётся с прежней
// константой, упадут именно они.
const templates = {
  render: jest.fn((code: string, values: Record<string, string>) =>
    renderTemplate(builtInBody(code), values),
  ),
};

function builtInBody(code: string): string {
  const text = EDITABLE_TEXTS.find((item) => item.code === code);
  if (!text) throw new Error(`Нет текста с кодом ${code}`);
  return text.body;
}

// Двойник возвращается к встроенному поведению перед каждым тестом: подменённый
// в одном тесте шаблон иначе достался бы и следующим — `clearAllMocks` чистит
// вызовы, но не подменённую реализацию.
beforeEach(() => {
  templates.render.mockImplementation(
    (code: string, values: Record<string, string>) =>
      renderTemplate(builtInBody(code), values),
  );
});

const account = (over: Partial<Account>): Account => ({
  id: 1,
  username: 'x',
  fullName: null,
  telegramUsername: null,
  phone: '+996000000000',
  isActive: true,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...over,
});

const POST_URL = 'https://www.instagram.com/p/ABC/';
const CHECKED_AT = new Date('2026-08-03T10:00:00Z');

// Строка мониторинга в том виде, в каком её читает репозиторий. По умолчанию —
// пост, комментарии которого ни разу не проверялись (так выглядит строка,
// вставленная кроном или только что добавленная).
const row = (over: Partial<MonitoredPost> = {}): MonitoredPost => ({
  id: 5,
  shortcode: 'ABC',
  igMediaId: '1790001',
  postUrl: POST_URL,
  mediaType: 'post',
  caption: null,
  thumbnail: null,
  thumbnailMime: null,
  commentCount: 0,
  comments: [],
  commentsCheckedAt: null,
  takenAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...over,
});

const GRAPH_MEDIA = {
  id: '1790001',
  shortcode: 'ABC',
  permalink: POST_URL,
  mediaType: 'IMAGE' as const,
  mediaUrl: null,
  thumbnailUrl: null,
  takenAt: null,
  caption: null,
  commentsCount: 0,
  children: [],
};

describe('MonitoringService', () => {
  let service: MonitoringService;
  const repo = {
    findOne: jest.fn(),
    find: jest.fn(),
    update: jest.fn(() => Promise.resolve({ affected: 1 })),
    delete: jest.fn(),
  };
  // Graph-шаг подменён целиком: его собственная логика — в
  // monitoring-graph.service.spec. Здесь важно, что он вызван и с чем.
  const graph = {
    pollRecent: jest.fn(),
    refreshPost: jest.fn(),
    resolveOwnMedia: jest.fn(),
    upsertMedia: jest.fn(),
  };
  const accounts = { findAll: jest.fn() };
  const telegram = {
    reachableAccountIds: jest.fn(async (ids: number[]) => {
      const all = (await accounts.findAll()) as Account[];
      return new Set(
        all
          .filter(
            (account) => ids.includes(account.id) && account.telegramChatId,
          )
          .map((account) => account.id),
      );
    }),
    isConfigured: jest.fn(),
    sendReminders: jest.fn(),
  };
  // По умолчанию подписаны все: остальные тесты файла — про комментарии, а не
  // про подписку.
  const mailings = {
    subscribedIds: jest.fn((_mailing: string, ids: readonly number[]) =>
      Promise.resolve(new Set(ids)),
    ),
  };

  // Graph-шаг «записал» метаданные и снимок комментариев в объект поста — так
  // же, как это делает настоящий refreshPost.
  const graphWrites = (
    patch: Partial<MonitoredPost> = {},
  ): ((post: MonitoredPost) => Promise<MonitoredPost>) => {
    return (post) => {
      Object.assign(post, { commentsCheckedAt: CHECKED_AT, ...patch });
      return Promise.resolve(post);
    };
  };

  // Добавление нового поста: в мониторинге его нет, у аккаунта компании он есть.
  const addingNewPost = (inserted: MonitoredPost = row()) => {
    repo.findOne.mockResolvedValue(null);
    graph.resolveOwnMedia.mockResolvedValue(GRAPH_MEDIA);
    graph.upsertMedia.mockResolvedValue({ post: inserted, created: true });
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mailings.subscribedIds.mockImplementation(
      (_mailing: string, ids: readonly number[]) =>
        Promise.resolve(new Set(ids)),
    );
    graph.refreshPost.mockImplementation(graphWrites());
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MonitoringService,
        { provide: getRepositoryToken(MonitoredPost), useValue: repo },
        { provide: MonitoringGraphService, useValue: graph },
        { provide: AccountsService, useValue: accounts },
        { provide: NotificationChannelService, useValue: telegram },
        { provide: MailingRecipientsService, useValue: mailings },
        { provide: MailingTemplatesService, useValue: templates },
      ],
    }).compile();
    service = module.get(MonitoringService);
  });

  describe('create', () => {
    it('should_insert_a_new_post_and_return_its_graph_data', async () => {
      addingNewPost();
      graph.refreshPost.mockImplementation(graphWrites({ commentCount: 42 }));
      const active = [
        account({ id: 1, username: 'alice' }),
        account({ id: 2, username: 'bob' }),
      ];
      accounts.findAll.mockResolvedValue(active);

      const detail = await service.create(POST_URL);

      expect(graph.resolveOwnMedia).toHaveBeenCalledWith('ABC');
      expect(graph.upsertMedia).toHaveBeenCalledWith(GRAPH_MEDIA);
      expect(graph.refreshPost).toHaveBeenCalledWith(
        expect.objectContaining({ id: 5 }),
        active,
      );
      expect(detail.commentCount).toBe(42);
      expect(detail.commentsCheckedAt).toEqual(CHECKED_AT);
      expect(detail.checked).toBe(2);
    });

    // Официальный API знает только публикации аккаунта компании: чужой пост
    // отклоняется до любой записи, чтобы не осталось строки-заготовки.
    it('should_reject_a_post_of_another_account_without_inserting', async () => {
      repo.findOne.mockResolvedValue(null);
      graph.resolveOwnMedia.mockRejectedValue(
        new UnprocessableEntityException('Пост не найден'),
      );

      await expect(service.create(POST_URL)).rejects.toBeInstanceOf(
        UnprocessableEntityException,
      );
      expect(graph.upsertMedia).not.toHaveBeenCalled();
      expect(graph.refreshPost).not.toHaveBeenCalled();
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('should_refresh_an_already_monitored_post_instead_of_inserting', async () => {
      const existing = row({ commentsCheckedAt: CHECKED_AT });
      repo.findOne.mockResolvedValue(existing);
      accounts.findAll.mockResolvedValue([]);

      const detail = await service.create(POST_URL);

      expect(graph.resolveOwnMedia).not.toHaveBeenCalled();
      expect(graph.upsertMedia).not.toHaveBeenCalled();
      expect(graph.refreshPost).toHaveBeenCalledWith(existing, []);
      expect(detail.id).toBe(5);
    });

    // Проигравший гонку вставки продолжает со строкой победителя (её отдаёт
    // upsertMedia) — и обновляет её так же, как только что вставленную.
    it('should_continue_with_the_winner_of_an_insert_race', async () => {
      const winner = row({ id: 7 });
      repo.findOne.mockResolvedValue(null);
      graph.resolveOwnMedia.mockResolvedValue(GRAPH_MEDIA);
      graph.upsertMedia.mockResolvedValue({ post: winner, created: false });
      accounts.findAll.mockResolvedValue([]);

      const detail = await service.create(POST_URL);

      expect(detail.id).toBe(7);
      expect(graph.refreshPost).toHaveBeenCalledWith(winner, []);
    });
  });

  describe('detail', () => {
    it('should_return_exactly_the_comment_based_shape', async () => {
      repo.findOne.mockResolvedValue(
        row({
          caption: 'Подпись',
          thumbnailMime: 'image/jpeg',
          commentCount: 3,
          commentsCheckedAt: CHECKED_AT,
        }),
      );
      accounts.findAll.mockResolvedValue([
        account({ id: 1, username: 'alice', fullName: 'Алиса' }),
      ]);

      const detail = await service.findOne(5);

      expect(detail).toEqual({
        id: 5,
        shortcode: 'ABC',
        postUrl: POST_URL,
        mediaType: 'post',
        caption: 'Подпись',
        hasThumbnail: true,
        commentCount: 3,
        commentsCheckedAt: CHECKED_AT,
        checked: 1,
        comments: [],
        nonCommenters: [{ id: 1, username: 'alice', fullName: 'Алиса' }],
      });
    });

    it('should_list_active_non_commenters_by_username', async () => {
      repo.findOne.mockResolvedValue(
        row({
          // Логин комментатора в снимке может прийти в любом регистре.
          comments: [{ username: 'Alice', text: 'hi', commentedAt: 1 }],
          commentsCheckedAt: CHECKED_AT,
        }),
      );
      accounts.findAll.mockResolvedValue([
        account({ id: 1, username: 'alice' }),
        account({ id: 2, username: 'dave', fullName: 'Дэйв' }),
        account({ id: 3, username: 'carol', fullName: 'Кэрол' }),
        account({ id: 4, username: 'bob', isActive: false }),
      ]);

      const detail = await service.findOne(5);

      expect(detail.checked).toBe(3);
      expect(detail.nonCommenters).toEqual([
        { id: 3, username: 'carol', fullName: 'Кэрол' },
        { id: 2, username: 'dave', fullName: 'Дэйв' },
      ]);
    });

    it('should_map_stored_comments_onto_active_accounts_newest_first', async () => {
      const snapshot: MonitoredPostComment[] = [
        { username: 'alice', text: 'первый', commentedAt: 100 },
        { username: 'bob', text: 'второй', commentedAt: 300 },
        { username: 'gone', text: 'уволился', commentedAt: 400 },
      ];
      repo.findOne.mockResolvedValue(row());
      graph.refreshPost.mockImplementation(graphWrites({ comments: snapshot }));
      accounts.findAll.mockResolvedValue([
        account({ id: 1, username: 'alice', fullName: 'Алиса' }),
        account({ id: 2, username: 'bob', fullName: 'Борис' }),
        account({ id: 3, username: 'gone', isActive: false }),
      ]);

      const detail = await service.refresh(5);

      // Fresh ФИО from the current accounts, newest first, inactive dropped.
      expect(detail.comments.map((c) => c.username)).toEqual(['bob', 'alice']);
      expect(detail.comments[0]).toMatchObject({
        id: 2,
        username: 'bob',
        fullName: 'Борис',
        text: 'второй',
        commentedAt: new Date(300 * 1000).toISOString(),
      });
      expect(detail.nonCommenters).toEqual([]);
    });

    it('should_throw_when_the_post_is_missing', async () => {
      repo.findOne.mockResolvedValue(null);
      await expect(service.findOne(99)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('refresh', () => {
    it('should_return_the_data_written_by_the_graph_step', async () => {
      repo.findOne.mockResolvedValue(row());
      graph.refreshPost.mockImplementation(
        graphWrites({
          commentCount: 2,
          comments: [{ username: 'alice', text: 'ок', commentedAt: 10 }],
        }),
      );
      accounts.findAll.mockResolvedValue([
        account({ id: 1, username: 'alice' }),
      ]);

      const detail = await service.refresh(5);

      expect(detail.commentCount).toBe(2);
      expect(detail.commentsCheckedAt).toEqual(CHECKED_AT);
      expect(detail.comments.map((c) => c.username)).toEqual(['alice']);
    });

    // Ошибка Graph уходит наверх как есть: контроллер отдаёт её код и текст,
    // а прежний снимок не трогается.
    it('should_reject_with_the_graph_error_unchanged', async () => {
      const error = new InstagramGraphRateLimitException('limit reached');
      repo.findOne.mockResolvedValue(row({ commentsCheckedAt: CHECKED_AT }));
      graph.refreshPost.mockRejectedValue(error);
      accounts.findAll.mockResolvedValue([]);

      await expect(service.refresh(5)).rejects.toBe(error);
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('should_throw_when_refreshing_a_missing_post', async () => {
      repo.findOne.mockResolvedValue(null);
      await expect(service.refresh(99)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(graph.refreshPost).not.toHaveBeenCalled();
    });
  });

  describe('sync', () => {
    it('should_delegate_to_the_shared_graph_poll', async () => {
      const result = { imported: 2, skipped: 23, seen: 25, failed: 1 };
      graph.pollRecent.mockResolvedValue(result);

      await expect(service.sync()).resolves.toEqual(result);
      expect(graph.pollRecent).toHaveBeenCalledTimes(1);
    });
  });

  it('should_throw_when_removing_missing_post', async () => {
    repo.delete.mockResolvedValue({ affected: 0 });
    await expect(service.remove(99)).rejects.toBeInstanceOf(NotFoundException);
  });

  describe('getNonCommenters', () => {
    it('should_report_not_found_for_unmonitored_post', async () => {
      repo.findOne.mockResolvedValue(null);
      const res = await service.getNonCommenters(POST_URL);
      expect(res.found).toBe(false);
      expect(res.nonCommenters).toEqual([]);
    });

    it('should_flag_a_post_whose_comments_were_never_checked', async () => {
      repo.findOne.mockResolvedValue(
        row({ comments: [], commentsCheckedAt: null }),
      );
      accounts.findAll.mockResolvedValue([
        account({
          username: 'john',
          fullName: 'John',
          telegramUsername: 'john_tg',
        }),
      ]);
      const res = await service.getNonCommenters(POST_URL);
      expect(res.found).toBe(true);
      expect(res.neverChecked).toBe(true);
    });

    // Пустой снимок у проверенного поста — «никто из сотрудников не написал»:
    // ответ — список не прокомментировавших, а не «нет данных».
    it('should_list_everyone_for_a_checked_post_with_an_empty_snapshot', async () => {
      repo.findOne.mockResolvedValue(
        row({ comments: [], commentsCheckedAt: CHECKED_AT }),
      );
      accounts.findAll.mockResolvedValue([
        account({
          username: 'john',
          fullName: 'John',
          telegramUsername: 'john_tg',
        }),
      ]);
      const res = await service.getNonCommenters(POST_URL);
      expect(res.neverChecked).toBe(false);
      expect(res.everyoneCommented).toBe(false);
      expect(res.nonCommenters.map((a) => a.username)).toEqual(['john']);
    });

    it('should_list_active_accounts_missing_from_comments', async () => {
      repo.findOne.mockResolvedValue(
        row({
          comments: [{ username: 'john', text: 'hi', commentedAt: 1 }],
          commentsCheckedAt: CHECKED_AT,
        }),
      );
      accounts.findAll.mockResolvedValue([
        account({
          username: 'john',
          fullName: 'John',
          telegramUsername: 'john_tg',
        }),
        account({
          username: 'jane',
          fullName: 'Jane',
          telegramUsername: 'jane_tg',
        }),
        account({ username: 'bob', telegramUsername: null, isActive: false }),
      ]);
      const res = await service.getNonCommenters(POST_URL);
      expect(res.everyoneCommented).toBe(false);
      expect(res.nonCommenters.map((a) => a.username)).toEqual(['jane']);
    });

    it('should_report_everyone_commented', async () => {
      repo.findOne.mockResolvedValue(
        row({
          comments: [{ username: 'john', text: 'hi', commentedAt: 1 }],
          commentsCheckedAt: CHECKED_AT,
        }),
      );
      accounts.findAll.mockResolvedValue([
        account({
          username: 'john',
          fullName: 'John',
          telegramUsername: 'john_tg',
        }),
      ]);
      const res = await service.getNonCommenters(POST_URL);
      expect(res.everyoneCommented).toBe(true);
      expect(res.nonCommenters).toEqual([]);
    });
  });

  describe('remindNonCommenters', () => {
    const COMMENTED = { username: 'john', text: 'hi', commentedAt: 1 };

    // Общие моки между тестами не сбрасываются: предыдущий тест оставляет бота
    // «ненастроенным», а sendReminders без явного значения возвращает undefined.
    beforeEach(() => {
      telegram.isConfigured.mockReturnValue(true);
      telegram.sendReminders.mockResolvedValue({ sent: 1, failed: 0 });
    });

    it('should_skip_roles_unsubscribed_from_the_comments_mailing', async () => {
      mailings.subscribedIds.mockImplementation(
        (mailing: string, ids: readonly number[]) =>
          Promise.resolve(
            mailing === 'mail.comments' ? new Set<number>() : new Set(ids),
          ),
      );
      repo.findOne.mockResolvedValue({
        id: 5,
        postUrl: POST_URL,
        commentsCheckedAt: CHECKED_AT,
        comments: [COMMENTED],
      });
      accounts.findAll.mockResolvedValue([
        account({ id: 2, username: 'jane', telegramChatId: '222' }),
      ]);

      const result = await service.remindNonCommenters(5);

      // Именно «отписаны», а не «нет чата с ботом»: чат у неё как раз есть.
      expect(result).toEqual({ status: 'nobody-subscribed', nonCommenters: 1 });
      expect(telegram.sendReminders).not.toHaveBeenCalled();
    });

    it('should_message_only_accounts_missing_from_comments', async () => {
      repo.findOne.mockResolvedValue({
        id: 5,
        postUrl: POST_URL,
        commentsCheckedAt: CHECKED_AT,
        comments: [COMMENTED],
      });
      accounts.findAll.mockResolvedValue([
        account({ id: 1, username: 'john', telegramChatId: '111' }),
        account({
          id: 2,
          username: 'jane',
          fullName: 'Jane',
          telegramChatId: '222',
        }),
      ]);

      const result = await service.remindNonCommenters(5);

      expect(result).toEqual({
        status: 'sent',
        recipients: 1,
        failed: 0,
        unreachable: 0,
      });
      const calls = telegram.sendReminders.mock
        .calls as TelegramReminderRecipient[][][];
      const recipients = calls[0][0];
      expect(recipients.map((r) => r.chatId)).toEqual(['222']);
      expect(recipients[0].text).toContain('комментария');
      expect(recipients[0].text).toContain(POST_URL);
    });

    // Пока проверки не было, «не комментировал» истинно для всех — рассылка
    // ушла бы всей организации, включая уже написавших.
    it('should_refuse_while_the_post_has_never_been_checked', async () => {
      repo.findOne.mockResolvedValue({
        id: 5,
        postUrl: POST_URL,
        commentsCheckedAt: null,
        comments: [],
      });
      accounts.findAll.mockResolvedValue([
        account({ id: 1, username: 'jane', telegramChatId: '222' }),
      ]);

      const result = await service.remindNonCommenters(5);

      expect(result).toEqual({ status: 'never-checked' });
      expect(telegram.sendReminders).not.toHaveBeenCalled();
    });

    // Гейт — именно `commentsCheckedAt`: пост, который крон уже проверил по
    // комментариям, но никто не открывал «Обновить», напоминание принимает.
    it('should_remind_once_comments_are_checked_by_the_cron', async () => {
      repo.findOne.mockResolvedValue({
        id: 5,
        postUrl: POST_URL,
        commentsCheckedAt: CHECKED_AT,
        comments: [],
      });
      accounts.findAll.mockResolvedValue([
        account({ id: 2, username: 'jane', telegramChatId: '222' }),
      ]);

      const result = await service.remindNonCommenters(5);

      expect(result).toMatchObject({ status: 'sent', recipients: 1 });
    });

    // Снимок хранит комментарии только наших активных аккаунтов, поэтому у
    // проверенного поста, под которым написали одни посторонние, он пуст. Это
    // не «нет данных», а ровно тот случай, ради которого кнопка и нужна.
    it('should_remind_everyone_when_a_checked_post_has_no_colleague_comments', async () => {
      repo.findOne.mockResolvedValue({
        id: 5,
        postUrl: POST_URL,
        commentsCheckedAt: CHECKED_AT,
        comments: [],
      });
      accounts.findAll.mockResolvedValue([
        account({ id: 2, username: 'jane', telegramChatId: '222' }),
      ]);

      const result = await service.remindNonCommenters(5);

      expect(result).toEqual({
        status: 'sent',
        recipients: 1,
        failed: 0,
        unreachable: 0,
      });
    });

    // 429 троттлер считает в failed и идёт дальше — молчать об этом нельзя.
    it('should_report_undelivered_messages', async () => {
      repo.findOne.mockResolvedValue({
        id: 5,
        postUrl: POST_URL,
        commentsCheckedAt: CHECKED_AT,
        comments: [COMMENTED],
      });
      accounts.findAll.mockResolvedValue([
        account({ id: 2, username: 'jane', telegramChatId: '222' }),
        account({ id: 3, username: 'dave', telegramChatId: '333' }),
      ]);
      telegram.sendReminders.mockResolvedValue({ sent: 1, failed: 1 });

      const result = await service.remindNonCommenters(5);

      expect(result).toEqual({
        status: 'sent',
        recipients: 1,
        failed: 1,
        unreachable: 0,
      });
    });

    it('should_report_that_everyone_commented', async () => {
      repo.findOne.mockResolvedValue({
        id: 5,
        postUrl: POST_URL,
        commentsCheckedAt: CHECKED_AT,
        comments: [COMMENTED],
      });
      accounts.findAll.mockResolvedValue([
        account({ id: 1, username: 'john', telegramChatId: '111' }),
      ]);

      const result = await service.remindNonCommenters(5);

      expect(result).toEqual({ status: 'everyone-commented' });
      expect(telegram.sendReminders).not.toHaveBeenCalled();
    });

    // Молчать об этом нельзя: администратор решил бы, что напомнили всем.
    it('should_report_when_no_non_commenter_has_a_bot_chat', async () => {
      repo.findOne.mockResolvedValue({
        id: 5,
        postUrl: POST_URL,
        commentsCheckedAt: CHECKED_AT,
        comments: [COMMENTED],
      });
      accounts.findAll.mockResolvedValue([
        account({ id: 2, username: 'jane', telegramChatId: null }),
      ]);

      const result = await service.remindNonCommenters(5);

      expect(result).toEqual({ status: 'nobody-reachable', nonCommenters: 1 });
      expect(telegram.sendReminders).not.toHaveBeenCalled();
    });

    it('should_count_non_commenters_that_cannot_be_reached', async () => {
      repo.findOne.mockResolvedValue({
        id: 5,
        postUrl: POST_URL,
        commentsCheckedAt: CHECKED_AT,
        comments: [COMMENTED],
      });
      accounts.findAll.mockResolvedValue([
        account({ id: 2, username: 'jane', telegramChatId: '222' }),
        account({ id: 3, username: 'dave', telegramChatId: null }),
      ]);

      const result = await service.remindNonCommenters(5);

      expect(result).toEqual({
        status: 'sent',
        recipients: 1,
        failed: 0,
        unreachable: 1,
      });
    });

    it('should_ignore_deactivated_accounts', async () => {
      repo.findOne.mockResolvedValue({
        id: 5,
        postUrl: POST_URL,
        commentsCheckedAt: CHECKED_AT,
        comments: [COMMENTED],
      });
      accounts.findAll.mockResolvedValue([
        account({
          id: 4,
          username: 'carol',
          isActive: false,
          telegramChatId: '444',
        }),
      ]);

      const result = await service.remindNonCommenters(5);

      expect(result).toEqual({ status: 'everyone-commented' });
    });

    it('should_throw_503_when_bot_not_configured', async () => {
      repo.findOne.mockResolvedValue({
        id: 5,
        postUrl: POST_URL,
        commentsCheckedAt: CHECKED_AT,
        comments: [COMMENTED],
      });
      telegram.isConfigured.mockReturnValue(false);

      await expect(service.remindNonCommenters(5)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(telegram.sendReminders).not.toHaveBeenCalled();
    });

    it('should_throw_when_the_post_does_not_exist', async () => {
      repo.findOne.mockResolvedValue(null);
      await expect(service.remindNonCommenters(99)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('findAll', () => {
    it('should_expose_when_comments_were_last_checked', async () => {
      repo.find.mockResolvedValue([
        row({ commentsCheckedAt: CHECKED_AT }),
        row({ id: 6, shortcode: 'DEF', commentsCheckedAt: null }),
      ]);

      const list = await service.findAll();

      expect(list.map((post) => post.commentsCheckedAt)).toEqual([
        CHECKED_AT,
        null,
      ]);
    });

    // Сводка не зависит от аккаунтов: список больше не считает, кто что
    // сделал, и не должен ради этого читать всех сотрудников.
    it('should_return_exactly_the_summary_shape_without_reading_accounts', async () => {
      repo.find.mockResolvedValue([
        row({
          caption: 'Пост',
          commentCount: 4,
          commentsCheckedAt: CHECKED_AT,
        }),
      ]);

      const list = await service.findAll();

      expect(list).toEqual([
        {
          id: 5,
          shortcode: 'ABC',
          postUrl: POST_URL,
          mediaType: 'post',
          caption: 'Пост',
          hasThumbnail: false,
          commentCount: 4,
          commentsCheckedAt: CHECKED_AT,
        },
      ]);
      expect(accounts.findAll).not.toHaveBeenCalled();
    });

    it('should_order_by_newest_publish_time_first_then_recently_added', async () => {
      repo.find.mockResolvedValue([]);

      await service.findAll();

      expect(repo.find).toHaveBeenCalledWith(
        expect.objectContaining({
          order: {
            takenAt: { direction: 'DESC', nulls: 'LAST' },
            createdAt: 'DESC',
          },
        }),
      );
    });

    // Снимок комментариев растёт с каждым постом, а ленте не нужен: список не
    // должен тянуть его (и превью) из базы.
    it('should_not_load_the_comment_snapshot_or_thumbnail_for_the_list', async () => {
      repo.find.mockResolvedValue([]);

      await service.findAll();

      const [options] = repo.find.mock.calls[0] as [
        { select: Record<string, boolean> },
      ];
      expect(options.select).not.toHaveProperty('comments');
      expect(options.select).not.toHaveProperty('thumbnail');
      expect(options.select).toMatchObject({
        id: true,
        caption: true,
        thumbnailMime: true,
        commentCount: true,
      });
    });
  });
});
