import {
  ConflictException,
  Injectable,
  Logger,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, MoreThanOrEqual, Not, Repository } from 'typeorm';
import { AccountsService } from '../accounts/accounts.service';
import type { Account } from '../accounts/entities/account.entity';
import { isUniqueViolation } from '../common/db.constants';
import { InstagramService } from '../instagram/instagram.service';
import { InstagramGraphClient } from '../instagram-graph/instagram-graph.client';
import { InstagramGraphTokenService } from '../instagram-graph/instagram-graph-token.service';
import {
  InstagramGraphNotConfiguredException,
  InstagramGraphRateLimitException,
  InstagramGraphRequestError,
  InstagramGraphTokenInvalidException,
} from '../instagram-graph/instagram-graph.errors';
import type {
  GraphComment,
  GraphMedia,
} from '../instagram-graph/instagram-graph.types';
import {
  MonitoredPost,
  type MonitoredPostComment,
} from './entities/monitored-post.entity';
import { buildPostUrl, mediaTypeFromUrl } from './monitored-post.util';

// Итог синхронизации постов аккаунта компании.
export interface SyncResult {
  // Новые посты, добавленные этим прогоном.
  imported: number;
  // Уже отслеживаемые посты из выдачи (их метаданные обновлены).
  skipped: number;
  // Сколько публикаций аккаунта прогон получил из Instagram.
  seen: number;
  // Посты, у которых комментарии не обновились. Без этого числа частичный
  // успех выглядел бы полным.
  failed: number;
}

// Сколько свежих публикаций смотрит каждый прогон: за 15 минут аккаунт
// компании столько не публикует, а первая страница Graph — один запрос.
const SYNC_MEDIA_LIMIT = 25;
// Поиск поста, добавленного по ссылке: до 10 страниц по 50 — последние 500
// публикаций аккаунта.
const RESOLVE_PAGE_SIZE = 50;
const RESOLVE_MAX_PAGES = 10;
// Комментарии под постом ставят в первые дни; старше двух недель обновляются
// только вручную, иначе каждый тик ходил бы за всеми постами аккаунта.
const COMMENTS_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
const MS_PER_SECOND = 1000;
// Сколько упавших постов перечислять в статусе — остальное есть в логе.
const MAX_ERROR_DETAILS = 3;

type GraphPostPatch = Partial<
  Pick<
    MonitoredPost,
    | 'igMediaId'
    | 'caption'
    | 'takenAt'
    | 'commentCount'
    | 'thumbnail'
    | 'thumbnailMime'
  >
>;

/**
 * Единственное место работы мониторинга с официальным Instagram API: посты
 * аккаунта компании, их метаданные и комментарии.
 *
 * Единственный писатель строки поста: вставка и колонки `igMediaId, caption,
 * takenAt, commentCount, comments, commentsCheckedAt, thumbnail*`. Запись —
 * только через `update` с явным набором полей: крон и ручное «Обновить»
 * работают с одной строкой одновременно, и `save` устаревшей копии перетёр бы
 * то, что параллельный прогон записал между чтением и записью.
 */
@Injectable()
export class MonitoringGraphService {
  private readonly logger = new Logger(MonitoringGraphService.name);
  // Один прогон за раз: бэкенд — один процесс, флага в памяти достаточно.
  private running = false;

  constructor(
    @InjectRepository(MonitoredPost)
    private readonly repo: Repository<MonitoredPost>,
    private readonly client: InstagramGraphClient,
    private readonly tokens: InstagramGraphTokenService,
    private readonly accounts: AccountsService,
    private readonly instagram: InstagramService,
  ) {}

  /**
   * Прогон синхронизации — общий для крона и ручной кнопки, чтобы они не
   * разошлись ни набором постов, ни обработкой ошибок.
   *
   * Посты из первой страницы публикаций добавляются/обновляются, затем
   * обновляются комментарии свежих постов и постов без снимка. Ошибка одного
   * поста не останавливает остальные; лимит запросов и недействительный токен
   * прерывают прогон — следующие запросы упали бы так же.
   */
  async pollRecent(): Promise<SyncResult> {
    if (this.running) {
      throw new ConflictException('Синхронизация уже идёт');
    }
    this.running = true;
    try {
      return await this.runPoll();
    } finally {
      this.running = false;
    }
  }

  /**
   * Graph-шаг ручных «Обновить» и «Добавить» для одного поста: сопоставление с
   * публикацией аккаунта, метаданные, комментарии. Записанные значения
   * переносятся в переданный объект — `update` объект в памяти не меняет, и
   * ответ иначе ушёл бы со старыми данными.
   */
  async refreshPost(
    post: MonitoredPost,
    accounts: Account[],
  ): Promise<MonitoredPost> {
    const token = this.tokens.requireToken();
    const media = post.igMediaId
      ? await this.client.getMedia(token, post.igMediaId)
      : await this.findOwnMedia(token, post.shortcode);
    await this.applyMedia(post, media);
    await this.refreshComments(post, token, activeUsernames(accounts));
    return post;
  }

