import { Injectable, Logger } from '@nestjs/common';
import {
  InstagramGraphRateLimitException,
  InstagramGraphRequestError,
  InstagramGraphTokenInvalidException,
} from './instagram-graph.errors';
import type {
  GraphComment,
  GraphMe,
  GraphMedia,
  GraphMediaPage,
  GraphProfile,
  GraphRefreshedToken,
  RawGraphComment,
  RawGraphError,
  RawGraphList,
  RawGraphMe,
  RawGraphMedia,
  RawGraphProfile,
  RawGraphRefreshedToken,
} from './instagram-graph.types';

const GRAPH_HOST = 'https://graph.instagram.com';
// Версия зафиксирована явно: без неё Graph отвечает самой старой из доступных
// приложению, и поведение полей меняется без нашего ведома.
const GRAPH_BASE = `${GRAPH_HOST}/v27.0`;
const REQUEST_TIMEOUT_MS = 20_000;
// Graph отдаёт не больше 50 комментариев на страницу.
const COMMENTS_PAGE_SIZE = 50;
// Предохранитель от зацикленного курсора: у поста компании столько страниц
// (10 000 комментариев) не бывает, а бесконечный обход съел бы лимит запросов.
const MAX_COMMENT_PAGES = 200;

const TOKEN_INVALID_CODE = 190;
const RATE_LIMIT_CODES = new Set([4, 17, 32, 613]);

const MEDIA_FIELDS = [
  'id',
  'shortcode',
  'permalink',
  'media_type',
  'media_url',
  'thumbnail_url',
  'timestamp',
  'caption',
  'comments_count',
  'children{media_type,media_url,thumbnail_url}',
].join(',');
const PROFILE_FIELDS = [
  'user_id',
  'username',
  'name',
  'profile_picture_url',
  'followers_count',
  'follows_count',
  'media_count',
].join(',');
const COMMENT_FIELDS = 'id,text,timestamp,username,from';
const COMMENT_WITH_REPLIES_FIELDS = `${COMMENT_FIELDS},replies{${COMMENT_FIELDS}}`;

type Query = Record<string, string | undefined>;

/**
 * Тонкий клиент официального Instagram API (Instagram API with Instagram Login).
 *
 * Токен передаётся в каждый вызов, клиент его не хранит: где он лежит и как
 * продлевается — забота `InstagramGraphTokenService`. Токен уходит только в
 * query-параметре запроса и не попадает ни в лог, ни в текст ошибки: даже
 * `paging.next` (URL с токеном) не используется — следующая страница
 * собирается из курсора.
 */
@Injectable()
export class InstagramGraphClient {
  private readonly logger = new Logger(InstagramGraphClient.name);

  async getMe(token: string): Promise<GraphMe> {
    const raw = await this.request<RawGraphMe>(token, `${GRAPH_BASE}/me`, {
      fields: 'user_id,username',
    });
    const userId = raw.user_id ?? raw.id;
    if (!userId || !raw.username) {
      throw new InstagramGraphRequestError(
        'ответ /me без user_id или username',
      );
    }
    return { userId, username: raw.username };
  }

  // Профиль аккаунта компании: имя, аватар и счётчики для шапки «Мониторинга».
  async getProfile(token: string): Promise<GraphProfile> {
    const raw = await this.request<RawGraphProfile>(token, `${GRAPH_BASE}/me`, {
      fields: PROFILE_FIELDS,
    });
    if (!raw.username) {
      throw new InstagramGraphRequestError('ответ /me без username');
    }
    return {
      username: raw.username,
      name: raw.name || null,
      pictureUrl: raw.profile_picture_url || null,
      followersCount: countOrNull(raw.followers_count),
      followsCount: countOrNull(raw.follows_count),
      mediaCount: countOrNull(raw.media_count),
    };
  }

  async listMedia(
    token: string,
    limit: number,
    after?: string,
  ): Promise<GraphMediaPage> {
    const raw = await this.request<RawGraphList<RawGraphMedia>>(
      token,
      `${GRAPH_BASE}/me/media`,
      { fields: MEDIA_FIELDS, limit: String(limit), after },
    );
    return {
      items: (raw.data ?? []).map(toGraphMedia),
      nextCursor: nextCursor(raw),
    };
  }

