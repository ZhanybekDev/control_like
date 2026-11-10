import { Injectable } from '@nestjs/common';
import { InstagramService } from '../instagram/instagram.service';
import { InstagramGraphClient } from './instagram-graph.client';
import { InstagramGraphTokenService } from './instagram-graph-token.service';
import type { GraphProfile } from './instagram-graph.types';

// Счётчики подписчиков меняются медленно, а каждый заход на «Мониторинг» —
// запрос к Graph с лимитом на час. Четверть часа — компромисс между свежестью
// шапки и расходом лимита.
export const PROFILE_TTL_MS = 15 * 60 * 1000;

export interface InstagramProfileView {
  // Токен официального API не вставлен — шапке нечего показать.
  configured: boolean;
  username: string | null;
  name: string | null;
  followersCount: number | null;
  followsCount: number | null;
  mediaCount: number | null;
  // Аватар отдаёт `GET instagram/graph/profile/picture`: CDN Instagram
  // запрещает показывать свои картинки на чужих страницах.
  hasPicture: boolean;
  fetchedAt: string | null;
}

interface CachedProfile {
  // Аккаунт, для которого снят профиль: после замены токена на другой
  // аккаунт кэш недействителен сразу, а не через четверть часа.
  userId: string | null;
  profile: GraphProfile;
  picture: { buffer: Buffer; mime: string } | null;
  fetchedAt: Date;
}

const NOT_CONFIGURED: InstagramProfileView = {
  configured: false,
  username: null,
  name: null,
  followersCount: null,
  followsCount: null,
  mediaCount: null,
  hasPicture: false,
  fetchedAt: null,
};

/**
 * Профиль аккаунта компании (никнейм, аватар, подписчики) для шапки страницы
 * «Мониторинг». Хранится в памяти процесса: это витрина, а не данные, и после
 * перезапуска профиль просто снимется заново.
 */
@Injectable()
export class InstagramGraphProfileService {
  private cache: CachedProfile | null = null;
  // Несколько вкладок открывают страницу разом — в Graph уходит один запрос.
  private inFlight: Promise<CachedProfile> | null = null;

  constructor(
    private readonly tokens: InstagramGraphTokenService,
    private readonly client: InstagramGraphClient,
    private readonly instagram: InstagramService,
  ) {}

  async getProfile(now = new Date()): Promise<InstagramProfileView> {
    const cached = await this.load(now);
    if (!cached) return NOT_CONFIGURED;
    return {
      configured: true,
      username: cached.profile.username,
      name: cached.profile.name,
      followersCount: cached.profile.followersCount,
      followsCount: cached.profile.followsCount,
      mediaCount: cached.profile.mediaCount,
      hasPicture: cached.picture !== null,
      fetchedAt: cached.fetchedAt.toISOString(),
    };
  }

  async getPicture(
    now = new Date(),
  ): Promise<{ buffer: Buffer; mime: string } | null> {
    const cached = await this.load(now);
    return cached?.picture ?? null;
  }

  // `null` — токен не вставлен. Ошибки Graph (недействительный токен, лимит,
  // сеть) уходят вызывающему как есть: устаревший профиль под видом свежего
  // показывать нельзя.
  private async load(now: Date): Promise<CachedProfile | null> {
    const status = this.tokens.getStatus();
    if (!status.configured) {
      this.cache = null;
      return null;
    }
    const cache = this.cache;
    if (
      cache &&
      cache.userId === status.userId &&
      now.getTime() - cache.fetchedAt.getTime() < PROFILE_TTL_MS
    ) {
      return cache;
    }
    if (!this.inFlight) {
      this.inFlight = this.fetch(status.userId, now).finally(() => {
        this.inFlight = null;
      });
    }
    return this.inFlight;
  }

  private async fetch(
    userId: string | null,
    now: Date,
  ): Promise<CachedProfile> {
    const token = this.tokens.requireToken();
    const profile = await this.client.getProfile(token);
    // Аватар без отказа: не скачался — шапка покажет инициалы, но счётчики
    // при этом верные и показываются.
    const picture = profile.pictureUrl
      ? await this.instagram.downloadImage(profile.pictureUrl)
      : null;
    const fresh: CachedProfile = { userId, profile, picture, fetchedAt: now };
    this.cache = fresh;
    return fresh;
  }
}