  /** Публикация аккаунта компании по shortcode; 422 — такой у аккаунта нет. */
  async resolveOwnMedia(shortcode: string): Promise<GraphMedia> {
    return this.findOwnMedia(this.tokens.requireToken(), shortcode);
  }

  /**
   * Добавляет пост из Graph или обновляет его метаданные, если он уже есть.
   *
   * Крон и ручное «Добавить» могут вставлять один shortcode одновременно:
   * проигравший гонку перечитывает строку победителя и продолжает обычным
   * обновлением — её метаданные тоже должны стать свежими.
   */
  async upsertMedia(
    media: GraphMedia,
  ): Promise<{ post: MonitoredPost; created: boolean }> {
    const existing = await this.findByShortcode(media.shortcode);
    if (existing) {
      await this.applyMedia(existing, media);
      return { post: existing, created: false };
    }

    const mediaType = mediaTypeFromUrl(media.permalink);
    const preview = await this.downloadPreview(media);
    let insertedId: number | undefined;
    try {
      const result = await this.repo.insert({
        shortcode: media.shortcode,
        postUrl: buildPostUrl(media.shortcode, mediaType),
        mediaType,
        igMediaId: media.id,
        caption: media.caption,
        takenAt: media.takenAt,
        ...(media.commentsCount !== null
          ? { commentCount: media.commentsCount }
          : {}),
        ...(preview
          ? { thumbnail: preview.buffer, thumbnailMime: preview.mime }
          : {}),
      });
      insertedId = (result.identifiers[0] as { id?: number } | undefined)?.id;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const winner = await this.findByShortcode(media.shortcode);
      if (!winner) throw error;
      await this.applyMedia(winner, media);
      return { post: winner, created: false };
    }

    const post =
      insertedId === undefined
        ? null
        : await this.repo.findOne({ where: { id: insertedId } });
    if (!post) {
      throw new Error(
        `Пост ${media.shortcode} не найден сразу после вставки (id ${String(insertedId)})`,
      );
    }
    return { post, created: true };
  }

  private async runPoll(): Promise<SyncResult> {
    let token: string;
    try {
      token = this.tokens.requireToken();
    } catch (error) {
      // «Не настроено» — не сбой синхронизации, а её отсутствие; ошибка шифра
      // (сменён INSTAGRAM_CRED_KEY) — сбой: статус не расшифровывает токен, и
      // без записи администратор видел бы «токен есть, ошибок нет».
      if (!(error instanceof InstagramGraphNotConfiguredException)) {
        await this.recordAbort(error);
      }
      throw error;
    }

    try {
      return await this.syncAndRefresh(token);
    } catch (error) {
      await this.recordAbort(error);
      throw error;
    }
  }

  private async syncAndRefresh(token: string): Promise<SyncResult> {
    const { items } = await this.client.listMedia(token, SYNC_MEDIA_LIMIT);
    let imported = 0;
    for (const media of items) {
      const { created } = await this.upsertMedia(media);
      if (created) imported++;
    }

    const active = activeUsernames(await this.accounts.findAll());
    const since = new Date(Date.now() - COMMENTS_WINDOW_MS);
    // Посты без снимка берутся вне окна: первая страница медиа вставит и
    // старые посты, и без этого условия они навсегда остались бы «без данных».
    const due = await this.repo.find({
      where: [
        { igMediaId: Not(IsNull()), takenAt: MoreThanOrEqual(since) },
        { igMediaId: Not(IsNull()), commentsCheckedAt: IsNull() },
      ],
    });

    const failures: string[] = [];
    for (const post of due) {
      try {
        await this.refreshComments(post, token, active);
      } catch (error) {
        if (abortsPoll(error)) throw error;
        failures.push(`${post.shortcode}: ${describe(error)}`);
        this.logger.warn(
          `Комментарии поста ${post.id} (${post.shortcode}) не обновлены: ${describe(error)}`,
        );
      }
    }

    await this.tokens.recordSync(
      failures.length === 0
        ? { status: 'ok' }
        : { status: 'partial', error: failureSummary(failures) },
    );
    return {
      imported,
      skipped: items.length - imported,
      seen: items.length,
      failed: failures.length,
    };
  }

  // Ошибка Graph пробрасывается до записи: при сбое прежний снимок остаётся.
  private async refreshComments(
    post: MonitoredPost,
    token: string,
    active: ReadonlySet<string>,
  ): Promise<void> {
    if (post.igMediaId === null) {
      throw new Error(`Пост ${post.id} не сопоставлен с публикацией Graph`);
    }
    const comments = await this.client.listComments(token, post.igMediaId);
    const snapshot = comments
      .filter((comment) => active.has(normalizeUsername(comment.username)))
      .map(toStoredComment);
    const checkedAt = new Date();
    await this.repo.update(post.id, {
      comments: snapshot,
      commentsCheckedAt: checkedAt,
    });
    post.comments = snapshot;
    post.commentsCheckedAt = checkedAt;
  }

