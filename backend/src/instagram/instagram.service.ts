import {
  BadGatewayException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { extractShortcode, shortcodeToMediaId } from './instagram.util';
import {
  INSTAGRAM_COOKIE_FIELDS,
  type InstagramCookieValues,
} from './instagram.cookies';
import { SettingsService } from '../settings/settings.service';
import {
  ACCEPT_LANGUAGE,
  ASBD_ID,
  DESKTOP_UA,
  WEB_API_BASE,
  WEB_APP_ID,
} from './device.constants';

const MOBILE_API_BASE = 'https://i.instagram.com';
const MOBILE_APP_ID = '567067343352427';
const DEFAULT_MOBILE_UA =
  'Instagram 297.0.0.0.51 Android (33/13; 420dpi; 1080x2400; Google; Pixel 6; oriole; google; ru_RU; 461519910)';
const WWW_CLAIM_TTL = 5 * 60 * 1000;
// Comment pages to walk before stopping. The ranked "preview" feed returns a
// small, unstable subset per page, so we paginate by the cursor (next_min_id)
// until it runs out; this cap bounds requests on very large threads.
const MAX_COMMENT_PAGES = 20;
// How long a resolved subscription-target id stays cached.
const TARGET_ID_TTL = 60 * 60 * 1000;

// Machine-readable marker on the 401 thrown when Instagram rejects the session,
// so the frontend can distinguish "cookies expired" from any other 401.
export const INSTAGRAM_SESSION_EXPIRED = 'INSTAGRAM_SESSION_EXPIRED';

export type InstagramConnectionStatus =
  | { status: 'ok'; username: string }
  | { status: 'expired'; message?: string }
  | { status: 'error'; message: string };

export interface IgLiker {
  pk: string;
  username: string;
  full_name?: string;
}

export interface MediaMetadata {
  caption: string | null;
  thumbnailUrl: string | null;
  commentCount: number;
  // Instagram publish time (unix seconds); null when the response omits it.
  takenAt: number | null;
}

interface ImageCandidate {
  url?: string;
  width: number;
}

interface MediaInfoItem {
  caption?: { text?: string } | null;
  comment_count?: number;
  // Publish time in unix seconds (present on both feed and media-info items).
  taken_at?: number;
  image_versions2?: { candidates?: ImageCandidate[] };
  carousel_media?: { image_versions2?: { candidates?: ImageCandidate[] } }[];
}

// 'reel' = a clip ("Reels" tab on Instagram); 'post' = everything else in the
// timeline grid (single image, carousel, video).
export type InstagramMediaType = 'post' | 'reel';

// One item from a profile's media feed, normalized for monitoring import.
export interface RecentMediaItem {
  shortcode: string;
  mediaId: string;
  caption: string | null;
  thumbnailUrl: string | null;
  mediaType: InstagramMediaType;
  // Instagram publish time (unix seconds); null when the feed omits it.
  takenAt: number | null;
}

// Raw envelope from the hashtag `tags/<tag>/sections/` endpoint. The section /
// media contents are deeply dynamic Instagram objects that the scraper narrows;
// here we type only the pagination + section envelope.
export interface IgHashtagEnvelope {
  sections?: unknown[];
  media_grid?:
    | { sections?: unknown[]; next_max_id?: string | null; has_more?: boolean }
    | unknown[];
  items?: unknown[];
  next_max_id?: string | null;
  has_more?: boolean;
}

// A raw item from the /feed/user endpoint. Shares the thumbnail shape with
// MediaInfoItem so pickThumbnail() accepts it directly.
interface FeedItem extends MediaInfoItem {
  pk?: string | number;
  code?: string;
  // 'clips' for reels; 'feed'/'igtv'/'carousel_container' for regular posts.
  product_type?: string;
}

export interface PostLikers {
  shortcode: string;
  mediaId: string;
  /** Total like count reported by Instagram. */
  userCount: number;
  /** Usernames returned by the likers endpoint, lowercased. */
  likers: string[];
}

interface LikersResponse {
  users?: IgLiker[];
  user_count?: number;
}

export interface IgComment {
  /** Comment author's username, lowercased for account matching. */
  username: string;
  fullName: string | null;
  text: string;
  /** Unix seconds when the comment was posted. */
  createdAt: number;
}

export interface PostComments {
  /** Total comment count reported by Instagram (includes threaded replies). */
  total: number;
  /** Top-level comments collected across the fetched pages. */
  comments: IgComment[];
  /**
   * True when at least the first page was read successfully. False means the
   * fetch soft-failed (network/rate-limit) and `comments` is not authoritative —
   * callers must not treat it as "no comments" and overwrite good data.
   */
  ok: boolean;
}

interface CommentUser {
  username?: string;
  full_name?: string;
}

interface CommentsResponse {
  comment_count?: number;
  has_more_comments?: boolean;
  // The web endpoint returns the cursor as a string or an opaque object.
  next_min_id?: string | Record<string, unknown> | null;
  comments?: {
    text?: string;
    created_at?: number;
    user?: CommentUser;
  }[];
}

@Injectable()
export class InstagramService {
  private readonly logger = new Logger(InstagramService.name);
  private wwwClaim: string | null = null;
  private wwwClaimFetchedAt = 0;
  // Resolved numeric ids for subscription-target usernames, cached to avoid a
  // profile lookup on every per-account subscription check.
  private readonly targetIdCache = new Map<
    string,
    { id: string; at: number }
  >();

  constructor(private readonly settings: SettingsService) {}

  /** Returns the editable session values (full, for the settings form). */
  getCookieValues(): InstagramCookieValues {
    return Object.fromEntries(
      INSTAGRAM_COOKIE_FIELDS.map((f) => [
        f.name,
        this.settings.get(f.settingKey) ?? '',
      ]),
    );
  }

  /** Persists the provided session values (only the known fields are written). */
  async updateCookieValues(
    values: Record<string, string | undefined>,
  ): Promise<void> {
    const toSave: Record<string, string> = {};
    for (const f of INSTAGRAM_COOKIE_FIELDS) {
      const value = values[f.name];
      if (value !== undefined) {
        toSave[f.settingKey] = value.trim();
      }
    }
    await this.settings.setMany(toSave);
    // The cached WWW-claim is tied to the previous session; drop it so the next
    // request mints a fresh one for the new cookies.
    this.wwwClaim = null;
    this.wwwClaimFetchedAt = 0;
  }

  /**
   * Probes an authenticated Instagram endpoint to tell whether the stored
   * session is still valid. Never throws — the result is a status the UI maps
   * to either the green indicator or the cookie-update modal.
   */
  async checkConnection(): Promise<InstagramConnectionStatus> {
    const cookies = this.cookies();
    if (!cookies.sessionid || !cookies.csrftoken || !cookies.ds_user_id) {
      return { status: 'expired', message: 'not_configured' };
    }

    // The probe has to be an endpoint that *requires* a session, otherwise it
    // cannot tell a live one from a dead one.
    //
    // It used to read /api/v1/users/{ds_user_id}/info/, which does the opposite
    // of what that assumes: verified against production, that path answers an
    // authenticated request with the HTML app shell and an anonymous one with
    // JSON. So every working session was reported as «Unexpected response from
    // Instagram» — the check failed precisely because the login had succeeded.
    //
    // This endpoint 302s to the login page without a session and returns
    // {status, form_data} with one. Only `status` and `username` are read from
    // it; the rest of form_data is the account's email, phone and birthday and
    // must not be stored or logged.
    const path = '/api/v1/accounts/edit/web_form_data/';
    let response: Response;
    try {
      response = await fetch(`${WEB_API_BASE}${path}`, {
        headers: this.webHeaders('/accounts/edit/'),
        // Manual: a followed redirect arrives as 200 HTML and would read as a
        // broken endpoint rather than a session that needs renewing.
        redirect: 'manual',
        signal: AbortSignal.timeout(15000),
      });
    } catch (error) {
      return { status: 'error', message: this.describe(error) };
    }

    // 3xx is the logged-out answer: Instagram sends the browser to /accounts/login/.
    if (
      response.status === 401 ||
      response.status === 403 ||
      (response.status >= 300 && response.status < 400)
    ) {
      return { status: 'expired' };
    }
    if (!response.ok) {
      return {
        status: 'error',
        message: `Instagram responded with status ${response.status}`,
      };
    }

    let data: { status?: string; form_data?: { username?: string } };
    try {
      data = (await response.json()) as {
        status?: string;
        form_data?: { username?: string };
      };
    } catch {
      // A 200 that is not JSON — honour the "never throws" contract.
      return { status: 'error', message: 'Unexpected response from Instagram' };
    }
    const username = data.form_data?.username;
    if (data.status === 'ok' && username) {
      return { status: 'ok', username };
    }
    // 200 with a non-ok payload (login_required / generic fail) means Instagram
    // did not accept the session.
    return { status: 'expired' };
  }

  async getPostLikers(postUrl: string): Promise<PostLikers> {
    const shortcode = extractShortcode(postUrl);
    const mediaId = shortcodeToMediaId(shortcode);
    await this.ensureWwwClaim();

    const data = await this.fetchLikers(mediaId);
    const likers = (data.users ?? [])
      .map((u) => u.username?.toLowerCase())
      .filter((u): u is string => Boolean(u));

    return {
      shortcode,
      mediaId,
      userCount: data.user_count ?? likers.length,
      likers,
    };
  }

  /**
   * Post caption + a thumbnail URL via the media info endpoint. Best-effort:
   * metadata is optional decoration, so failures resolve to nulls (logged), not
   * thrown — a post still gets monitored without a preview.
   */
  async getMediaMetadata(mediaId: string): Promise<MediaMetadata> {
    const empty: MediaMetadata = {
      caption: null,
      thumbnailUrl: null,
      commentCount: 0,
      takenAt: null,
    };
    try {
      await this.ensureWwwClaim();
      const path = `/api/v1/media/${mediaId}/info/`;
      const response = await fetch(`${WEB_API_BASE}${path}`, {
        headers: this.webHeaders(path),
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) {
        this.logger.warn(`media info ${mediaId} responded ${response.status}`);
        return empty;
      }
      const item = ((await response.json()) as { items?: MediaInfoItem[] })
        .items?.[0];
      if (!item) return empty;
      return {
        caption: item.caption?.text ?? null,
        thumbnailUrl: this.pickThumbnail(item),
        commentCount: item.comment_count ?? 0,
        takenAt: item.taken_at ?? null,
      };
    } catch (error) {
      this.logger.warn(`media info ${mediaId} failed: ${this.describe(error)}`);
      return empty;
    }
  }

  /**
   * Fetches a post's top-level comments via the web API (threaded replies stay
   * collapsed inside their parent). Best-effort: soft failures (network, a
   * rate-limited HTML response) resolve to an empty list so a post is still
   * monitored, but an expired session (401/403) throws INSTAGRAM_SESSION_EXPIRED
   * so the UI can prompt for fresh cookies.
   */
  /**
   * Lists a profile's most recent media (up to `limit`), classified as post or
   * reel. Used to import the org account's latest posts into monitoring without
   * running a per-post likers check. Throws on a missing profile or an expired
   * session so the caller can surface it (never returns a partial success).
   */
  async listRecentMedia(
    username: string,
    limit: number,
  ): Promise<RecentMediaItem[]> {
    const userId = await this.resolveUserId(username);
    if (!userId) {
      throw new NotFoundException(`Instagram account "${username}" not found`);
    }
    await this.ensureWwwClaim();
    const query = new URLSearchParams({ count: String(limit) });
    const path = `/api/v1/feed/user/${userId}/?${query.toString()}`;

    let response: Response;
    try {
      response = await fetch(`${WEB_API_BASE}${path}`, {
        headers: this.webXhrHeaders(`/${username}/`),
        signal: AbortSignal.timeout(20000),
      });
    } catch (error) {
      throw new ServiceUnavailableException(
        `Instagram feed request failed: ${this.describe(error)}`,
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new UnauthorizedException({
        message: 'Instagram session rejected — cookies are invalid or expired',
        code: INSTAGRAM_SESSION_EXPIRED,
      });
    }
    const contentType = response.headers.get('content-type') ?? '';
    if (!response.ok || !contentType.includes('json')) {
      throw new ServiceUnavailableException(
        `Instagram feed request responded ${response.status}`,
      );
    }

    const data = (await response.json()) as { items?: FeedItem[] };
    return (data.items ?? [])
      .filter((item): item is FeedItem & { code: string } => Boolean(item.code))
      .slice(0, limit)
      .map((item) => ({
        shortcode: item.code,
        mediaId: item.pk ? String(item.pk) : shortcodeToMediaId(item.code),
        caption: item.caption?.text ?? null,
        thumbnailUrl: this.pickThumbnail(item),
        mediaType: item.product_type === 'clips' ? 'reel' : 'post',
        takenAt: item.taken_at ?? null,
      }));
  }

  /**
   * Searches viral Reels for a hashtag via the `tags/<tag>/sections/` endpoint
   * (web first-party XHR headers, then a mobile-API fallback). Returns the raw
   * sections envelope for the scraper to parse. Throws INSTAGRAM_SESSION_EXPIRED
   * on 401/403 so the UI can prompt for fresh cookies; ServiceUnavailable when
   * both APIs soft-fail. Reuses the shared cookie/wwwClaim/header machinery.
   */
  async searchHashtagReels(
    hashtag: string,
    maxId?: string | null,
  ): Promise<IgHashtagEnvelope> {
    await this.ensureWwwClaim();
    const clean = hashtag.replace(/^#+/, '');
    const encoded = encodeURIComponent(clean);
    const path = `/api/v1/tags/${encoded}/sections/`;
    const referer = `/explore/tags/${encoded}/`;
    const body = new URLSearchParams({ tab: 'clips', surface: 'grid' });
    if (maxId) body.append('max_id', maxId);
    const formType = 'application/x-www-form-urlencoded; charset=UTF-8';

    const web = await this.postHashtagSections(`${WEB_API_BASE}${path}`, body, {
      ...this.webXhrHeaders(referer),
      'Content-Type': formType,
    });
    if (web) return web;

    const mobile = await this.postHashtagSections(
      `${MOBILE_API_BASE}${path}`,
      body,
      { ...this.mobileHeaders(), 'Content-Type': formType },
    );
    if (mobile) return mobile;

    throw new ServiceUnavailableException(
      `Instagram hashtag "${clean}" search failed`,
    );
  }

  // One hashtag sections request; null on a soft failure (worth trying the other
  // API). 401/403 throws INSTAGRAM_SESSION_EXPIRED — both APIs share the session,
  // so there is no point retrying the fallback on an auth failure.
  private async postHashtagSections(
    url: string,
    body: URLSearchParams,
    headers: Record<string, string>,
  ): Promise<IgHashtagEnvelope | null> {
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers,
        body: body.toString(),
        signal: AbortSignal.timeout(30000),
      });
    } catch {
      return null;
    }
    if (response.status === 401 || response.status === 403) {
      throw new UnauthorizedException({
        message: 'Instagram session rejected — cookies are invalid or expired',
        code: INSTAGRAM_SESSION_EXPIRED,
      });
    }
    const contentType = response.headers.get('content-type') ?? '';
    if (!response.ok || !contentType.includes('json')) {
      return null;
    }
    return (await response.json()) as IgHashtagEnvelope;
  }

  async getPostComments(
    mediaId: string,
    shortcode: string,
  ): Promise<PostComments> {
    await this.ensureWwwClaim();
    const referer = `/p/${shortcode}/`;
    const comments: IgComment[] = [];
    let total = 0;
    let minId: string | null = null;
    let ok = false;

    for (let page = 0; page < MAX_COMMENT_PAGES; page++) {
      const data = await this.fetchCommentsPage(mediaId, referer, minId);
      if (!data) break;
      ok = true;
      total = data.comment_count ?? total;
      for (const raw of data.comments ?? []) {
        const username = raw.user?.username?.toLowerCase();
        if (!username) continue;
        comments.push({
          username,
          fullName: raw.user?.full_name?.trim() || null,
          text: raw.text ?? '',
          createdAt: raw.created_at ?? 0,
        });
      }
      // Paginate by the cursor, NOT has_more_comments: the ranked preview feed
      // reports has_more_comments=false while more comments remain behind the
      // cursor. Stop only when Instagram omits the next cursor.
      const cursor = data.next_min_id;
      if (cursor == null || cursor === '') break;
      minId = typeof cursor === 'string' ? cursor : JSON.stringify(cursor);
    }

    return { total, comments, ok };
  }

  /** One page of comments; null on a soft failure worth stopping on. */
  private async fetchCommentsPage(
    mediaId: string,
    referer: string,
    minId: string | null,
  ): Promise<CommentsResponse | null> {
    // These query params are required — without them Instagram serves an HTML
    // page instead of the JSON comments feed.
    const query = new URLSearchParams({
      can_support_threading: 'true',
      permalink_enabled: 'false',
    });
    if (minId) query.set('min_id', minId);
    const path = `/api/v1/media/${mediaId}/comments/?${query.toString()}`;

    let response: Response;
    try {
      response = await fetch(`${WEB_API_BASE}${path}`, {
        headers: this.webXhrHeaders(referer),
        signal: AbortSignal.timeout(30000),
      });
    } catch (error) {
      this.logger.warn(`Comments request error: ${this.describe(error)}`);
      return null;
    }

    if (response.status === 401 || response.status === 403) {
      throw new UnauthorizedException({
        message: 'Instagram session rejected — cookies are invalid or expired',
        code: INSTAGRAM_SESSION_EXPIRED,
      });
    }
    const contentType = response.headers.get('content-type') ?? '';
    if (!response.ok || !contentType.includes('json')) {
      // A soft rate limit makes Instagram fall back to an HTML page.
      this.logger.warn(
        `comments ${mediaId} responded ${response.status} (${contentType || 'no content-type'})`,
      );
      return null;
    }
    return (await response.json()) as CommentsResponse;
  }

  /** Downloads an image URL into a buffer; null on any failure or non-image. */
  async downloadImage(
    url: string,
  ): Promise<{ buffer: Buffer; mime: string } | null> {
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': DESKTOP_UA, Referer: `${WEB_API_BASE}/` },
        signal: AbortSignal.timeout(15000),
      });
      const mime = response.headers.get('content-type') ?? '';
      if (!response.ok || !mime.startsWith('image/')) return null;
      return { buffer: Buffer.from(await response.arrayBuffer()), mime };
    } catch (error) {
      this.logger.warn(`thumbnail download failed: ${this.describe(error)}`);
      return null;
    }
  }

  /**
   * Fetches the public web profile of a username. Returns the user object
   * (id, biography, …) or null when the username does not exist; throws on an
   * expired session so the caller can prompt for fresh cookies.
   */
  private async fetchWebProfile(
    username: string,
  ): Promise<{ id?: string; biography?: string } | null> {
    await this.ensureWwwClaim();
    const path = `/api/v1/users/web_profile_info/?username=${encodeURIComponent(
      username,
    )}`;
    let response: Response;
    try {
      response = await fetch(`${WEB_API_BASE}${path}`, {
        headers: this.webHeaders(`/${username}/`),
        signal: AbortSignal.timeout(15000),
      });
    } catch (error) {
      this.logger.warn(
        `web_profile_info(${username}) failed: ${this.describe(error)}`,
      );
      return null;
    }
    if (response.status === 404) return null;
    if (response.status === 401 || response.status === 403) {
      throw new UnauthorizedException({
        message: 'Instagram session rejected — cookies are invalid or expired',
        code: INSTAGRAM_SESSION_EXPIRED,
      });
    }
    if (!response.ok) return null;
    const data = (await response.json()) as {
      data?: { user?: { id?: string; biography?: string } };
    };
    return data.data?.user ?? null;
  }

  /** Resolves a username to its numeric user id; null when it does not exist. */
  async resolveUserId(username: string): Promise<string | null> {
    const user = await this.fetchWebProfile(username);
    if (user?.id) return user.id;
    // web_profile_info returns HTTP 400 ("laser.provider asset deleted") for some
    // business/professional accounts, so it can't resolve their id. Fall back to
    // the search endpoint, which returns the numeric pk reliably.
    return this.searchUserId(username);
  }

  /**
   * Resolves a username to its numeric id via the top-search endpoint. Used as a
   * fallback when web_profile_info fails for business accounts. Returns null when
   * no exact-username match is found; throws on an expired session.
   */
  private async searchUserId(username: string): Promise<string | null> {
    await this.ensureWwwClaim();
    const query = new URLSearchParams({ query: username });
    const path = `/api/v1/web/search/topsearch/?${query.toString()}`;
    let response: Response;
    try {
      response = await fetch(`${WEB_API_BASE}${path}`, {
        headers: this.webXhrHeaders(`/${username}/`),
        signal: AbortSignal.timeout(15000),
      });
    } catch (error) {
      this.logger.warn(
        `topsearch(${username}) failed: ${this.describe(error)}`,
      );
      return null;
    }
    if (response.status === 401 || response.status === 403) {
      throw new UnauthorizedException({
        message: 'Instagram session rejected — cookies are invalid or expired',
        code: INSTAGRAM_SESSION_EXPIRED,
      });
    }
    if (!response.ok) return null;
    const data = (await response.json()) as {
      users?: { user?: { pk?: string; username?: string } }[];
    };
    const needle = username.trim().toLowerCase();
    const match = (data.users ?? [])
      .map((entry) => entry.user)
      .find((user) => user?.username?.toLowerCase() === needle);
    return match?.pk ?? null;
  }

  /**
   * Returns the current bio ("biography") text of a username, or null if the
   * profile cannot be read. Used to verify ownership via a code in the bio.
   */
  async getProfileBiography(username: string): Promise<string | null> {
    const user = await this.fetchWebProfile(username);
    return user?.biography ?? null;
  }

  /**
   * Whether `username` follows `targetUsername`. Uses the follower-search
   * endpoint (?query=) so it works for accounts with thousands of followers
   * without paginating the whole list. Throws on a missing target, an expired
   * session, or an unreadable response — a failed check is never reported as
   * "not subscribed".
   */
  async isFollowerOf(
    targetUsername: string,
    username: string,
  ): Promise<boolean> {
    const targetId = await this.resolveTargetId(targetUsername);
    await this.ensureWwwClaim();
    const query = new URLSearchParams({ count: '40', query: username });
    const path = `/api/v1/friendships/${targetId}/followers/?${query.toString()}`;

    let response: Response;
    try {
      response = await fetch(`${WEB_API_BASE}${path}`, {
        headers: this.webXhrHeaders(`/${targetUsername}/`),
        signal: AbortSignal.timeout(30000),
      });
    } catch (error) {
      throw new ServiceUnavailableException(
        `Instagram followers request failed: ${this.describe(error)}`,
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new UnauthorizedException({
        message: 'Instagram session rejected — cookies are invalid or expired',
        code: INSTAGRAM_SESSION_EXPIRED,
      });
    }
    const contentType = response.headers.get('content-type') ?? '';
    if (!response.ok || !contentType.includes('json')) {
      throw new ServiceUnavailableException(
        `Instagram followers request responded ${response.status}`,
      );
    }
    const data = (await response.json()) as {
      users?: { username?: string }[];
    };
    const needle = username.toLowerCase();
    return (data.users ?? []).some((u) => u.username?.toLowerCase() === needle);
  }

  /** Resolves and caches a target username's numeric id; throws when missing. */
  private async resolveTargetId(username: string): Promise<string> {
    const key = username.toLowerCase();
    const cached = this.targetIdCache.get(key);
    if (cached && Date.now() - cached.at < TARGET_ID_TTL) {
      return cached.id;
    }
    const id = await this.resolveUserId(username);
    if (!id) {
      throw new NotFoundException(
        `Instagram account "${username}" not found — cannot check subscription`,
      );
    }
    this.targetIdCache.set(key, { id, at: Date.now() });
    return id;
  }

  // Prefers a candidate around 320-640px wide to keep stored thumbnails small.
  private pickThumbnail(item: MediaInfoItem): string | null {
    const candidates =
      item.image_versions2?.candidates ??
      item.carousel_media?.[0]?.image_versions2?.candidates ??
      [];
    if (candidates.length === 0) return null;
    const bySize = [...candidates].sort((a, b) => a.width - b.width);
    const pick =
      bySize.find((c) => c.width >= 320) ?? bySize[bySize.length - 1];
    return pick.url ?? null;
  }

  private cookies(): Record<string, string> {
    const get = (name: string): string =>
      this.settings.get(`instagram.${name}`) ?? '';
    return {
      sessionid: get('sessionid'),
      mid: get('mid'),
      ig_did: get('ig_did'),
      datr: get('datr'),
      ds_user_id: get('ds_user_id'),
      csrftoken: get('csrftoken'),
      rur: get('rur'),
      dpr: get('dpr') || '1',
      ig_nrcb: '1',
      ps_l: '1',
      ps_n: '1',
    };
  }

  private cookieString(): string {
    return Object.entries(this.cookies())
      .filter(([, value]) => value)
      .map(([name, value]) => `${name}=${value}`)
      .join('; ');
  }

  private assertConfigured(): void {
    const cookies = this.cookies();
    if (!cookies.sessionid || !cookies.csrftoken) {
      throw new ServiceUnavailableException({
        message:
          'Instagram cookies not configured — set them in the connection settings',
        code: INSTAGRAM_SESSION_EXPIRED,
      });
    }
  }

  private webHeaders(refererPath = '/'): Record<string, string> {
    const cookies = this.cookies();
    return {
      'User-Agent': DESKTOP_UA,
      Accept: '*/*',
      'Accept-Language': ACCEPT_LANGUAGE,
      'X-IG-App-ID': WEB_APP_ID,
      'X-ASBD-ID': ASBD_ID,
      'X-CSRFToken': cookies.csrftoken,
      'X-IG-WWW-Claim': this.wwwClaim ?? '0',
      'X-Requested-With': 'XMLHttpRequest',
      Referer: `${WEB_API_BASE}${refererPath}`,
      Origin: WEB_API_BASE,
      Cookie: this.cookieString(),
    };
  }

  // Some web endpoints (comments feed, followers search) reject a bare XHR
  // profile; the Sec-Fetch trio makes the request read as a first-party fetch
  // from the referring page and return JSON.
  private webXhrHeaders(referer: string): Record<string, string> {
    return {
      ...this.webHeaders(referer),
      'Sec-Fetch-Site': 'same-origin',
      'Sec-Fetch-Mode': 'cors',
      'Sec-Fetch-Dest': 'empty',
    };
  }

  private mobileHeaders(): Record<string, string> {
    const cookies = this.cookies();
    return {
      'User-Agent':
        this.settings.get('instagram.mobile_user_agent') || DEFAULT_MOBILE_UA,
      Accept: '*/*',
      'Accept-Language': ACCEPT_LANGUAGE,
      'X-IG-App-ID': MOBILE_APP_ID,
      'X-ASBD-ID': ASBD_ID,
      'X-IG-Device-ID': cookies.ig_did || cookies.mid,
      'X-IG-Android-ID': cookies.mid,
      'X-IG-Capabilities': '3brTvw==',
      'X-CSRFToken': cookies.csrftoken,
      'X-IG-WWW-Claim': this.wwwClaim ?? '0',
      'X-Requested-With': 'XMLHttpRequest',
      Referer: `${WEB_API_BASE}/`,
      Origin: WEB_API_BASE,
      Cookie: this.cookieString(),
    };
  }

  private async ensureWwwClaim(force = false): Promise<void> {
    const now = Date.now();
    if (
      !force &&
      this.wwwClaim &&
      now - this.wwwClaimFetchedAt < WWW_CLAIM_TTL
    ) {
      return;
    }
    this.assertConfigured();
    try {
      const response = await fetch(
        `${WEB_API_BASE}/api/v1/web/fxcal/ig_sso_users/`,
        {
          method: 'POST',
          headers: {
            'User-Agent': DESKTOP_UA,
            Accept: '*/*',
            Cookie: this.cookieString(),
            'X-CSRFToken': this.cookies().csrftoken,
            'X-IG-App-ID': WEB_APP_ID,
            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          },
          signal: AbortSignal.timeout(15000),
        },
      );
      const claim =
        response.headers.get('x-ig-set-www-claim') ??
        response.headers.get('x-ig-www-claim');
      if (claim) {
        this.wwwClaim = claim;
        this.wwwClaimFetchedAt = Date.now();
      }
    } catch (error) {
      this.logger.warn(`Could not obtain WWW claim: ${this.describe(error)}`);
    }
  }

  private async fetchLikers(mediaId: string): Promise<LikersResponse> {
    const path = `/api/v1/media/${mediaId}/likers/`;

    const web = await this.requestLikers(
      `${WEB_API_BASE}${path}`,
      this.webHeaders(path),
    );
    if (web) return web;

    this.logger.warn('Web likers request failed, trying mobile API');
    const mobile = await this.requestLikers(
      `${MOBILE_API_BASE}${path}`,
      this.mobileHeaders(),
    );
    if (mobile) return mobile;

    throw new BadGatewayException(
      'Instagram likers request failed on both web and mobile API',
    );
  }

  /** Returns parsed body on success, null on a soft failure worth retrying via fallback. */
  private async requestLikers(
    url: string,
    headers: Record<string, string>,
  ): Promise<LikersResponse | null> {
    let response: Response;
    try {
      response = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(30000),
      });
    } catch (error) {
      this.logger.warn(`Likers request error: ${this.describe(error)}`);
      return null;
    }

    if (response.status === 401 || response.status === 403) {
      throw new UnauthorizedException({
        message: 'Instagram session rejected — cookies are invalid or expired',
        code: INSTAGRAM_SESSION_EXPIRED,
      });
    }
    if (response.status === 404) {
      throw new NotFoundException('Instagram post not found');
    }
    if (response.status === 429) {
      throw new ServiceUnavailableException(
        'Instagram rate limit reached, try again later',
      );
    }
    if (!response.ok) {
      return null;
    }

    return (await response.json()) as LikersResponse;
  }

  private describe(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
