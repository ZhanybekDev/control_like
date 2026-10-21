import { NotificationChannelService } from '../notifications/notification-channel.service';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { QueryFailedError } from 'typeorm';
import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { MonitoringService } from './monitoring.service';
import { MonitoredPost } from './entities/monitored-post.entity';
import { MonitoredPostSnapshot } from './entities/monitored-post-snapshot.entity';
import { InstagramService } from '../instagram/instagram.service';
import { AccountsService } from '../accounts/accounts.service';
import { MailingRecipientsService } from '../mailings/mailing-recipients.service';
import { SettingsService } from '../settings/settings.service';
import { Account } from '../accounts/entities/account.entity';
import { type TelegramReminderRecipient } from '../telegram/telegram-sender';
import { EDITABLE_TEXTS } from '../mailings/mailing-templates.catalog';
import { MailingTemplatesService } from '../mailings/mailing-templates.service';
import { renderTemplate } from '../mailings/template';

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

describe('MonitoringService', () => {
  let service: MonitoringService;
  const repo = {
    findOne: jest.fn(),
    find: jest.fn(),
    create: jest.fn((entity: Partial<MonitoredPost>) => entity),
    save: jest.fn((post: MonitoredPost) => Promise.resolve(post)),
    delete: jest.fn(),
  };
  const snapshots = {
    insert: jest.fn(),
    find: jest.fn(),
  };
  const instagram = {
    getPostLikers: jest.fn(),
    getMediaMetadata: jest.fn(),
    getPostComments: jest.fn(),
    downloadImage: jest.fn(),
    listRecentMedia: jest.fn(),
  };
  const accounts = { findAll: jest.fn() };
  const settings = { get: jest.fn() };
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
  // По умолчанию подписаны все: остальные тесты файла — про лайки и
  // комментарии, а не про подписку.
  const mailings = {
    subscribedIds: jest.fn((_mailing: string, ids: readonly number[]) =>
      Promise.resolve(new Set(ids)),
    ),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mailings.subscribedIds.mockImplementation(
      (_mailing: string, ids: readonly number[]) =>
        Promise.resolve(new Set(ids)),
    );
    // Default: fetch ok, no comments — individual tests override when they care.
    instagram.getPostComments.mockResolvedValue({
      total: 0,
      comments: [],
      ok: true,
    });
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MonitoringService,
        { provide: getRepositoryToken(MonitoredPost), useValue: repo },
        {
          provide: getRepositoryToken(MonitoredPostSnapshot),
          useValue: snapshots,
        },
        { provide: InstagramService, useValue: instagram },
        { provide: AccountsService, useValue: accounts },
        { provide: SettingsService, useValue: settings },
        { provide: NotificationChannelService, useValue: telegram },
        { provide: MailingRecipientsService, useValue: mailings },
        { provide: MailingTemplatesService, useValue: templates },
      ],
    }).compile();
    service = module.get(MonitoringService);
  });

  it('should_create_and_put_non_likers_first', async () => {
    // Non-partial post (all likers fetched): absent accounts are confirmed
    // non-likers, not "unknown".
    instagram.getPostLikers.mockResolvedValue({
      shortcode: 'ABC',
      mediaId: '1',
      userCount: 1,
      likers: ['alice'],
    });
    instagram.getMediaMetadata.mockResolvedValue({
      caption: 'hi',
      thumbnailUrl: null,
      commentCount: 42,
    });
    repo.findOne.mockResolvedValue(null);
    accounts.findAll.mockResolvedValue([
      account({ id: 1, username: 'alice' }),
      account({ id: 2, username: 'carol' }),
      account({ id: 3, username: 'bob' }),
    ]);

    const detail = await service.create(POST_URL);

    expect(repo.save).toHaveBeenCalledTimes(1);
    // non-likers (bob, carol) alphabetical, then the liker (alice)
    expect(detail.results.map((r) => r.username)).toEqual([
      'bob',
      'carol',
      'alice',
    ]);
    expect(detail.results[0].status).toBe('not_liked');
    expect(detail.results[2].status).toBe('liked');
    expect(detail.likedCount).toBe(1);
    expect(detail.notLikedCount).toBe(2);
    expect(detail.unknownCount).toBe(0);
    expect(detail.partial).toBe(false);
    expect(detail.checked).toBe(3);
    // Likes + comments are persisted and surfaced for the card.
    expect(detail.totalLikes).toBe(1);
    expect(detail.commentCount).toBe(42);
    expect(repo.save.mock.calls[0][0].commentCount).toBe(42);
  });

  it('should_capture_the_publish_time_when_adding_a_post_by_url', async () => {
    instagram.getPostLikers.mockResolvedValue({
      shortcode: 'ABC',
      mediaId: '1',
      userCount: 0,
      likers: [],
    });
    instagram.getMediaMetadata.mockResolvedValue({
      caption: null,
      thumbnailUrl: null,
      commentCount: 0,
      takenAt: 1_700_000_000,
    });
    repo.findOne.mockResolvedValue(null);
    accounts.findAll.mockResolvedValue([]);

    await service.create(POST_URL);

    expect(repo.save.mock.calls[0][0].takenAt).toEqual(
      new Date(1_700_000_000 * 1000),
    );
  });

  it('should_mark_absent_accounts_unknown_when_partial', async () => {
    // 200 total likes but only 1 fetched → absence can't confirm "not liked".
    instagram.getPostLikers.mockResolvedValue({
      shortcode: 'ABC',
      mediaId: '1',
      userCount: 200,
      likers: ['alice'],
    });
    instagram.getMediaMetadata.mockResolvedValue({
      caption: null,
      thumbnailUrl: null,
      commentCount: 0,
    });
    repo.findOne.mockResolvedValue(null);
    accounts.findAll.mockResolvedValue([
      account({ id: 1, username: 'alice' }),
      account({ id: 2, username: 'bob' }),
    ]);

    const detail = await service.create(POST_URL);

    const bob = detail.results.find((r) => r.username === 'bob');
    const alice = detail.results.find((r) => r.username === 'alice');
    expect(bob?.status).toBe('unknown');
    expect(alice?.status).toBe('liked');
    expect(detail.partial).toBe(true);
    expect(detail.likedCount).toBe(1);
    expect(detail.notLikedCount).toBe(0);
    expect(detail.unknownCount).toBe(1);
  });

  it('should_exclude_inactive_accounts_from_results', async () => {
    instagram.getPostLikers.mockResolvedValue({
      shortcode: 'ABC',
      mediaId: '1',
      userCount: 5,
      likers: [],
    });
    instagram.getMediaMetadata.mockResolvedValue({
      caption: null,
      thumbnailUrl: null,
      commentCount: 0,
    });
    repo.findOne.mockResolvedValue(null);
    accounts.findAll.mockResolvedValue([
      account({ id: 1, username: 'a' }),
      account({ id: 2, username: 'b', isActive: false }),
    ]);

    const detail = await service.create(POST_URL);
    expect(detail.checked).toBe(1);
  });

  it('should_keep_only_active_account_comments_newest_first', async () => {
    instagram.getPostLikers.mockResolvedValue({
      shortcode: 'ABC',
      mediaId: 'm1',
      userCount: 3,
      likers: [],
    });
    instagram.getMediaMetadata.mockResolvedValue({
      caption: null,
      thumbnailUrl: null,
      commentCount: 3,
    });
    // Instagram returns comments from a stranger + two of our accounts.
    instagram.getPostComments.mockResolvedValue({
      total: 3,
      ok: true,
      comments: [
        { username: 'stranger', fullName: 'X', text: 'nice', createdAt: 200 },
        { username: 'alice', fullName: 'A', text: 'первый', createdAt: 100 },
        { username: 'bob', fullName: 'B', text: 'второй', createdAt: 300 },
      ],
    });
    repo.findOne.mockResolvedValue(null);
    accounts.findAll.mockResolvedValue([
      account({ id: 1, username: 'alice', fullName: 'Алиса' }),
      account({ id: 2, username: 'bob', fullName: 'Борис' }),
    ]);

    const detail = await service.create(POST_URL);

    // Called with (mediaId, shortcode); only active-account comments persisted.
    expect(instagram.getPostComments).toHaveBeenCalledWith('m1', 'ABC');
    const saved = repo.save.mock.calls[0][0];
    expect(saved.comments).toEqual([
      { username: 'alice', text: 'первый', commentedAt: 100 },
      { username: 'bob', text: 'второй', commentedAt: 300 },
    ]);
    // Detail maps them onto current accounts (fresh ФИО), newest first (bob 300).
    expect(detail.comments.map((c) => c.username)).toEqual(['bob', 'alice']);
    expect(detail.comments[0]).toMatchObject({
      id: 2,
      username: 'bob',
      fullName: 'Борис',
      text: 'второй',
      commentedAt: new Date(300 * 1000).toISOString(),
    });
  });

  it('should_keep_previous_comments_when_comment_fetch_soft_fails', async () => {
    // A transient failure (ok:false) must not wipe the stored snapshot.
    instagram.getPostLikers.mockResolvedValue({
      shortcode: 'ABC',
      mediaId: 'm1',
      userCount: 0,
      likers: [],
    });
    instagram.getMediaMetadata.mockResolvedValue({
      caption: null,
      thumbnailUrl: null,
      commentCount: 5,
    });
    instagram.getPostComments.mockResolvedValue({
      total: 0,
      comments: [],
      ok: false,
    });
    const stored = [{ username: 'alice', text: 'привет', commentedAt: 100 }];
    repo.findOne.mockResolvedValue({
      id: 5,
      postUrl: POST_URL,
      totalLikes: 0,
      comments: stored,
    });
    accounts.findAll.mockResolvedValue([account({ id: 1, username: 'alice' })]);

    const detail = await service.refresh(5);

    const saved = repo.save.mock.calls[0][0];
    expect(saved.comments).toEqual(stored);
    expect(detail.comments.map((c) => c.username)).toEqual(['alice']);
  });

  it('should_skip_comment_fetch_when_no_active_accounts', async () => {
    instagram.getPostLikers.mockResolvedValue({
      shortcode: 'ABC',
      mediaId: 'm1',
      userCount: 0,
      likers: [],
    });
    instagram.getMediaMetadata.mockResolvedValue({
      caption: null,
      thumbnailUrl: null,
      commentCount: 0,
    });
    repo.findOne.mockResolvedValue(null);
    accounts.findAll.mockResolvedValue([
      account({ id: 1, username: 'a', isActive: false }),
    ]);

    const detail = await service.create(POST_URL);

    expect(instagram.getPostComments).not.toHaveBeenCalled();
    expect(detail.comments).toEqual([]);
  });

  it('should_store_thumbnail_when_metadata_returns_url', async () => {
    instagram.getPostLikers.mockResolvedValue({
      shortcode: 'ABC',
      mediaId: '1',
      userCount: 0,
      likers: [],
    });
    instagram.getMediaMetadata.mockResolvedValue({
      caption: null,
      thumbnailUrl: 'http://img',
      commentCount: 0,
    });
    instagram.downloadImage.mockResolvedValue({
      buffer: Buffer.from('x'),
      mime: 'image/jpeg',
    });
    repo.findOne.mockResolvedValue(null);
    accounts.findAll.mockResolvedValue([]);

    const detail = await service.create(POST_URL);

    expect(instagram.downloadImage).toHaveBeenCalledWith('http://img');
    const saved = repo.save.mock.calls[0][0];
    expect(saved.thumbnailMime).toBe('image/jpeg');
    expect(detail.hasThumbnail).toBe(true);
  });

  it('should_mark_partial_when_likers_are_truncated', async () => {
    instagram.getPostLikers.mockResolvedValue({
      shortcode: 'ABC',
      mediaId: '1',
      userCount: 5000,
      likers: ['a'],
    });
    instagram.getMediaMetadata.mockResolvedValue({
      caption: null,
      thumbnailUrl: null,
      commentCount: 0,
    });
    repo.findOne.mockResolvedValue(null);
    accounts.findAll.mockResolvedValue([account({ id: 1, username: 'a' })]);

    const detail = await service.create(POST_URL);
    expect(detail.partial).toBe(true); // 1 fetched < 5000 reported
  });

  it('should_return_existing_post_on_unique_violation_race', async () => {
    instagram.getPostLikers.mockResolvedValue({
      shortcode: 'ABC',
      mediaId: '1',
      userCount: 10,
      likers: [],
    });
    instagram.getMediaMetadata.mockResolvedValue({
      caption: null,
      thumbnailUrl: null,
      commentCount: 0,
    });
    const winner: Partial<MonitoredPost> = {
      id: 7,
      shortcode: 'ABC',
      mediaId: '1',
      postUrl: POST_URL,
      caption: null,
      thumbnailMime: null,
      totalLikes: 10,
      likersFetched: 0,
      likers: [],
      lastCheckedAt: new Date(),
    };
    // existence check → null; save loses the unique-shortcode race; reload → winner
    repo.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce(winner);
    repo.save.mockRejectedValueOnce(
      new QueryFailedError('insert', undefined, {
        code: '23505',
      } as unknown as Error),
    );
    accounts.findAll.mockResolvedValue([]);

    const detail = await service.create(POST_URL);
    expect(detail.id).toBe(7);
  });

  it('should_throw_when_removing_missing_post', async () => {
    repo.delete.mockResolvedValue({ affected: 0 });
    await expect(service.remove(99)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('should_record_baseline_snapshot_on_first_check', async () => {
    instagram.getPostLikers.mockResolvedValue({
      shortcode: 'ABC',
      mediaId: '1',
      userCount: 100,
      likers: [],
    });
    instagram.getMediaMetadata.mockResolvedValue({
      caption: null,
      thumbnailUrl: null,
      commentCount: 7,
    });
    repo.findOne.mockResolvedValue(null);
    accounts.findAll.mockResolvedValue([]);

    await service.create(POST_URL);

    expect(snapshots.insert).toHaveBeenCalledTimes(1);
    expect(snapshots.insert).toHaveBeenCalledWith(
      expect.objectContaining({ totalLikes: 100, commentCount: 7 }),
    );
  });

  it('should_record_snapshot_only_when_likes_change_on_refresh', async () => {
    instagram.getMediaMetadata.mockResolvedValue({
      caption: null,
      thumbnailUrl: null,
      commentCount: 0,
    });
    accounts.findAll.mockResolvedValue([]);

    // Refresh with the same like count → no new history point.
    repo.findOne.mockResolvedValue({
      id: 5,
      postUrl: POST_URL,
      totalLikes: 50,
    });
    instagram.getPostLikers.mockResolvedValue({
      shortcode: 'ABC',
      mediaId: '1',
      userCount: 50,
      likers: [],
    });
    await service.refresh(5);
    expect(snapshots.insert).not.toHaveBeenCalled();

    // Refresh with a changed like count → one new history point.
    repo.findOne.mockResolvedValue({
      id: 5,
      postUrl: POST_URL,
      totalLikes: 50,
    });
    instagram.getPostLikers.mockResolvedValue({
      shortcode: 'ABC',
      mediaId: '1',
      userCount: 73,
      likers: [],
    });
    await service.refresh(5);
    expect(snapshots.insert).toHaveBeenCalledTimes(1);
    expect(snapshots.insert).toHaveBeenCalledWith(
      expect.objectContaining({ totalLikes: 73 }),
    );
  });

  it('should_compute_deltas_in_history_with_null_for_first_point', async () => {
    repo.findOne.mockResolvedValue({ id: 5 });
    snapshots.find.mockResolvedValue([
      { id: 1, totalLikes: 100, commentCount: 1, capturedAt: new Date() },
      { id: 2, totalLikes: 120, commentCount: 2, capturedAt: new Date() },
      { id: 3, totalLikes: 90, commentCount: 3, capturedAt: new Date() },
    ]);

    const history = await service.history(5);

    expect(history.map((h) => h.delta)).toEqual([null, 20, -30]);
  });

  it('should_throw_when_history_post_missing', async () => {
    repo.findOne.mockResolvedValue(null);
    await expect(service.history(99)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('should_skip_roles_unsubscribed_from_the_likes_mailing', async () => {
    mailings.subscribedIds.mockImplementation(
      (mailing: string, ids: readonly number[]) =>
        Promise.resolve(
          mailing === 'mail.likes' ? new Set<number>() : new Set(ids),
        ),
    );
    repo.findOne.mockResolvedValue({ id: 5, postUrl: POST_URL });
    telegram.isConfigured.mockReturnValue(true);
    telegram.sendReminders.mockResolvedValue({ sent: 0, failed: 0 });
    accounts.findAll.mockResolvedValue([
      account({ id: 1, username: 'alice', telegramChatId: '111' }),
    ]);

    const result = await service.remind(5);

    expect(result).toEqual({ recipients: 0, failed: 0 });
    const calls = telegram.sendReminders.mock
      .calls as TelegramReminderRecipient[][][];
    expect(calls[0][0]).toEqual([]);
  });

  // Переписанный текст напоминания о лайках доходит до письма — вместе с
  // подстановками, которые собирает не администратор, а код.
  it('should_send_the_custom_template_with_its_placeholders_filled', async () => {
    templates.render.mockImplementation(
      (_code: string, values: Record<string, string>) =>
        `Пост ждёт: ${values.ссылка}`,
    );
    repo.findOne.mockResolvedValue({ id: 5, postUrl: POST_URL });
    telegram.isConfigured.mockReturnValue(true);
    telegram.sendReminders.mockResolvedValue({ sent: 1, failed: 0 });
    accounts.findAll.mockResolvedValue([
      account({ id: 1, username: 'alice', telegramChatId: '111' }),
    ]);

    await service.remind(5);

    const calls = telegram.sendReminders.mock
      .calls as TelegramReminderRecipient[][][];
    expect(calls[0][0][0].text).toBe(`Пост ждёт: ${POST_URL}`);
  });

  it('should_dm_registered_active_accounts_only', async () => {
    repo.findOne.mockResolvedValue({ id: 5, postUrl: POST_URL });
    telegram.isConfigured.mockReturnValue(true);
    telegram.sendReminders.mockResolvedValue({ sent: 2, failed: 0 });
    accounts.findAll.mockResolvedValue([
      account({
        id: 1,
        username: 'alice',
        fullName: 'Alice',
        telegramChatId: '111',
      }),
      account({
        id: 2,
        username: 'bob',
        fullName: null,
        telegramChatId: '222',
      }),
      // Active but not registered (no chat id) — excluded.
      account({ id: 3, username: 'dave', telegramChatId: null }),
      // Registered but inactive — excluded.
      account({
        id: 4,
        username: 'carol',
        isActive: false,
        telegramChatId: '444',
      }),
    ]);

    const result = await service.remind(5);

    expect(result).toEqual({ recipients: 2, failed: 0 });
    const calls = telegram.sendReminders.mock
      .calls as TelegramReminderRecipient[][][];
    const recipients = calls[0][0];
    expect(recipients.map((r) => r.chatId)).toEqual(['111', '222', null]);
    expect(recipients[0].text).toContain('Alice');
    expect(recipients[0].text).toContain(POST_URL);
  });

  // 429 от Telegram троттлер считает в failed и идёт дальше — молчать об этом
  // нельзя, иначе частичная доставка читается как полный успех.
  it('should_report_undelivered_reminders', async () => {
    repo.findOne.mockResolvedValue({ id: 5, postUrl: POST_URL });
    telegram.isConfigured.mockReturnValue(true);
    telegram.sendReminders.mockResolvedValue({ sent: 1, failed: 1 });
    accounts.findAll.mockResolvedValue([
      account({ id: 1, username: 'alice', telegramChatId: '111' }),
      account({ id: 2, username: 'bob', telegramChatId: '222' }),
    ]);

    const result = await service.remind(5);

    expect(result).toEqual({ recipients: 1, failed: 1 });
  });

  it('should_throw_503_when_bot_not_configured', async () => {
    repo.findOne.mockResolvedValue({ id: 5, postUrl: POST_URL });
    telegram.isConfigured.mockReturnValue(false);

    await expect(service.remind(5)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(telegram.sendReminders).not.toHaveBeenCalled();
  });

  it('should_throw_when_reminding_missing_post', async () => {
    repo.findOne.mockResolvedValue(null);
    await expect(service.remind(99)).rejects.toBeInstanceOf(NotFoundException);
  });

  describe('getNonCommenters', () => {
    it('should_report_not_found_for_unmonitored_post', async () => {
      repo.findOne.mockResolvedValue(null);
      const res = await service.getNonCommenters(POST_URL);
      expect(res.found).toBe(false);
      expect(res.nonCommenters).toEqual([]);
    });

    it('should_flag_empty_snapshot', async () => {
      repo.findOne.mockResolvedValue({ shortcode: 'ABC', comments: [] });
      accounts.findAll.mockResolvedValue([
        account({
          username: 'john',
          fullName: 'John',
          telegramUsername: 'john_tg',
        }),
      ]);
      const res = await service.getNonCommenters(POST_URL);
      expect(res.found).toBe(true);
      expect(res.snapshotEmpty).toBe(true);
    });

    it('should_list_active_accounts_missing_from_comments', async () => {
      repo.findOne.mockResolvedValue({
        shortcode: 'ABC',
        comments: [{ username: 'john', text: 'hi', commentedAt: 1 }],
      });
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
      repo.findOne.mockResolvedValue({
        shortcode: 'ABC',
        comments: [{ username: 'john', text: 'hi', commentedAt: 1 }],
      });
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
    const CHECKED_AT = new Date('2026-08-03T10:00:00Z');

    // Общие моки между тестами не сбрасываются: предыдущий тест оставляет бота
    // «ненастроенным», а sendReminders без явного значения возвращает undefined.
    beforeEach(() => {
      telegram.isConfigured.mockReturnValue(true);
      telegram.sendReminders.mockResolvedValue({ sent: 1, failed: 0 });
    });

    it('should_skip_roles_unsubscribed_from_the_comments_mailing', async () => {
      // Отписка от комментариев не трогает лайки: это две разные галочки.
      mailings.subscribedIds.mockImplementation(
        (mailing: string, ids: readonly number[]) =>
          Promise.resolve(
            mailing === 'mail.comments' ? new Set<number>() : new Set(ids),
          ),
      );
      repo.findOne.mockResolvedValue({
        id: 5,
        postUrl: POST_URL,
        lastCheckedAt: CHECKED_AT,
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
        lastCheckedAt: CHECKED_AT,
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
        lastCheckedAt: null,
        comments: [],
      });
      accounts.findAll.mockResolvedValue([
        account({ id: 1, username: 'jane', telegramChatId: '222' }),
      ]);

      const result = await service.remindNonCommenters(5);

      expect(result).toEqual({ status: 'never-checked' });
      expect(telegram.sendReminders).not.toHaveBeenCalled();
    });

    // Снимок хранит комментарии только наших активных аккаунтов, поэтому у
    // проверенного поста, под которым написали одни посторонние, он пуст. Это
    // не «нет данных», а ровно тот случай, ради которого кнопка и нужна.
    it('should_remind_everyone_when_a_checked_post_has_no_colleague_comments', async () => {
      repo.findOne.mockResolvedValue({
        id: 5,
        postUrl: POST_URL,
        lastCheckedAt: CHECKED_AT,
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
        lastCheckedAt: CHECKED_AT,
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
        lastCheckedAt: CHECKED_AT,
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
        lastCheckedAt: CHECKED_AT,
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
        lastCheckedAt: CHECKED_AT,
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
        lastCheckedAt: CHECKED_AT,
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
        lastCheckedAt: CHECKED_AT,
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

  describe('sync', () => {
    it('should_import_only_new_media_and_classify_reels', async () => {
      settings.get.mockReturnValue('ssi.gp.kg');
      instagram.listRecentMedia.mockResolvedValue([
        {
          shortcode: 'NEW1',
          mediaId: '10',
          caption: 'post',
          thumbnailUrl: null,
          mediaType: 'post',
        },
        {
          shortcode: 'REEL1',
          mediaId: '11',
          caption: 'reel',
          thumbnailUrl: null,
          mediaType: 'reel',
        },
        {
          shortcode: 'OLD',
          mediaId: '12',
          caption: 'existing',
          thumbnailUrl: null,
          mediaType: 'post',
        },
      ]);
      // NEW1/REEL1 are unseen; OLD already exists.
      repo.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 9, shortcode: 'OLD' });

      const result = await service.sync();

      expect(instagram.listRecentMedia).toHaveBeenCalledWith('ssi.gp.kg', 10);
      expect(result).toEqual({ imported: 2, skipped: 1, seen: 3 });
      const saved = repo.save.mock.calls.map(
        (c) => c[0] as Partial<MonitoredPost>,
      );
      expect(saved.map((p) => p.shortcode)).toEqual(['NEW1', 'REEL1']);
      expect(saved[1].mediaType).toBe('reel');
      expect(saved[1].postUrl).toBe('https://www.instagram.com/reel/REEL1/');
    });

    it('should_store_the_instagram_publish_time_on_import', async () => {
      settings.get.mockReturnValue('ssi.gp.kg');
      instagram.listRecentMedia.mockResolvedValue([
        {
          shortcode: 'NEW1',
          mediaId: '10',
          caption: null,
          thumbnailUrl: null,
          mediaType: 'post',
          takenAt: 1_700_000_000,
        },
      ]);
      repo.findOne.mockResolvedValueOnce(null);

      await service.sync();

      const saved = repo.save.mock.calls[0][0] as Partial<MonitoredPost>;
      expect(saved.takenAt).toEqual(new Date(1_700_000_000 * 1000));
    });

    it('should_backfill_publish_time_for_an_existing_post_that_lacks_it', async () => {
      settings.get.mockReturnValue('ssi.gp.kg');
      instagram.listRecentMedia.mockResolvedValue([
        {
          shortcode: 'OLD',
          mediaId: '12',
          caption: null,
          thumbnailUrl: null,
          mediaType: 'post',
          takenAt: 1_700_000_500,
        },
      ]);
      repo.findOne.mockResolvedValueOnce({
        id: 9,
        shortcode: 'OLD',
        takenAt: null,
      });

      const result = await service.sync();

      expect(result).toEqual({ imported: 0, skipped: 1, seen: 1 });
      const saved = repo.save.mock.calls.map(
        (c) => c[0] as Partial<MonitoredPost>,
      );
      expect(saved).toHaveLength(1);
      expect(saved[0].id).toBe(9);
      expect(saved[0].takenAt).toEqual(new Date(1_700_000_500 * 1000));
    });

    it('should_throw_when_no_source_account_configured', async () => {
      settings.get.mockReturnValue('');

      await expect(service.sync()).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(instagram.listRecentMedia).not.toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('should_order_by_newest_publish_time_first_then_recently_added', async () => {
      repo.find.mockResolvedValue([]);
      accounts.findAll.mockResolvedValue([]);

      await service.findAll();

      expect(repo.find).toHaveBeenCalledWith({
        order: {
          takenAt: { direction: 'DESC', nulls: 'LAST' },
          createdAt: 'DESC',
        },
      });
    });
  });
});
