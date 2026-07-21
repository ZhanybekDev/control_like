import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ServiceUnavailableException } from '@nestjs/common';
import { ScraperService } from './scraper.service';
import { ScrapeTask } from './entities/scrape-task.entity';
import { ScrapedVideo } from './entities/scraped-video.entity';
import { InstagramService } from '../instagram/instagram.service';

// One hashtag-sections page with a single valid reel; no pagination cursor so the
// scrape loop stops after the first page.
const onePageEnvelope = () => ({
  sections: [
    {
      layout_content: {
        medias: [
          {
            media: {
              id: '111',
              code: 'ABC',
              media_type: 2,
              product_type: 'clips',
              taken_at: Math.floor(Date.now() / 1000),
              caption: { text: 'вирусный ролик из Бишкека' },
              like_count: 50_000,
              comment_count: 1_200,
              play_count: 900_000,
              image_versions2: { candidates: [{ url: 'https://cdn/x.jpg' }] },
              user: { username: 'creator', is_verified: false },
            },
          },
        ],
      },
    },
  ],
});

describe('ScraperService', () => {
  let service: ScraperService;
  const tasks = {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn((data: Partial<ScrapeTask>) => data),
    save: jest.fn((t: ScrapeTask) => Promise.resolve({ ...t, id: t.id ?? 1 })),
  };
  const videos = { find: jest.fn(), upsert: jest.fn() };
  const instagram = { searchHashtagReels: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    tasks.save.mockImplementation((t: ScrapeTask) =>
      Promise.resolve({ ...t, id: t.id ?? 1 }),
    );
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ScraperService,
        { provide: getRepositoryToken(ScrapeTask), useValue: tasks },
        { provide: getRepositoryToken(ScrapedVideo), useValue: videos },
        { provide: InstagramService, useValue: instagram },
      ],
    }).compile();
    service = module.get(ScraperService);
  });

  describe('createAndStart', () => {
    it('should_persist_a_running_task_before_returning', async () => {
      instagram.searchHashtagReels.mockResolvedValue({}); // empty → runTask no-ops
      tasks.findOne.mockResolvedValue({
        id: 1,
        hotWord: 'cats',
        status: 'running',
      });

      const task = await service.createAndStart({ hotWord: 'cats' });

      expect(tasks.save).toHaveBeenCalledWith(
        expect.objectContaining({ hotWord: 'cats', status: 'running' }),
      );
      expect(task.status).toBe('running');
    });
  });

  describe('runTask', () => {
    it('should_scrape_score_and_upsert_then_complete', async () => {
      tasks.findOne.mockResolvedValue({
        id: 5,
        hotWord: 'bishkek',
        status: 'running',
      });
      instagram.searchHashtagReels.mockResolvedValue(onePageEnvelope());

      await service.runTask(5);

      expect(videos.upsert).toHaveBeenCalledTimes(1);
      const [row, options] = videos.upsert.mock.calls[0] as [
        Record<string, unknown>,
        unknown,
      ];
      expect(row.taskId).toBe(5);
      expect(row.videoId).toBe('111');
      expect(row.author).toBe('creator');
      expect(row.isViral).toBe(true);
      expect(row.isKyrgyzstan).toBe(true); // caption mentions Бишкек
      expect(options).toEqual({ conflictPaths: ['taskId', 'videoId'] });
      // Final save marks the task completed.
      const lastSave = tasks.save.mock.calls.at(-1)?.[0] as ScrapeTask;
      expect(lastSave.status).toBe('completed');
      expect(lastSave.totalVideos).toBe(1);
    });

    it('should_complete_with_zero_when_no_reels_found', async () => {
      tasks.findOne.mockResolvedValue({
        id: 6,
        hotWord: 'nope',
        status: 'running',
      });
      instagram.searchHashtagReels.mockResolvedValue({ sections: [] });

      await service.runTask(6);

      expect(videos.upsert).not.toHaveBeenCalled();
      const lastSave = tasks.save.mock.calls.at(-1)?.[0] as ScrapeTask;
      expect(lastSave.status).toBe('completed');
      expect(lastSave.totalVideos).toBe(0);
    });

    it('should_fail_the_task_and_never_reject_when_instagram_errors', async () => {
      tasks.findOne.mockResolvedValue({
        id: 7,
        hotWord: 'x',
        status: 'running',
      });
      instagram.searchHashtagReels.mockRejectedValue(
        new ServiceUnavailableException('session expired'),
      );

      await expect(service.runTask(7)).resolves.toBeUndefined();
      const lastSave = tasks.save.mock.calls.at(-1)?.[0] as ScrapeTask;
      expect(lastSave.status).toBe('failed');
      expect(lastSave.error).toMatch(/session expired/);
    });

    it('should_no_op_when_the_task_is_gone', async () => {
      tasks.findOne.mockResolvedValue(null);
      await expect(service.runTask(99)).resolves.toBeUndefined();
      expect(instagram.searchHashtagReels).not.toHaveBeenCalled();
    });
  });

  describe('reconcileStuckTasks', () => {
    it('should_flip_orphaned_running_tasks_to_failed', async () => {
      const stuck = [{ id: 1, status: 'running' }] as ScrapeTask[];
      tasks.find.mockResolvedValue(stuck);

      await service.reconcileStuckTasks();

      expect(tasks.save).toHaveBeenCalledWith([
        expect.objectContaining({ status: 'failed' }),
      ]);
    });

    it('should_do_nothing_when_no_stuck_tasks', async () => {
      tasks.find.mockResolvedValue([]);
      await service.reconcileStuckTasks();
      expect(tasks.save).not.toHaveBeenCalled();
    });
  });
});
