import { NotificationChannelService } from '../notifications/notification-channel.service';
import {
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { AccountsService } from '../accounts/accounts.service';
import { InstagramService } from '../instagram/instagram.service';
import { MailingRecipientsService } from '../mailings/mailing-recipients.service';
import { MailingTemplatesService } from '../mailings/mailing-templates.service';
import { extractShortcode } from '../instagram/instagram.util';
import { Account } from '../accounts/entities/account.entity';
import { reminderValues } from '../telegram/telegram-reminder.util';
import { SettingsService } from '../settings/settings.service';
import {
  MonitoredPost,
  type MonitoredPostComment,
  type MonitoredPostMediaType,
} from './entities/monitored-post.entity';
import { MonitoredPostSnapshot } from './entities/monitored-post-snapshot.entity';

const PG_UNIQUE_VIOLATION = '23505';

// Settings key holding the org's own Instagram account — the source for the
// "import latest posts" sync (same account users must be subscribed to).
const SUBSCRIPTION_TARGET_KEY = 'subscription.target_username';

// How many of the newest media items each sync pulls from the org profile.
const SYNC_MEDIA_LIMIT = 10;

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof QueryFailedError &&
    (error.driverError as { code?: string })?.code === PG_UNIQUE_VIOLATION
  );
}

function mediaTypeFromUrl(url: string): MonitoredPostMediaType {
  return /\/reels?\//.test(url) ? 'reel' : 'post';
}

// Canonical web URL for a shortcode. Reels keep the /reel/ path so the link
// opens the reel player; everything else uses /p/.
function buildPostUrl(
  shortcode: string,
  mediaType: MonitoredPostMediaType,
): string {
  const segment = mediaType === 'reel' ? 'reel' : 'p';
  return `https://www.instagram.com/${segment}/${shortcode}/`;
}

// Result of importing the org profile's latest media into monitoring.
export interface SyncResult {
  // Newly monitored items created by this run.
  imported: number;
  // Items already monitored, left untouched.
  skipped: number;
  // Total media items seen on the profile this run.
  seen: number;
}

export interface MonitoredPostSummary {
  id: number;
  shortcode: string;
  postUrl: string;
  mediaType: MonitoredPostMediaType;
  caption: string | null;
  hasThumbnail: boolean;
  totalLikes: number;
  commentCount: number;
  likersFetched: number;
  lastCheckedAt: Date | null;
  // Active accounts checked. When the likers list is truncated (partial), an
  // account we didn't find is "unknown", not confirmed "not liked" — Instagram
  // only returns ~100 ranked likers, so a like beyond that window is invisible.
  checked: number;
  notLikedCount: number;
  unknownCount: number;
  // Instagram caps the likers list (~100); when true, absence from the fetched
  // likers means "unknown" (may have liked beyond the window), not "not liked".
  partial: boolean;
}

// 'unknown' only occurs on a partial fetch: the account isn't among the ~100
// returned likers, but a like beyond that window can't be ruled out.
export type LikeStatus = 'liked' | 'not_liked' | 'unknown';

export interface MonitoredPostResultItem {
  id: number;
  username: string;
  fullName: string | null;
  status: LikeStatus;
}

// Actionable-first ordering: confirmed non-likers, then unknown, then likers.
const STATUS_ORDER: Record<LikeStatus, number> = {
  not_liked: 0,
  unknown: 1,
  liked: 2,
};

// A comment left by one of our monitored accounts on the post.
export interface MonitoredPostCommentItem {
  id: number;
  username: string;
  fullName: string | null;
  text: string;
  // ISO timestamp of the comment (from Instagram's created_at).
  commentedAt: string;
}

export interface MonitoredPostDetail extends MonitoredPostSummary {
  likedCount: number;
  results: MonitoredPostResultItem[];
  // Comments left by our active accounts, newest first.
  comments: MonitoredPostCommentItem[];
}

export interface MonitoredPostHistoryItem {
  id: number;
  totalLikes: number;
  commentCount: number;
  // Change in totalLikes vs the previous snapshot; null for the first point.
  delta: number | null;
  capturedAt: Date;
}

export interface RemindResult {
  // Сколько сообщений реально ушло (после анти-бан ограничения).
  recipients: number;
  // Сколько не доставлено. Троттлер считает сюда 429 и идёт дальше, а не бросает
  // исключение, — без этого числа частичная доставка выглядела бы полным успехом.
  failed: number;
}