  async getMedia(token: string, mediaId: string): Promise<GraphMedia> {
    const raw = await this.request<RawGraphMedia>(
      token,
      `${GRAPH_BASE}/${encodeURIComponent(mediaId)}`,
      { fields: MEDIA_FIELDS },
    );
    return toGraphMedia(raw);
  }

  /**
   * Все комментарии публикации вместе с ответами, плоским списком.
   *
   * Edge `/comments` отдаёт только верхний уровень, ответы приходят вложенным
   * `replies`. Когда у вложенных ответов есть своя следующая страница, ответы
   * этого комментария перечитываются целиком через `/{comment-id}/replies` —
   * склеивать вложенную первую страницу с догрузкой значило бы дублировать.
   */
  async listComments(token: string, mediaId: string): Promise<GraphComment[]> {
    const budget = { pages: 0 };
    const comments: GraphComment[] = [];
    let after: string | undefined;
    do {
      const page = await this.commentsPage(
        token,
        `${GRAPH_BASE}/${encodeURIComponent(mediaId)}/comments`,
        COMMENT_WITH_REPLIES_FIELDS,
        after,
        budget,
      );
      for (const raw of page.data ?? []) {
        this.collect([raw], mediaId, comments);
        if (raw.replies?.paging?.next) {
          comments.push(
            ...(await this.listReplies(token, mediaId, requireId(raw), budget)),
          );
        } else {
          this.collect(raw.replies?.data ?? [], mediaId, comments);
        }
      }
      after = nextCursor(page) ?? undefined;
    } while (after);
    return comments;
  }

  // Продление долгоживущего токена: новый токен на 60 дней. Meta отказывает
  // токенам моложе 24 часов, поэтому вызывается только по расписанию.
  async refreshToken(token: string): Promise<GraphRefreshedToken> {
    const raw = await this.request<RawGraphRefreshedToken>(
      token,
      `${GRAPH_HOST}/refresh_access_token`,
      { grant_type: 'ig_refresh_token' },
    );
    if (!raw.access_token || typeof raw.expires_in !== 'number') {
      throw new InstagramGraphRequestError(
        'ответ продления токена без access_token или expires_in',
      );
    }
    return { accessToken: raw.access_token, expiresIn: raw.expires_in };
  }

  private async listReplies(
    token: string,
    mediaId: string,
    commentId: string,
    budget: { pages: number },
  ): Promise<GraphComment[]> {
    const replies: GraphComment[] = [];
    let after: string | undefined;
    do {
      const page = await this.commentsPage(
        token,
        `${GRAPH_BASE}/${encodeURIComponent(commentId)}/replies`,
        COMMENT_FIELDS,
        after,
        budget,
      );
      this.collect(page.data ?? [], mediaId, replies);
      after = nextCursor(page) ?? undefined;
    } while (after);
    return replies;
  }

  /**
   * Комментарий без автора (удалённый или ограниченный аккаунт) пропускается:
   * он заведомо не от активного сотрудника, а ошибка на нём оставила бы весь
   * пост без свежего снимка — и напоминание ушло бы уже написавшим. В лог —
   * только идентификаторы: текст комментария и токен туда не попадают.
   */
  private collect(
    raws: RawGraphComment[],
    mediaId: string,
    into: GraphComment[],
  ): void {
    for (const raw of raws) {
      const comment = toGraphComment(raw);
      if (comment) {
        into.push(comment);
      } else {
        this.logger.warn(
          `Комментарий ${raw.id ?? 'без id'} к публикации ${mediaId} пришёл без автора — пропущен`,
        );
      }
    }
  }

  private async commentsPage(
    token: string,
    url: string,
    fields: string,
    after: string | undefined,
    budget: { pages: number },
  ): Promise<RawGraphList<RawGraphComment>> {
    budget.pages += 1;
    if (budget.pages > MAX_COMMENT_PAGES) {
      throw new InstagramGraphRequestError(
        `слишком много страниц комментариев (больше ${MAX_COMMENT_PAGES})`,
      );
    }
    return this.request<RawGraphList<RawGraphComment>>(token, url, {
      fields,
      limit: String(COMMENTS_PAGE_SIZE),
      after,
    });
  }

