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
import { extractShortcode } from '../instagram/instagram.util';
import { Account } from '../accounts/entities/account.entity';
import {
  WHATSAPP_GATEWAY,
  type WhatsappGateway,
} from '../whatsapp/whatsapp.gateway';
import { buildReminderText } from '../whatsapp/whatsapp.util';
import {
  MonitoredPost,
  type MonitoredPostComment,
} from './entities/monitored-post.entity';
import { MonitoredPostSnapshot } from './entities/monitored-post-snapshot.entity';

const PG_UNIQUE_VIOLATION = '23505';

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof QueryFailedError &&
    (error.driverError as { code?: string })?.code === PG_UNIQUE_VIOLATION
  );
}

export interface MonitoredPostSummary {
  id: number;
  shortcode: string;
  postUrl: string;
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
  // How many recipients were queued for delivery (after the anti-ban cap).
  recipients: number;
}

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
    @Inject(WHATSAPP_GATEWAY)
    private readonly whatsapp: WhatsappGateway,
  ) {}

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
      this.repo.find({ order: { lastCheckedAt: 'DESC' } }),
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

    const snapshot = post.comments ?? [];
    const commenters = new Set(
      snapshot.map((c) => c.username.trim().toLowerCase()),
    );
    const active = (await this.accounts.findAll()).filter((a) => a.isActive);
    const nonCommenters = active
      .filter((a) => !commenters.has(a.username))
      .map((a) => ({
        username: a.username,
        fullName: a.fullName,
        telegramUsername: a.telegramUsername,
      }));

    return {
      postUrl,
      found: true,
      snapshotEmpty: snapshot.length === 0,
      everyoneCommented: nonCommenters.length === 0,
      nonCommenters,
    };
  }

  async refresh(id: number): Promise<MonitoredPostDetail> {
    const post = await this.getOrThrow(id);
    const accounts = await this.accounts.findAll();
    await this.runCheck(post, post.postUrl, accounts);
    return this.toDetail(post, accounts);
  }

  // Queues a "like within 12 hours" WhatsApp reminder to every active account,
  // each personalized with the recipient's name. Fails fast (503) when the
  // WhatsApp gateway is not connected — we never silently drop the request.
  async remind(id: number): Promise<RemindResult> {
    const post = await this.getOrThrow(id);
    if (!this.whatsapp.isConnected()) {
      throw new ServiceUnavailableException(
        'WhatsApp не подключён — отсканируйте QR на сервере, чтобы привязать номер.',
      );
    }
    const accounts = await this.accounts.findAll();
    const recipients = accounts
      .filter((account) => account.isActive)
      .map((account) => ({
        phone: account.phone,
        text: buildReminderText(
          account.fullName ?? account.username,
          post.postUrl,
        ),
      }));
    const queued = this.whatsapp.enqueueBroadcast(recipients);
    return { recipients: queued };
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
    post.totalLikes = userCount;
    post.likersFetched = likers.length;
    post.likers = likers;
    post.lastCheckedAt = new Date();

    const meta = await this.instagram.getMediaMetadata(mediaId);
    post.caption = meta.caption;
    post.commentCount = meta.commentCount;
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
