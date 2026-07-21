import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  InstagramService,
  type IgHashtagEnvelope,
} from '../instagram/instagram.service';
import { ScrapeTask } from './entities/scrape-task.entity';
import { ScrapedVideo } from './entities/scraped-video.entity';
import { CreateScrapeTaskDto } from './dto/create-scrape-task.dto';
import { calculateViralScore, isViralScore } from './utils/viral-score';
import { detectAd } from './utils/ad-detection';
import { isKyrgyzstanRelated } from './utils/geo';
import type {
  IgMedia,
  IgMediaWrapper,
  IgSection,
  ParsedReel,
} from './ig-reels.types';

// Bounded so a shared Instagram session (also used by like-check/monitoring) is
// never hammered: at most MAX_PAGES requests, MAX_REELS reels, PAGE_DELAY_MS apart.
const MAX_PAGES = 10;
const MAX_REELS = 100;
const PAGE_DELAY_MS = 2000;
// Only keep reasonably fresh reels — old posts aren't "viral now".
const MAX_AGE_MONTHS = 6;
// Persist progress to the DB every N reels (not per-reel) to bound write volume.
const PROGRESS_SAVE_EVERY = 5;

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const num = (value: number | undefined): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;

@Injectable()
export class ScraperService {
  private readonly logger = new Logger(ScraperService.name);

  constructor(
    @InjectRepository(ScrapeTask)
    private readonly tasks: Repository<ScrapeTask>,
    @InjectRepository(ScrapedVideo)
    private readonly videos: Repository<ScrapedVideo>,
    private readonly instagram: InstagramService,
  ) {}

  // A `running` task can only exist while its in-process scrape is alive. After a
  // restart any leftover `running` task is orphaned — flip it to `failed`.
  async reconcileStuckTasks(): Promise<void> {
    const stuck = await this.tasks.find({ where: { status: 'running' } });
    if (stuck.length === 0) return;
    for (const task of stuck) {
      task.status = 'failed';
      task.error = 'Interrupted by a server restart';
    }
    await this.tasks.save(stuck);
    this.logger.warn(`Reconciled ${stuck.length} orphaned running task(s)`);
  }

  async onModuleInit(): Promise<void> {
    await this.reconcileStuckTasks();
  }

  // Creates the task already `running` (persisted before returning, so a concurrent
  // request can't mistake it for idle) and kicks the scrape off in-process. The
  // detached `runTask` never rejects, but `.catch` guards against an unhandled
  // rejection crashing the process regardless.
  async createAndStart(dto: CreateScrapeTaskDto): Promise<ScrapeTask> {
    const task = await this.tasks.save(
      this.tasks.create({
        hotWord: dto.hotWord,
        status: 'running',
        lastRunAt: new Date(),
      }),
    );
    void this.runTask(task.id).catch((error) =>
      this.logger.error(`runTask ${task.id} crashed`, error),
    );
    return task;
  }

  // The whole scrape lifecycle. Fully wrapped so it NEVER rejects: any failure is
  // persisted as `status='failed'` + `error`, keeping the shared IG session and
  // the rest of the app untouched.
  async runTask(id: number): Promise<void> {
    const task = await this.tasks.findOne({ where: { id } });
    if (!task) return;
    try {
      const reels = await this.scrape(task.hotWord);
      task.totalVideos = reels.length;
      task.processedVideos = 0;
      task.progress = reels.length === 0 ? 100 : 0;
      await this.tasks.save(task);

      await this.persistReels(task, reels);

      task.status = 'completed';
      task.progress = 100;
      task.processedVideos = reels.length;
      task.error = null;
      await this.tasks.save(task);
    } catch (error) {
      task.status = 'failed';
      task.error = this.describe(error);
      await this.tasks.save(task).catch(() => undefined);
      this.logger.warn(`Scrape task ${id} failed: ${task.error}`);
    }
  }

  findTasks(): Promise<ScrapeTask[]> {
    return this.tasks.find({ order: { createdAt: 'DESC' } });
  }

  async getTask(id: number): Promise<ScrapeTask> {
    const task = await this.tasks.findOne({ where: { id } });
    if (!task) throw new NotFoundException(`Scrape task ${id} not found`);
    return task;
  }

  // Viral reels, most-viral first. Scoped to one task when `taskId` is given.
  findVideos(taskId?: number): Promise<ScrapedVideo[]> {
    return this.videos.find({
      where: taskId ? { taskId } : {},
      order: { viralScore: 'DESC' },
    });
  }

  // --- scraping internals ---

  private async scrape(hotWord: string): Promise<ParsedReel[]> {
    const collected: ParsedReel[] = [];
    const seen = new Set<string>();
    let maxId: string | null = null;

    for (
      let page = 0;
      page < MAX_PAGES && collected.length < MAX_REELS;
      page++
    ) {
      const envelope = await this.instagram.searchHashtagReels(hotWord, maxId);
      for (const media of this.collectMedias(envelope)) {
        const reel = this.processReel(media);
        if (
          reel &&
          reel.author &&
          reel.author !== 'unknown' &&
          !seen.has(reel.videoId)
        ) {
          seen.add(reel.videoId);
          collected.push(reel);
          if (collected.length >= MAX_REELS) break;
        }
      }

      maxId = this.nextMaxId(envelope);
      if (!this.hasMore(envelope, maxId)) break;
      if (page + 1 < MAX_PAGES) await delay(PAGE_DELAY_MS);
    }

    return collected;
  }