// Исход рассылки напоминания о комментарии. Причины «никому не ушло» разобраны
// по вариантам: администратору «все прокомментировали» и «снимок пуст» — разные
// новости, а одинаковый ноль получателей склеил бы их в одно.
// `never-checked`, а не «пустой снимок»: снимок хранит комментарии ТОЛЬКО наших
// активных аккаунтов, поэтому у проверенного поста, под которым не написал никто
// из сотрудников, он тоже пуст — а это как раз повод напомнить всем.
export type RemindCommentsOutcome =
  | { status: 'sent'; recipients: number; failed: number; unreachable: number }
  | { status: 'never-checked' }
  | { status: 'everyone-commented' }
  | { status: 'nobody-reachable'; nonCommenters: number }
  | { status: 'nobody-subscribed'; nonCommenters: number };

export interface NonCommenterAccount {
  username: string;
  fullName: string | null;
  telegramUsername: string | null;
}

export interface NonCommentersResult {
  postUrl: string;
  // Пост найден в мониторинге.
  found: boolean;
  // Снимок комментариев пуст (пост ни разу не обновляли в вебе).
  snapshotEmpty: boolean;
  // Все активные аккаунты прокомментировали.
  everyoneCommented: boolean;
  nonCommenters: NonCommenterAccount[];
}

@Injectable()
export class MonitoringService {
  constructor(
    @InjectRepository(MonitoredPost)
    private readonly repo: Repository<MonitoredPost>,
    @InjectRepository(MonitoredPostSnapshot)
    private readonly snapshots: Repository<MonitoredPostSnapshot>,
    private readonly instagram: InstagramService,
    private readonly accounts: AccountsService,
    private readonly settings: SettingsService,
    @Inject(NotificationChannelService)
    private readonly telegram: NotificationChannelService,
    private readonly mailings: MailingRecipientsService,
    private readonly templates: MailingTemplatesService,
  ) {}

  // Imports the org account's latest media into monitoring. Only new shortcodes
  // are created (existing ones are left as-is, keeping their like history); the
  // like-check runs later per-post via refresh. The source is the subscription
  // target (@ssi.gp.kg) — the same account users must follow.
  async sync(): Promise<SyncResult> {
    const username = this.settings.get(SUBSCRIPTION_TARGET_KEY)?.trim();
    if (!username) {
      throw new ServiceUnavailableException(
        'Аккаунт Instagram для импорта не задан (subscription.target_username).',
      );
    }

    const media = await this.instagram.listRecentMedia(
      username,
      SYNC_MEDIA_LIMIT,
    );

    let imported = 0;
    let skipped = 0;
    for (const item of media) {
      const existing = await this.repo.findOne({
        where: { shortcode: item.shortcode },
      });
      if (existing) {
        // Backfill the publish time for rows imported before it was captured,
        // so they take their correct place in the newest-first order.
        if (existing.takenAt === null && item.takenAt != null) {
          existing.takenAt = new Date(item.takenAt * 1000);
          await this.repo.save(existing);
        }
        skipped++;
        continue;
      }

      const post = this.repo.create({
        shortcode: item.shortcode,
        mediaId: item.mediaId,
        postUrl: buildPostUrl(item.shortcode, item.mediaType),
        mediaType: item.mediaType,
        caption: item.caption,
        takenAt: item.takenAt != null ? new Date(item.takenAt * 1000) : null,
      });
      if (item.thumbnailUrl) {
        const image = await this.instagram.downloadImage(item.thumbnailUrl);
        if (image) {
          post.thumbnail = image.buffer;
          post.thumbnailMime = image.mime;
        }
      }

      try {
        await this.repo.save(post);
        imported++;
      } catch (error) {
        // Lost a race on the unique shortcode — already monitored, count as skip.
        if (isUniqueViolation(error)) {
          skipped++;
          continue;
        }
        throw error;
      }
    }

    return { imported, skipped, seen: media.length };
  }

  async create(postUrl: string): Promise<MonitoredPostDetail> {
    // Derive the shortcode locally (no I/O) so the likers fetch happens once,
    // inside runCheck.
    const shortcode = extractShortcode(postUrl);
    const existing = await this.repo.findOne({ where: { shortcode } });
    const post = existing ?? this.repo.create({ shortcode });
    const accounts = await this.accounts.findAll();
    try {
      await this.runCheck(post, postUrl, accounts);
    } catch (error) {
      // Lost a concurrent insert race on the unique shortcode — the other
      // request already created it; return that winner instead of a 500.
      if (!existing && isUniqueViolation(error)) {
        const winner = await this.repo.findOne({ where: { shortcode } });
        if (winner) {
          return this.toDetail(winner, accounts);
        }
      }
      throw error;
    }
    return this.toDetail(post, accounts);
  }