  private async applyMedia(
    post: MonitoredPost,
    media: GraphMedia,
  ): Promise<void> {
    const patch: GraphPostPatch = { igMediaId: media.id };
    // Отсутствующее у Graph поле не перезаписывает сохранённое: для Instagram
    // Login `caption` может не отдаваться вовсе, и каждый опрос стирал бы
    // подписи, полученные раньше.
    if (media.caption !== null) patch.caption = media.caption;
    if (media.takenAt) patch.takenAt = media.takenAt;
    if (media.commentsCount !== null) patch.commentCount = media.commentsCount;
    // Превью хранится в базе и переживает протухание ссылок CDN, поэтому
    // качается один раз, а не на каждом опросе.
    if (!post.thumbnailMime) {
      const preview = await this.downloadPreview(media);
      if (preview) {
        patch.thumbnail = preview.buffer;
        patch.thumbnailMime = preview.mime;
      }
    }
    await this.repo.update(post.id, patch);
    Object.assign(post, patch);
  }

  private async findOwnMedia(
    token: string,
    shortcode: string,
  ): Promise<GraphMedia> {
    let after: string | undefined;
    for (let page = 0; page < RESOLVE_MAX_PAGES; page++) {
      const { items, nextCursor } = await this.client.listMedia(
        token,
        RESOLVE_PAGE_SIZE,
        after,
      );
      const match = items.find((media) => media.shortcode === shortcode);
      if (match) return match;
      if (nextCursor === null) break;
      after = nextCursor;
    }
    throw new UnprocessableEntityException(
      `Пост ${shortcode} не найден среди последних ${RESOLVE_PAGE_SIZE * RESOLVE_MAX_PAGES} публикаций аккаунта компании. Официальный API отдаёт только собственные публикации аккаунта — пост другого аккаунта отслеживать нельзя.`,
    );
  }

  private async downloadPreview(
    media: GraphMedia,
  ): Promise<{ buffer: Buffer; mime: string } | null> {
    const url = previewUrl(media);
    return url ? this.instagram.downloadImage(url) : null;
  }

  private findByShortcode(shortcode: string): Promise<MonitoredPost | null> {
    return this.repo.findOne({ where: { shortcode } });
  }

  private async recordAbort(error: unknown): Promise<void> {
    try {
      await this.tokens.recordSync({
        status: 'failed',
        error: `Синхронизация прервана: ${describe(error)}`,
      });
    } catch (recordError) {
      // Исходная ошибка важнее: её и пробросит вызывающий код.
      this.logger.error(
        `Не удалось записать итог синхронизации: ${describe(recordError)}`,
      );
    }
  }
}

// Видео — `thumbnail_url` (у роликов с лицензионной музыкой `media_url` нет
// вовсе); картинка и карусель — `media_url`; карусель без него — первый слайд.
function previewUrl(media: GraphMedia): string | null {
  if (media.mediaType === 'VIDEO') return media.thumbnailUrl;
  if (media.mediaUrl) return media.mediaUrl;
  const first = media.children[0];
  if (media.mediaType !== 'CAROUSEL_ALBUM' || !first) return null;
  return first.mediaType === 'VIDEO' ? first.thumbnailUrl : first.mediaUrl;
}

// Формат снимка в jsonb не меняется: `commentedAt` там — unix-секунды числом,
// и чтение поста переводит их обратно через `* 1000`. Строка ISO в этом поле
// уронила бы чтение поста на `toISOString`.
function toStoredComment(comment: GraphComment): MonitoredPostComment {
  const millis = Date.parse(comment.timestamp);
  if (Number.isNaN(millis)) {
    throw new InstagramGraphRequestError(
      `некорректное время комментария ${comment.id}: «${comment.timestamp}»`,
    );
  }
  return {
    username: normalizeUsername(comment.username),
    text: comment.text,
    commentedAt: Math.floor(millis / MS_PER_SECOND),
  };
}

function activeUsernames(accounts: Account[]): Set<string> {
  return new Set(
    accounts
      .filter((account) => account.isActive)
      .map((account) => normalizeUsername(account.username)),
  );
}

function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

function abortsPoll(error: unknown): boolean {
  return (
    error instanceof InstagramGraphRateLimitException ||
    error instanceof InstagramGraphTokenInvalidException
  );
}

function failureSummary(failures: string[]): string {
  const shown = failures.slice(0, MAX_ERROR_DETAILS).join('; ');
  const rest = failures.length - MAX_ERROR_DETAILS;
  return `Комментарии не обновлены у постов: ${failures.length} (${shown}${rest > 0 ? `; и ещё ${rest}` : ''})`;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