  private nextMaxId(env: IgHashtagEnvelope): string | null {
    if (env.next_max_id) return env.next_max_id;
    if (env.media_grid && !Array.isArray(env.media_grid)) {
      return env.media_grid.next_max_id ?? null;
    }
    return null;
  }

  private hasMore(env: IgHashtagEnvelope, maxId: string | null): boolean {
    if (env.has_more) return true;
    if (
      env.media_grid &&
      !Array.isArray(env.media_grid) &&
      env.media_grid.has_more
    ) {
      return true;
    }
    return Boolean(maxId);
  }

  // Flattens the sections/media_grid/items envelope into a list of media objects.
  private collectMedias(env: IgHashtagEnvelope): IgMedia[] {
    const out: IgMedia[] = [];
    const fromSections = (sections: unknown[]): void => {
      for (const raw of sections) {
        const section = raw as IgSection;
        const lc = section.layout_content;
        if (lc?.medias) {
          for (const item of lc.medias) {
            const media = this.unwrapMedia(item);
            if (media) out.push(media);
          }
        } else if (lc?.two_by_two_item?.media) {
          out.push(lc.two_by_two_item.media);
        } else if (section.media) {
          out.push(section.media);
        } else if (section.items) {
          out.push(...section.items);
        }
      }
    };

    if (Array.isArray(env.sections)) fromSections(env.sections);
    if (env.media_grid) {
      if (Array.isArray(env.media_grid)) {
        out.push(...(env.media_grid as IgMedia[]));
      } else if (env.media_grid.sections) {
        fromSections(env.media_grid.sections);
      }
    }
    if (out.length === 0 && Array.isArray(env.items)) {
      out.push(...(env.items as IgMedia[]));
    }
    return out;
  }

  // A node may nest the real media under `.media` (up to two levels).
  private unwrapMedia(node: IgMediaWrapper | IgMedia): IgMedia | null {
    let current: IgMediaWrapper | IgMedia = node;
    for (let level = 0; level < 2; level++) {
      if ('media' in current && current.media) {
        current = current.media;
      } else {
        break;
      }
    }
    return current as IgMedia;
  }

  private processReel(media: IgMedia): ParsedReel | null {
    const isVideo =
      media.media_type === 2 ||
      media.product_type === 'clips' ||
      (media.video_versions?.length ?? 0) > 0 ||
      Boolean(media.video_url) ||
      num(media.video_duration) > 0;
    if (!isVideo) return null;

    const shortcode = media.code ?? media.shortcode ?? '';
    const videoId = String(media.id ?? media.pk ?? shortcode);
    if (!videoId) return null;

    const timestamp = media.taken_at ?? media.created_time ?? Date.now() / 1000;
    const createdAt = new Date(timestamp * 1000).toISOString();
    const user = media.user ?? {};

    return {
      videoId,
      shortcode,
      url: shortcode ? `https://www.instagram.com/reel/${shortcode}/` : null,
      previewUrl:
        media.image_versions2?.candidates?.[0]?.url ??
        media.thumbnail_src ??
        media.display_url ??
        null,
      author: user.username ?? '',
      caption: media.caption?.text ?? media.caption_text ?? '',
      views:
        media.play_count ??
        media.view_count ??
        media.video_view_count ??
        media.reel_view_count ??
        media.views_count ??
        media.video_play_count ??
        0,
      likes: num(media.like_count),
      comments: num(media.comment_count),
      location:
        media.location?.name ??
        media.location?.city ??
        media.location?.address ??
        '',
      ownerVerified: Boolean(user.is_verified),
      createdAt,
    };
  }

  private async persistReels(
    task: ScrapeTask,
    reels: ParsedReel[],
  ): Promise<void> {
    for (let i = 0; i < reels.length; i++) {
      const reel = reels[i];
      if (this.isRecent(reel.createdAt)) {
        const viralScore = calculateViralScore(
          reel.views,
          reel.likes,
          reel.comments,
          reel.createdAt,
        );
        const ad = detectAd({
          caption: reel.caption,
          likes: reel.likes,
          ownerVerified: reel.ownerVerified,
        });
        await this.videos.upsert(
          {
            taskId: task.id,
            videoId: reel.videoId,
            shortcode: reel.shortcode || null,
            previewUrl: reel.previewUrl,
            author: reel.author,
            description: reel.caption,
            url: reel.url,
            publishedAt: new Date(reel.createdAt),
            views: String(reel.views),
            likes: String(reel.likes),
            comments: String(reel.comments),
            viralScore,
            isViral: isViralScore(viralScore),
            isAd: ad.isAd,
            isKyrgyzstan: isKyrgyzstanRelated(
              `${reel.caption} ${reel.location}`,
            ),
          },
          { conflictPaths: ['taskId', 'videoId'] },
        );
      }

      if ((i + 1) % PROGRESS_SAVE_EVERY === 0 || i + 1 === reels.length) {
        task.processedVideos = i + 1;
        task.progress = Math.round(((i + 1) / reels.length) * 100);
        await this.tasks.save(task);
      }
    }
  }

  private isRecent(iso: string): boolean {
    const ageMonths =
      (Date.now() - new Date(iso).getTime()) / (1000 * 60 * 60 * 24 * 30);
    return ageMonths <= MAX_AGE_MONTHS;
  }

  private describe(error: unknown): string {
    if (error instanceof Error) return error.message;
    return String(error);
  }
}