  async findAll(): Promise<MonitoredPostSummary[]> {
    const [posts, accounts] = await Promise.all([
      // Newest-first by Instagram publish time (like Instagram); rows without a
      // captured `takenAt` sort last, then most-recently-added first.
      this.repo.find({
        order: {
          takenAt: { direction: 'DESC', nulls: 'LAST' },
          createdAt: 'DESC',
        },
      }),
      this.accounts.findAll(),
    ]);
    return posts.map((post) => this.toSummary(post, accounts));
  }

  async findOne(id: number): Promise<MonitoredPostDetail> {
    const post = await this.getOrThrow(id);
    return this.toDetail(post, await this.accounts.findAll());
  }

  // Из уже сохранённого снимка комментариев вычисляет активные аккаунты, не
  // оставившие комментарий. НЕ ходит в Instagram (данные — только из БД).
  async getNonCommenters(postUrl: string): Promise<NonCommentersResult> {
    const shortcode = extractShortcode(postUrl);
    const post = await this.repo.findOne({ where: { shortcode } });
    if (!post) {
      return {
        postUrl,
        found: false,
        snapshotEmpty: false,
        everyoneCommented: false,
        nonCommenters: [],
      };
    }

    const nonCommenters = this.nonCommenterAccounts(
      post,
      await this.accounts.findAll(),
    );

    return {
      postUrl,
      found: true,
      snapshotEmpty: (post.comments ?? []).length === 0,
      everyoneCommented: nonCommenters.length === 0,
      nonCommenters: nonCommenters.map((a) => ({
        username: a.username,
        fullName: a.fullName,
        telegramUsername: a.telegramUsername,
      })),
    };
  }

  // Единственное определение «не оставил комментарий»: им пользуются и команда
  // /comments, и кнопка рассылки. Два независимых фильтра рано или поздно дали
  // бы на один и тот же пост разные ответы.
  private nonCommenterAccounts(
    post: MonitoredPost,
    accounts: Account[],
  ): Account[] {
    const commenters = new Set(
      (post.comments ?? []).map((c) => c.username.trim().toLowerCase()),
    );
    return accounts.filter(
      (account) => account.isActive && !commenters.has(account.username),
    );
  }

  // Напоминание тем, кто ещё не оставил комментарий. Данные — из сохранённого
  // снимка, в Instagram метод не ходит: снимок обновляет «Обновить».
  //
  // Непроверенный пост — отказ, а не рассылка: пока проверки не было, «не
  // комментировал» истинно для всех, и напоминание ушло бы всей организации,
  // включая тех, кто уже написал. Признак — `lastCheckedAt`, а НЕ пустой снимок:
  // снимок хранит комментарии только наших активных аккаунтов, поэтому у
  // проверенного поста, под которым не написал никто из сотрудников, он тоже
  // пуст — и это ровно тот случай, ради которого кнопка и нужна.
  async remindNonCommenters(id: number): Promise<RemindCommentsOutcome> {
    const post = await this.getOrThrow(id);
    if (!this.telegram.isConfigured()) {
      throw new ServiceUnavailableException(
        'Telegram-бот не настроен (нет токена).',
      );
    }
    if (post.lastCheckedAt === null) {
      return { status: 'never-checked' };
    }

    const nonCommenters = this.nonCommenterAccounts(
      post,
      await this.accounts.findAll(),
    );
    if (nonCommenters.length === 0) {
      return { status: 'everyone-commented' };
    }

    // Подписка просеивает уже отобранных: кто не прокомментировал — это данные,
    // слать роли или нет — решение администратора. Отдельно от лайков: это два
    // разных повода написать человеку.
    const subscribed = await this.mailings.subscribedIds(
      'mail.comments',
      nonCommenters.map((account) => account.id),
    );
    const audience = nonCommenters.filter((account) =>
      subscribed.has(account.id),
    );
    // «Отписаны» и «нет чата с ботом» разведены намеренно: первое администратор
    // чинит галочкой в ролях, второе — просьбой открыть бота. Один общий ответ
    // отправил бы его чинить не то.
    if (audience.length === 0) {
      return {
        status: 'nobody-subscribed',
        nonCommenters: nonCommenters.length,
      };
    }
    const reachableIds = await this.telegram.reachableAccountIds(
      audience.map((account) => account.id),
    );
    const reachable = audience.filter((account) =>
      reachableIds.has(account.id),
    );
    if (reachable.length === 0) {
      return { status: 'nobody-reachable', nonCommenters: audience.length };
    }

    // `failed` не выбрасываем: троттлер считает в него 429 и идёт дальше, и без
    // этого числа «Отправлено: 3» из пяти читалось бы как полный успех.
    const { sent, failed } = await this.telegram.sendReminders(
      reachable.map((account) => ({
        accountId: account.id,
        chatId: account.telegramChatId,
        link: `/posts/${post.id}`,
        text: this.templates.render(
          'mail.comments',
          reminderValues(post.postUrl, account.fullName),
        ),
      })),
    );
    return {
      status: 'sent',
      recipients: sent,
      failed,
      unreachable: audience.length - reachable.length,
    };
  }