  private async request<T>(
    token: string,
    url: string,
    query: Query,
  ): Promise<T> {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) params.set(key, value);
    }
    params.set('access_token', token);

    // Тело читается под тем же таймаутом: обрыв посреди ответа — тот же сбой
    // сети, а не 500.
    let response: Response;
    let text: string;
    try {
      response = await fetch(`${url}?${params.toString()}`, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      text = await response.text();
    } catch (error) {
      throw new InstagramGraphRequestError(
        redact(`запрос не выполнен: ${describe(error)}`, token),
      );
    }

    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw new InstagramGraphRequestError(
        `нечитаемый ответ (HTTP ${response.status})`,
      );
    }

    const graphError = (body as { error?: RawGraphError } | null)?.error;
    if (!response.ok || graphError) {
      throw toGraphException(graphError, response.status, token);
    }
    return body as T;
  }
}

function toGraphException(
  error: RawGraphError | undefined,
  status: number,
  token: string,
): Error {
  const message = redact(error?.message ?? `HTTP ${status}`, token);
  if (error?.code === TOKEN_INVALID_CODE) {
    return new InstagramGraphTokenInvalidException(message);
  }
  if (error?.code !== undefined && RATE_LIMIT_CODES.has(error.code)) {
    return new InstagramGraphRateLimitException(message);
  }
  const details = [
    error?.code !== undefined ? `code ${error.code}` : null,
    error?.error_subcode !== undefined
      ? `subcode ${error.error_subcode}`
      : null,
    error?.fbtrace_id ? `fbtrace_id ${error.fbtrace_id}` : null,
  ].filter((part): part is string => part !== null);
  return new InstagramGraphRequestError(
    details.length > 0 ? `${message} (${details.join(', ')})` : message,
  );
}

function toGraphMedia(raw: RawGraphMedia): GraphMedia {
  if (!raw.id || !raw.shortcode || !raw.permalink || !raw.media_type) {
    throw new InstagramGraphRequestError(
      `публикация ${raw.id ?? 'без id'} пришла без shortcode, permalink или media_type`,
    );
  }
  // shortcode — ключ сопоставления с мониторингом; ссылка, ведущая на другую
  // публикацию, значит, что данные Graph противоречат сами себе.
  if (!raw.permalink.includes(`/${raw.shortcode}`)) {
    throw new InstagramGraphRequestError(
      `shortcode ${raw.shortcode} не совпадает с permalink публикации ${raw.id}`,
    );
  }
  return {
    id: raw.id,
    shortcode: raw.shortcode,
    permalink: raw.permalink,
    mediaType: raw.media_type,
    mediaUrl: raw.media_url ?? null,
    thumbnailUrl: raw.thumbnail_url ?? null,
    takenAt: raw.timestamp ? parseTimestamp(raw.timestamp) : null,
    caption: raw.caption ?? null,
    commentsCount:
      typeof raw.comments_count === 'number' ? raw.comments_count : null,
    children: (raw.children?.data ?? []).map((child) => ({
      mediaType: child.media_type ?? null,
      mediaUrl: child.media_url ?? null,
      thumbnailUrl: child.thumbnail_url ?? null,
    })),
  };
}

// null — у комментария нет автора; без id или времени — ошибка, такой ответ
// Graph противоречит собственному контракту.
function toGraphComment(raw: RawGraphComment): GraphComment | null {
  const username = raw.from?.username ?? raw.username;
  if (!username) return null;
  if (!raw.id || !raw.timestamp) {
    throw new InstagramGraphRequestError(
      `комментарий ${raw.id ?? 'без id'} пришёл без id или времени`,
    );
  }
  return {
    id: raw.id,
    username,
    text: raw.text ?? '',
    timestamp: raw.timestamp,
  };
}

function requireId(raw: RawGraphComment): string {
  if (!raw.id) {
    throw new InstagramGraphRequestError('комментарий без id');
  }
  return raw.id;
}

function parseTimestamp(value: string): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new InstagramGraphRequestError(`некорректное время «${value}»`);
  }
  return date;
}

// Тихо оборвать обход, когда Graph говорит «есть ещё», но не дал курсора,
// значило бы выдать неполный список за полный.
function nextCursor(list: RawGraphList<unknown>): string | null {
  if (!list.paging?.next) return null;
  const after = list.paging.cursors?.after;
  if (!after) {
    throw new InstagramGraphRequestError(
      'ответ со следующей страницей, но без курсора',
    );
  }
  return after;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// Страховка на случай, если токен окажется в тексте ошибки сети или Graph:
// такой текст уходит и в лог, и в `last_error`, который видит администратор.
function redact(text: string, token: string): string {
  return token.length > 0 ? text.split(token).join('***') : text;
}

function countOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
