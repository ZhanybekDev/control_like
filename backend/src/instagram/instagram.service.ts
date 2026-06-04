import {
  BadGatewayException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { extractShortcode, shortcodeToMediaId } from './instagram.util';

const WEB_API_BASE = 'https://www.instagram.com';
const MOBILE_API_BASE = 'https://i.instagram.com';
const WEB_APP_ID = '936619743392459';
const MOBILE_APP_ID = '567067343352427';
const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const DEFAULT_MOBILE_UA =
  'Instagram 297.0.0.0.51 Android (33/13; 420dpi; 1080x2400; Google; Pixel 6; oriole; google; ru_RU; 461519910)';
const WWW_CLAIM_TTL = 5 * 60 * 1000;

export interface IgLiker {
  pk: string;
  username: string;
  full_name?: string;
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

@Injectable()
export class InstagramService {
  private readonly logger = new Logger(InstagramService.name);
  private wwwClaim: string | null = null;
  private wwwClaimFetchedAt = 0;

  constructor(private readonly config: ConfigService) {}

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

  private cookies(): Record<string, string> {
    const get = (key: string): string => this.config.get<string>(key) ?? '';
    return {
      sessionid: get('INSTAGRAM_SESSIONID'),
      mid: get('INSTAGRAM_MID'),
      ig_did: get('INSTAGRAM_IG_DID'),
      datr: get('INSTAGRAM_DATR'),
      ds_user_id: get('INSTAGRAM_DS_USER_ID'),
      csrftoken: get('INSTAGRAM_CSRFTOKEN'),
      rur: get('INSTAGRAM_RUR'),
      dpr: this.config.get<string>('INSTAGRAM_DPR') ?? '1',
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
      throw new ServiceUnavailableException(
        'Instagram cookies not configured (set INSTAGRAM_SESSIONID and INSTAGRAM_CSRFTOKEN)',
      );
    }
  }

  private webHeaders(refererPath = '/'): Record<string, string> {
    const cookies = this.cookies();
    return {
      'User-Agent': DESKTOP_UA,
      Accept: '*/*',
      'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7',
      'X-IG-App-ID': WEB_APP_ID,
      'X-ASBD-ID': '359341',
      'X-CSRFToken': cookies.csrftoken,
      'X-IG-WWW-Claim': this.wwwClaim ?? '0',
      'X-Requested-With': 'XMLHttpRequest',
      Referer: `${WEB_API_BASE}${refererPath}`,
      Origin: WEB_API_BASE,
      Cookie: this.cookieString(),
    };
  }

  private mobileHeaders(): Record<string, string> {
    const cookies = this.cookies();
    return {
      'User-Agent':
        this.config.get<string>('INSTAGRAM_MOBILE_USER_AGENT') ??
        DEFAULT_MOBILE_UA,
      Accept: '*/*',
      'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7',
      'X-IG-App-ID': MOBILE_APP_ID,
      'X-ASBD-ID': '359341',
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
      throw new UnauthorizedException(
        'Instagram session rejected — cookies are invalid or expired',
      );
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