  async refresh(id: number): Promise<MonitoredPostDetail> {
    const post = await this.getOrThrow(id);
    const accounts = await this.accounts.findAll();
    await this.runCheck(post, post.postUrl, accounts);
    return this.toDetail(post, accounts);
  }

  // Шлёт напоминание о посте в личку каждому активному аккаунту, который
  // зарегистрировался в боте (есть telegramChatId). Fail-fast (503), если у
  // бота нет токена. Возвращает число реально отправленных сообщений.
  async remind(id: number): Promise<RemindResult> {
    const post = await this.getOrThrow(id);
    if (!this.telegram.isConfigured()) {
      throw new ServiceUnavailableException(
        'Telegram-бот не настроен (нет токена).',
      );
    }
    const withChat = (await this.accounts.findAll()).filter(
      (account) => account.isActive,
    );
    const subscribed = await this.mailings.subscribedIds(
      'mail.likes',
      withChat.map((account) => account.id),
    );
    const recipients = withChat
      .filter((account) => subscribed.has(account.id))
      .map((account) => ({
        accountId: account.id,
        chatId: account.telegramChatId,
        link: `/posts/${post.id}`,
        text: this.templates.render(
          'mail.likes',
          reminderValues(post.postUrl, account.fullName),
        ),
      }));
    const { sent, failed } = await this.telegram.sendReminders(recipients);
    return { recipients: sent, failed };
  }

  // Like-count timeline, oldest first, with the per-step delta precomputed so
  // the client just renders it.
  async history(id: number): Promise<MonitoredPostHistoryItem[]> {
    await this.getOrThrow(id);
    const snapshots = await this.snapshots.find({
      where: { monitoredPostId: id },
      order: { capturedAt: 'ASC', id: 'ASC' },
    });
    let previous: number | null = null;
    return snapshots.map((snapshot) => {
      const delta = previous === null ? null : snapshot.totalLikes - previous;
      previous = snapshot.totalLikes;
      return {
        id: snapshot.id,
        totalLikes: snapshot.totalLikes,
        commentCount: snapshot.commentCount,
        delta,
        capturedAt: snapshot.capturedAt,
      };
    });
  }

  async remove(id: number): Promise<void> {
    const result = await this.repo.delete(id);
    if (result.affected === 0) {
      throw new NotFoundException(`Monitored post ${id} not found`);
    }
  }

  async getThumbnail(
    id: number,
  ): Promise<{ buffer: Buffer; mime: string } | null> {
    const post = await this.repo
      .createQueryBuilder('post')
      .addSelect('post.thumbnail')
      .where('post.id = :id', { id })
      .getOne();
    if (!post?.thumbnail || !post.thumbnailMime) return null;
    return { buffer: post.thumbnail, mime: post.thumbnailMime };
  }

  // Fetches likes + metadata + thumbnail + our accounts' comments and persists
  // them onto the post.
  private async runCheck(
    post: MonitoredPost,
    postUrl: string,
    accounts: Account[],
  ): Promise<void> {
    // undefined for a not-yet-saved post → forces the first baseline snapshot.
    const previousLikes = post.totalLikes;
    const { shortcode, mediaId, userCount, likers } =
      await this.instagram.getPostLikers(postUrl);

    post.shortcode = shortcode;
    post.mediaId = mediaId;
    post.postUrl = postUrl;
    post.mediaType = mediaTypeFromUrl(postUrl);
    post.totalLikes = userCount;
    post.likersFetched = likers.length;
    post.likers = likers;
    post.lastCheckedAt = new Date();

    const meta = await this.instagram.getMediaMetadata(mediaId);
    post.caption = meta.caption;
    post.commentCount = meta.commentCount;
    if (meta.takenAt != null) {
      post.takenAt = new Date(meta.takenAt * 1000);
    }
    if (meta.thumbnailUrl) {
      const image = await this.instagram.downloadImage(meta.thumbnailUrl);
      if (image) {
        post.thumbnail = image.buffer;
        post.thumbnailMime = image.mime;
      }
    }

    post.comments = await this.collectAccountComments(
      mediaId,
      shortcode,
      accounts,
      post.comments ?? [],
    );

    await this.repo.save(post);
    await this.recordSnapshot(post, previousLikes);
  }

