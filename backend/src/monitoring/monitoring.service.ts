import { NotificationChannelService } from '../notifications/notification-channel.service';
import {
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsSelect, Repository } from 'typeorm';
import { AccountsService } from '../accounts/accounts.service';
import { MailingRecipientsService } from '../mailings/mailing-recipients.service';
import { MailingTemplatesService } from '../mailings/mailing-templates.service';
import { extractShortcode } from '../instagram/instagram.util';
import { Account } from '../accounts/entities/account.entity';
import { reminderValues } from '../telegram/telegram-reminder.util';
import {
  MonitoredPost,
  type MonitoredPostMediaType,
} from './entities/monitored-post.entity';
import {
  MonitoringGraphService,
  type SyncResult,
} from './monitoring-graph.service';

export type { SyncResult };

export interface MonitoredPostSummary {
  id: number;
  shortcode: string;
  postUrl: string;
  mediaType: MonitoredPostMediaType;
  caption: string | null;
  hasThumbnail: boolean;
  commentCount: number;
  // Последний снимок комментариев; null — комментарии ещё не проверялись.
  commentsCheckedAt: Date | null;
}

// A comment left by one of our monitored accounts on the post.
export interface MonitoredPostCommentItem {
  id: number;
  username: string;
  fullName: string | null;
  text: string;
  // ISO-время комментария (снимок хранит его в unix-секундах).
  commentedAt: string;
}

export interface MonitoredPostAccountItem {
  id: number;
  username: string;
  fullName: string | null;
}

export interface MonitoredPostDetail extends MonitoredPostSummary {
  // Сколько активных аккаунтов сопоставлено со снимком комментариев.
  checked: number;
  // Comments left by our active accounts, newest first.
  comments: MonitoredPostCommentItem[];
  // Активные аккаунты без комментария под постом, по логину.
  nonCommenters: MonitoredPostAccountItem[];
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
  // Комментарии поста ещё не проверялись. Пустой снимок у проверенного поста —
  // это «никто из сотрудников не написал», а не «нет данных».
  neverChecked: boolean;
  // Все активные аккаунты прокомментировали.
  everyoneCommented: boolean;
  nonCommenters: NonCommenterAccount[];
}

// Колонки, из которых собирается `MonitoredPostSummary` (плюс ключи сортировки).
const SUMMARY_COLUMNS = {
  id: true,
  shortcode: true,
  postUrl: true,
  mediaType: true,
  caption: true,
  thumbnailMime: true,
  commentCount: true,
  commentsCheckedAt: true,
  takenAt: true,
  createdAt: true,
} as const satisfies FindOptionsSelect<MonitoredPost>;

@Injectable()
export class MonitoringService {
  constructor(
    @InjectRepository(MonitoredPost)
    private readonly repo: Repository<MonitoredPost>,
    private readonly graph: MonitoringGraphService,
    private readonly accounts: AccountsService,
    @Inject(NotificationChannelService)
    private readonly telegram: NotificationChannelService,
    private readonly mailings: MailingRecipientsService,
    private readonly templates: MailingTemplatesService,
  ) {}

  // Посты аккаунта компании и комментарии под ними — через официальный API,
  // тем же прогоном, что крон каждые 15 минут.
  sync(): Promise<SyncResult> {
    return this.graph.pollRecent();
  }

  // Существующий пост — путь «Обновить». Новый сначала ищется среди публикаций
  // аккаунта компании: 422 до любой записи, чтобы чужой пост не оставил
  // строку-заготовку.
  async create(postUrl: string): Promise<MonitoredPostDetail> {
    const shortcode = extractShortcode(postUrl);
    const existing = await this.repo.findOne({ where: { shortcode } });
    if (existing) return this.refreshFromGraph(existing);

    const media = await this.graph.resolveOwnMedia(shortcode);
    const { post } = await this.graph.upsertMedia(media);
    return this.refreshFromGraph(post);
  }

  async findAll(): Promise<MonitoredPostSummary[]> {
    // Newest-first by Instagram publish time (like Instagram); rows without a
    // captured `takenAt` sort last, then most-recently-added first.
    // Только поля карточки: снимок комментариев (`comments`, jsonb) растёт с
    // каждым постом, а в ленте не нужен — его читает лишь страница поста.
    const posts = await this.repo.find({
      select: SUMMARY_COLUMNS,
      order: {
        takenAt: { direction: 'DESC', nulls: 'LAST' },
        createdAt: 'DESC',
      },
    });
    return posts.map((post) => this.toSummary(post));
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
        neverChecked: false,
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
      neverChecked: post.commentsCheckedAt === null,
      everyoneCommented: nonCommenters.length === 0,
      nonCommenters: nonCommenters.map((a) => ({
        username: a.username,
        fullName: a.fullName,
        telegramUsername: a.telegramUsername,
      })),
    };
  }

  // Единственное определение «не оставил комментарий»: им пользуются команда
  // /comments, кнопка рассылки и страница поста. Независимые фильтры рано или
  // поздно дали бы на один и тот же пост разные ответы.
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
  // включая тех, кто уже написал. Признак — `commentsCheckedAt`, а НЕ пустой
  // снимок: снимок хранит комментарии только наших активных аккаунтов, поэтому
  // у проверенного поста, под которым не написал никто из сотрудников, он тоже
  // пуст — и это ровно тот случай, ради которого кнопка и нужна.
  async remindNonCommenters(id: number): Promise<RemindCommentsOutcome> {
    const post = await this.getOrThrow(id);
    if (!this.telegram.isConfigured()) {
      throw new ServiceUnavailableException(
        'Telegram-бот не настроен (нет токена).',
      );
    }
    if (post.commentsCheckedAt === null) {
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
    // слать роли или нет — решение администратора.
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
    return this.refreshFromGraph(await this.getOrThrow(id));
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

  // Метаданные и комментарии поста из официального API. Ошибка Graph уходит
  // вызывающему как есть: прежний снимок комментариев при сбое не трогается.
  private async refreshFromGraph(
    post: MonitoredPost,
  ): Promise<MonitoredPostDetail> {
    const accounts = await this.accounts.findAll();
    await this.graph.refreshPost(post, accounts);
    return this.toDetail(post, accounts);
  }

  private async getOrThrow(id: number): Promise<MonitoredPost> {
    const post = await this.repo.findOne({ where: { id } });
    if (!post) throw new NotFoundException(`Monitored post ${id} not found`);
    return post;
  }

  private toSummary(post: MonitoredPost): MonitoredPostSummary {
    return {
      id: post.id,
      shortcode: post.shortcode,
      postUrl: post.postUrl,
      mediaType: post.mediaType,
      caption: post.caption,
      hasThumbnail: Boolean(post.thumbnailMime),
      commentCount: post.commentCount,
      commentsCheckedAt: post.commentsCheckedAt,
    };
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
    return {
      ...this.toSummary(post),
      checked: accounts.filter((account) => account.isActive).length,
      comments: this.buildComments(post, accounts),
      nonCommenters: this.nonCommenterAccounts(post, accounts)
        .map((account) => ({
          id: account.id,
          username: account.username,
          fullName: account.fullName,
        }))
        .sort((a, b) => a.username.localeCompare(b.username)),
    };
  }
}