  // Fetches the post's comments and keeps only those authored by an active
  // account — we persist a snapshot of who commented and what they wrote. On a
  // soft fetch failure the previous snapshot is kept, so a transient Instagram
  // hiccup never wipes known comments.
  private async collectAccountComments(
    mediaId: string,
    shortcode: string,
    accounts: Account[],
    previous: MonitoredPostComment[],
  ): Promise<MonitoredPostComment[]> {
    const active = new Set(
      accounts.filter((account) => account.isActive).map((a) => a.username),
    );
    if (active.size === 0) return [];
    const { comments, ok } = await this.instagram.getPostComments(
      mediaId,
      shortcode,
    );
    if (!ok) return previous;
    return comments
      .filter((comment) => active.has(comment.username))
      .map((comment) => ({
        username: comment.username,
        text: comment.text,
        commentedAt: comment.createdAt,
      }));
  }

  // Appends a history point only when the like count actually moved (or on the
  // very first check), keeping the timeline free of no-op rows.
  private async recordSnapshot(
    post: MonitoredPost,
    previousLikes: number | undefined,
  ): Promise<void> {
    const changed =
      previousLikes === undefined || post.totalLikes !== previousLikes;
    if (!changed) return;
    await this.snapshots.insert({
      monitoredPostId: post.id,
      totalLikes: post.totalLikes,
      commentCount: post.commentCount,
      capturedAt: post.lastCheckedAt ?? new Date(),
    });
  }

  private async getOrThrow(id: number): Promise<MonitoredPost> {
    const post = await this.repo.findOne({ where: { id } });
    if (!post) throw new NotFoundException(`Monitored post ${id} not found`);
    return post;
  }

  private buildResults(
    post: MonitoredPost,
    accounts: Account[],
  ): MonitoredPostResultItem[] {
    const likerSet = new Set(post.likers);
    const partial = post.likersFetched < post.totalLikes;
    return accounts
      .filter((account) => account.isActive)
      .map((account) => ({
        id: account.id,
        username: account.username,
        fullName: account.fullName,
        status: likerSet.has(account.username)
          ? ('liked' as const)
          : partial
            ? ('unknown' as const)
            : ('not_liked' as const),
      }))
      .sort(
        (a, b) =>
          STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
          a.username.localeCompare(b.username),
      );
  }

  // Assembles the scalar summary from an already-computed results list, so
  // buildResults runs exactly once per response.
  private summarize(
    post: MonitoredPost,
    results: MonitoredPostResultItem[],
  ): MonitoredPostSummary {
    return {
      id: post.id,
      shortcode: post.shortcode,
      postUrl: post.postUrl,
      mediaType: post.mediaType,
      caption: post.caption,
      hasThumbnail: Boolean(post.thumbnailMime),
      totalLikes: post.totalLikes,
      commentCount: post.commentCount,
      likersFetched: post.likersFetched,
      lastCheckedAt: post.lastCheckedAt,
      checked: results.length,
      notLikedCount: results.filter((r) => r.status === 'not_liked').length,
      unknownCount: results.filter((r) => r.status === 'unknown').length,
      partial: post.likersFetched < post.totalLikes,
    };
  }

  private toSummary(
    post: MonitoredPost,
    accounts: Account[],
  ): MonitoredPostSummary {
    return this.summarize(post, this.buildResults(post, accounts));
  }

  // Maps the stored comment snapshot onto the current active accounts (for a
  // fresh full name), dropping comments whose author is no longer active.
  // Newest first.
  private buildComments(
    post: MonitoredPost,
    accounts: Account[],
  ): MonitoredPostCommentItem[] {
    const byUsername = new Map(
      accounts.filter((a) => a.isActive).map((a) => [a.username, a]),
    );
    return (post.comments ?? [])
      .map((comment): MonitoredPostCommentItem | null => {
        const account = byUsername.get(comment.username);
        if (!account) return null;
        return {
          id: account.id,
          username: account.username,
          fullName: account.fullName,
          text: comment.text,
          commentedAt: new Date(comment.commentedAt * 1000).toISOString(),
        };
      })
      .filter((c): c is MonitoredPostCommentItem => c !== null)
      .sort((a, b) => b.commentedAt.localeCompare(a.commentedAt));
  }

  private toDetail(
    post: MonitoredPost,
    accounts: Account[],
  ): MonitoredPostDetail {
    const results = this.buildResults(post, accounts);
    const summary = this.summarize(post, results);
    return {
      ...summary,
      likedCount: results.filter((r) => r.status === 'liked').length,
      results,
      comments: this.buildComments(post, accounts),
    };
  }
}
