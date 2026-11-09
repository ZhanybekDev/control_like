import {
  ConflictException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { FindOperator, QueryFailedError } from 'typeorm';
import { AccountsService } from '../accounts/accounts.service';
import type { Account } from '../accounts/entities/account.entity';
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
import { MonitoredPost } from './entities/monitored-post.entity';
import { MonitoringGraphService } from './monitoring-graph.service';

const TOKEN = 'IGAA-token';
const DAY_MS = 24 * 60 * 60 * 1000;

const media = (over: Partial<GraphMedia> = {}): GraphMedia => ({
  id: 'g-1',
  shortcode: 'ABC',
  permalink: 'https://www.instagram.com/p/ABC/',
  mediaType: 'IMAGE',
  mediaUrl: 'https://cdn/image.jpg',
  thumbnailUrl: null,
  takenAt: new Date('2026-11-01T09:00:00Z'),
  caption: 'Подпись',
  commentsCount: 4,
  children: [],
  ...over,
});

const row = (over: Partial<MonitoredPost> = {}): MonitoredPost => ({
  id: 5,
  shortcode: 'ABC',
  igMediaId: 'g-1',
  postUrl: 'https://www.instagram.com/p/ABC/',
  mediaType: 'post',
  caption: null,
  thumbnail: null,
  thumbnailMime: 'image/jpeg',
  commentCount: 0,
  comments: [],
  commentsCheckedAt: null,
  takenAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...over,
});

const graphComment = (
  id: string,
  username: string,
  timestamp = '2026-11-01T10:00:00+0000',
): GraphComment => ({ id, username, text: `текст ${id}`, timestamp });

const account = (username: string, isActive = true): Account =>
  ({ id: username.length, username, isActive }) as Account;

// Колонки, которые Graph-путь обновляет: крон и ручное «Обновить» пишут одну
// строку одновременно, поэтому каждый `update` — только явный набор полей.
const GRAPH_COLUMNS = [
  'igMediaId',
  'caption',
  'takenAt',
  'commentCount',
  'thumbnail',
  'thumbnailMime',
  'comments',
  'commentsCheckedAt',
];

describe('MonitoringGraphService', () => {
  let service: MonitoringGraphService;
  const repo = {
    findOne: jest.fn(),
    find: jest.fn(),
    insert: jest.fn(),
    update: jest.fn(() => Promise.resolve({ affected: 1 })),
  };
  const client = {
    listMedia: jest.fn(),
    getMedia: jest.fn(),
    listComments: jest.fn(),
  };
  const tokens = {
    requireToken: jest.fn(() => TOKEN),
    recordSync: jest.fn(() => Promise.resolve()),
  };
  const accounts = { findAll: jest.fn() };
  const instagram = { downloadImage: jest.fn() };

  const updates = (): [number, Record<string, unknown>][] =>
    repo.update.mock.calls as unknown as [number, Record<string, unknown>][];
  const commentWrites = () =>
    updates().filter(([, patch]) => 'comments' in patch);

  beforeEach(async () => {
    jest.clearAllMocks();
    tokens.requireToken.mockImplementation(() => TOKEN);
    accounts.findAll.mockResolvedValue([account('alice'), account('bob')]);
    client.listComments.mockResolvedValue([]);
    instagram.downloadImage.mockResolvedValue({
      buffer: Buffer.from('img'),
      mime: 'image/jpeg',
    });
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MonitoringGraphService,
        { provide: getRepositoryToken(MonitoredPost), useValue: repo },
        { provide: InstagramGraphClient, useValue: client },
        { provide: InstagramGraphTokenService, useValue: tokens },
        { provide: AccountsService, useValue: accounts },
        { provide: InstagramService, useValue: instagram },
      ],
    }).compile();
    service = module.get(MonitoringGraphService);
  });

  describe('upsertMedia', () => {
    it('should_insert_a_new_reel_with_the_canonical_url', async () => {
      const inserted = row({ id: 11, shortcode: 'REEL1' });
      repo.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce(inserted);
      repo.insert.mockResolvedValue({ identifiers: [{ id: 11 }] });

      const result = await service.upsertMedia(
        media({
          shortcode: 'REEL1',
          permalink: 'https://www.instagram.com/reel/REEL1/',
          mediaType: 'VIDEO',
          thumbnailUrl: 'https://cdn/thumb.jpg',
        }),
      );

      expect(result).toEqual({ post: inserted, created: true });
      expect(repo.insert).toHaveBeenCalledWith({
        shortcode: 'REEL1',
        postUrl: 'https://www.instagram.com/reel/REEL1/',
        mediaType: 'reel',
        igMediaId: 'g-1',
        caption: 'Подпись',
        takenAt: new Date('2026-11-01T09:00:00Z'),
        commentCount: 4,
        thumbnail: Buffer.from('img'),
        thumbnailMime: 'image/jpeg',
      });
      expect(repo.findOne).toHaveBeenLastCalledWith({ where: { id: 11 } });
    });

    it('should_fill_graph_fields_of_an_existing_post', async () => {
      const existing = row({ igMediaId: null, takenAt: null });
      repo.findOne.mockResolvedValue(existing);

      const result = await service.upsertMedia(media());

      expect(result.created).toBe(false);
      expect(repo.insert).not.toHaveBeenCalled();
      expect(updates()).toEqual([
        [
          5,
          {
            igMediaId: 'g-1',
            caption: 'Подпись',
            takenAt: new Date('2026-11-01T09:00:00Z'),
            commentCount: 4,
          },
        ],
      ]);
      expect(existing.igMediaId).toBe('g-1');
      // Превью уже было — второй раз не качается.
      expect(instagram.downloadImage).not.toHaveBeenCalled();
    });

    // Для Instagram Login Graph может не отдавать caption вовсе: опрос не
    // должен стирать подписи, сохранённые раньше.
    it('should_keep_the_stored_caption_when_graph_omits_it', async () => {
      const existing = row({ caption: 'Подпись из прежнего импорта' });
      repo.findOne.mockResolvedValue(existing);

      await service.upsertMedia(media({ caption: null }));

      expect(updates()[0][1]).not.toHaveProperty('caption');
      expect(existing.caption).toBe('Подпись из прежнего импорта');
    });

    it('should_keep_the_comment_count_when_graph_omits_it', async () => {
      repo.findOne.mockResolvedValue(row({ commentCount: 9 }));

      await service.upsertMedia(media({ commentsCount: null }));

      expect(updates()[0][1]).not.toHaveProperty('commentCount');
    });

    // Крон и ручное «Добавить» вставляют один shortcode одновременно: проигравший
    // продолжает со строкой победителя, а не отдаёт её как есть.
    it('should_continue_with_the_winner_after_losing_the_insert_race', async () => {
      const winner = row({ id: 7, igMediaId: null });
      repo.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce(winner);
      repo.insert.mockRejectedValue(
        new QueryFailedError('insert', undefined, {
          code: '23505',
        } as unknown as Error),
      );

      const result = await service.upsertMedia(media());

      expect(result).toEqual({ post: winner, created: false });
      expect(updates()[0][0]).toBe(7);
      expect(updates()[0][1]).toMatchObject({ igMediaId: 'g-1' });
    });

    it('should_rethrow_an_insert_failure_that_is_not_a_race', async () => {
      repo.findOne.mockResolvedValue(null);
      repo.insert.mockRejectedValue(new Error('disk full'));

      await expect(service.upsertMedia(media())).rejects.toThrow('disk full');
    });
  });

  describe('preview', () => {
    const previewFor = async (graph: GraphMedia): Promise<string> => {
      repo.findOne.mockResolvedValue(row({ thumbnailMime: null }));
      await service.upsertMedia(graph);
      const [[url]] = instagram.downloadImage.mock.calls as unknown as [
        string,
      ][];
      return url;
    };

    it('should_use_media_url_for_an_image', async () => {
      expect(await previewFor(media())).toBe('https://cdn/image.jpg');
    });

    it('should_use_thumbnail_url_for_a_video', async () => {
      expect(
        await previewFor(
          media({
            mediaType: 'VIDEO',
            mediaUrl: 'https://cdn/video.mp4',
            thumbnailUrl: 'https://cdn/video-thumb.jpg',
          }),
        ),
      ).toBe('https://cdn/video-thumb.jpg');
    });

    it('should_use_the_first_slide_of_a_carousel_without_media_url', async () => {
      expect(
        await previewFor(
          media({
            mediaType: 'CAROUSEL_ALBUM',
            mediaUrl: null,
            children: [
              {
                mediaType: 'VIDEO',
                mediaUrl: 'https://cdn/slide.mp4',
                thumbnailUrl: 'https://cdn/slide-thumb.jpg',
              },
            ],
          }),
        ),
      ).toBe('https://cdn/slide-thumb.jpg');
    });

    it('should_store_a_downloaded_preview', async () => {
      await previewFor(media());
      expect(updates()[0][1]).toMatchObject({
        thumbnail: Buffer.from('img'),
        thumbnailMime: 'image/jpeg',
      });
    });
  });

  describe('refreshPost', () => {
    it('should_write_metadata_and_comments_and_reflect_them_in_the_returned_post', async () => {
      const post = row();
      client.getMedia.mockResolvedValue(media({ commentsCount: 3 }));
      client.listComments.mockResolvedValue([
        graphComment('c1', 'Alice', '2026-11-01T10:00:00+0000'),
        graphComment('c2', 'stranger'),
        // Ответ на чужой комментарий — тоже комментарий сотрудника.
        graphComment('r1', 'bob', '2026-11-01T11:30:00+0000'),
      ]);

      const result = await service.refreshPost(post, [
        account('alice'),
        account('bob'),
        account('carol', false),
      ]);

      expect(client.getMedia).toHaveBeenCalledWith(TOKEN, 'g-1');
      const expected = [
        {
          username: 'alice',
          text: 'текст c1',
          commentedAt: Date.parse('2026-11-01T10:00:00Z') / 1000,
        },
        {
          username: 'bob',
          text: 'текст r1',
          commentedAt: Date.parse('2026-11-01T11:30:00Z') / 1000,
        },
      ];
      expect(commentWrites()).toEqual([
        [
          5,
          { comments: expected, commentsCheckedAt: expect.any(Date) as Date },
        ],
      ]);
      expect(result).toBe(post);
      expect(result.comments).toEqual(expected);
      expect(result.commentsCheckedAt).toBeInstanceOf(Date);
      expect(result.commentCount).toBe(3);
      expect(result.caption).toBe('Подпись');
    });

    it('should_write_only_the_graph_columns', async () => {
      client.getMedia.mockResolvedValue(media());
      client.listComments.mockResolvedValue([graphComment('c1', 'alice')]);

      await service.refreshPost(row({ thumbnailMime: null }), [
        account('alice'),
      ]);

      expect(updates().length).toBeGreaterThan(0);
      for (const [, patch] of updates()) {
        for (const column of Object.keys(patch)) {
          expect(GRAPH_COLUMNS).toContain(column);
        }
      }
    });

    it('should_find_an_unmatched_post_among_the_company_media', async () => {
      client.listMedia
        .mockResolvedValueOnce({
          items: [
            media({
              id: 'g-9',
              shortcode: 'OTHER',
              permalink: 'https://www.instagram.com/p/OTHER/',
            }),
          ],
          nextCursor: 'P2',
        })
        .mockResolvedValueOnce({
          items: [media({ id: 'g-7' })],
          nextCursor: null,
        });

      const post = await service.refreshPost(row({ igMediaId: null }), []);

      expect(client.listMedia).toHaveBeenNthCalledWith(1, TOKEN, 50, undefined);
      expect(client.listMedia).toHaveBeenNthCalledWith(2, TOKEN, 50, 'P2');
      expect(client.getMedia).not.toHaveBeenCalled();
      expect(post.igMediaId).toBe('g-7');
      expect(client.listComments).toHaveBeenCalledWith(TOKEN, 'g-7');
    });

    it('should_answer_422_for_a_post_that_is_not_the_company_s', async () => {
      client.listMedia.mockResolvedValue({ items: [], nextCursor: null });

      await expect(
        service.refreshPost(row({ igMediaId: null }), []),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('should_stop_searching_after_ten_pages', async () => {
      client.listMedia.mockResolvedValue({ items: [], nextCursor: 'MORE' });

      await expect(service.resolveOwnMedia('ABC')).rejects.toBeInstanceOf(
        UnprocessableEntityException,
      );
      expect(client.listMedia).toHaveBeenCalledTimes(10);
    });

    // Снимок при ошибке не перезаписывается: прежние комментарии остаются.
    it('should_keep_the_stored_snapshot_when_graph_fails', async () => {
      client.getMedia.mockResolvedValue(media());
      client.listComments.mockRejectedValue(
        new InstagramGraphRequestError('boom'),
      );
      const stored = [{ username: 'alice', text: 'было', commentedAt: 1 }];
      const post = row({ comments: stored, commentsCheckedAt: new Date(0) });

      await expect(
        service.refreshPost(post, [account('alice')]),
      ).rejects.toBeInstanceOf(InstagramGraphRequestError);
      expect(commentWrites()).toEqual([]);
      expect(post.comments).toBe(stored);
    });

    // Строка ISO в jsonb уронила бы чтение поста на toISOString.
    it('should_reject_an_unparseable_comment_time_instead_of_storing_it', async () => {
      client.getMedia.mockResolvedValue(media());
      client.listComments.mockResolvedValue([
        graphComment('c1', 'alice', 'not-a-date'),
      ]);

      await expect(
        service.refreshPost(row(), [account('alice')]),
      ).rejects.toBeInstanceOf(InstagramGraphRequestError);
      expect(commentWrites()).toEqual([]);
    });

    it('should_fail_with_503_when_no_token_is_configured', async () => {
      tokens.requireToken.mockImplementation(() => {
        throw new InstagramGraphNotConfiguredException();
      });

      await expect(service.refreshPost(row(), [])).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(client.getMedia).not.toHaveBeenCalled();
    });
  });

  describe('pollRecent', () => {
    const due = [
      row({ id: 1, shortcode: 'P1', igMediaId: 'g-1' }),
      row({ id: 2, shortcode: 'P2', igMediaId: 'g-2' }),
      row({ id: 3, shortcode: 'P3', igMediaId: 'g-3' }),
    ];

    beforeEach(() => {
      client.listMedia.mockResolvedValue({
        items: [
          media({
            id: 'g-1',
            shortcode: 'P1',
            permalink: 'https://www.instagram.com/p/P1/',
          }),
          media({
            id: 'g-2',
            shortcode: 'P2',
            permalink: 'https://www.instagram.com/p/P2/',
          }),
        ],
        nextCursor: 'MORE',
      });
      repo.findOne.mockImplementation(
        ({ where }: { where: { shortcode?: string } }) =>
          Promise.resolve(where.shortcode === 'P1' ? row({ id: 1 }) : null),
      );
      repo.insert.mockResolvedValue({ identifiers: [{ id: 2 }] });
      repo.find.mockResolvedValue(due);
    });

    it('should_import_new_media_and_refresh_comments_of_due_posts', async () => {
      // findOne по id после вставки:
      repo.findOne.mockImplementation(
        ({ where }: { where: { shortcode?: string; id?: number } }) =>
          Promise.resolve(
            where.shortcode === 'P1' || where.id === 2
              ? row({ id: where.id ?? 1 })
              : null,
          ),
      );

      const result = await service.pollRecent();

      expect(client.listMedia).toHaveBeenCalledWith(TOKEN, 25);
      expect(client.listMedia).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ imported: 1, skipped: 1, seen: 2, failed: 0 });
      const commentCalls = client.listComments.mock.calls as unknown as [
        string,
        string,
      ][];
      expect(commentCalls.map(([, mediaId]) => mediaId)).toEqual([
        'g-1',
        'g-2',
        'g-3',
      ]);
      expect(tokens.recordSync).toHaveBeenCalledWith({ status: 'ok' });
    });

    // Пост, вставленный кроном старше двух недель, без снимка комментариев
    // попадает в обход; со снимком — нет.
    it('should_select_recent_posts_and_posts_without_a_comment_snapshot', async () => {
      repo.find.mockResolvedValue([]);
      repo.findOne.mockResolvedValue(row());
      const before = Date.now();

      await service.pollRecent();

      const [[options]] = repo.find.mock.calls as unknown as [
        [{ where: Record<string, FindOperator<unknown>>[] }],
      ];
      const [recent, unchecked] = options.where;
      expect(recent.igMediaId.type).toBe('not');
      expect(recent.takenAt.type).toBe('moreThanOrEqual');
      const since = (recent.takenAt.value as Date).getTime();
      expect(since).toBeGreaterThanOrEqual(before - 14 * DAY_MS - 1000);
      expect(since).toBeLessThanOrEqual(Date.now() - 14 * DAY_MS);
      expect(unchecked.igMediaId.type).toBe('not');
      expect(unchecked.commentsCheckedAt.type).toBe('isNull');
      expect(unchecked).not.toHaveProperty('takenAt');
    });

    // Пост удалён в Instagram (code 100) — остальные посты обновляются дальше,
    // а частичный успех виден и в ответе, и в статусе.
    it('should_isolate_a_failing_post_and_report_it', async () => {
      repo.findOne.mockResolvedValue(row());
      client.listComments.mockImplementation((_token: string, id: string) =>
        id === 'g-2'
          ? Promise.reject(
              new InstagramGraphRequestError(
                'Unsupported get request (code 100)',
              ),
            )
          : Promise.resolve([]),
      );

      const result = await service.pollRecent();

      expect(result.failed).toBe(1);
      expect(commentWrites().map(([id]) => id)).toEqual([1, 3]);
      expect(tokens.recordSync).toHaveBeenCalledWith({
        status: 'partial',
        error: expect.stringContaining('P2') as string,
      });
    });

    it.each([
      ['rate limit', new InstagramGraphRateLimitException('limit')],
      ['invalid token', new InstagramGraphTokenInvalidException('revoked')],
    ])('should_abort_the_run_on_%s_and_record_it', async (_label, error) => {
      repo.findOne.mockResolvedValue(row());
      client.listComments.mockRejectedValueOnce(error);

      await expect(service.pollRecent()).rejects.toBe(error);
      expect(client.listComments).toHaveBeenCalledTimes(1);
      expect(tokens.recordSync).toHaveBeenCalledTimes(1);
      expect(tokens.recordSync).toHaveBeenCalledWith({
        status: 'failed',
        error: expect.stringContaining('Синхронизация прервана') as string,
      });
    });

    it('should_record_a_failure_of_the_media_list', async () => {
      client.listMedia.mockRejectedValue(
        new InstagramGraphRequestError('down'),
      );

      await expect(service.pollRecent()).rejects.toBeInstanceOf(
        InstagramGraphRequestError,
      );
      expect(tokens.recordSync).toHaveBeenCalledWith({
        status: 'failed',
        error: expect.stringContaining('down') as string,
      });
    });

    // «Не настроено» — отсутствие синхронизации, а не её сбой.
    it('should_not_record_anything_when_no_token_is_configured', async () => {
      tokens.requireToken.mockImplementation(() => {
        throw new InstagramGraphNotConfiguredException();
      });

      await expect(service.pollRecent()).rejects.toBeInstanceOf(
        InstagramGraphNotConfiguredException,
      );
      expect(tokens.recordSync).not.toHaveBeenCalled();
      expect(client.listMedia).not.toHaveBeenCalled();
    });

    // Сменённый INSTAGRAM_CRED_KEY: статус токен не расшифровывает, и без
    // записи администратор видел бы «токен есть, ошибок нет».
    it('should_record_an_unreadable_token', async () => {
      tokens.requireToken.mockImplementation(() => {
        throw new ServiceUnavailableException('токен не расшифровывается');
      });

      await expect(service.pollRecent()).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(tokens.recordSync).toHaveBeenCalledWith({
        status: 'failed',
        error: expect.stringContaining('не расшифровывается') as string,
      });
    });

    it('should_refuse_a_second_run_while_one_is_in_progress', async () => {
      let release: () => void = () => undefined;
      client.listMedia.mockReturnValueOnce(
        new Promise((resolve) => {
          release = () => resolve({ items: [], nextCursor: null });
        }),
      );
      repo.find.mockResolvedValue([]);

      const first = service.pollRecent();
      await expect(service.pollRecent()).rejects.toBeInstanceOf(
        ConflictException,
      );
      release();
      await expect(first).resolves.toEqual({
        imported: 0,
        skipped: 0,
        seen: 0,
        failed: 0,
      });

      // Флаг снят — следующий прогон проходит.
      client.listMedia.mockResolvedValue({ items: [], nextCursor: null });
      await expect(service.pollRecent()).resolves.toMatchObject({ seen: 0 });
    });

    it('should_release_the_flag_after_a_failed_run', async () => {
      client.listMedia.mockRejectedValueOnce(
        new InstagramGraphRequestError('x'),
      );
      await expect(service.pollRecent()).rejects.toBeDefined();

      client.listMedia.mockResolvedValue({ items: [], nextCursor: null });
      repo.find.mockResolvedValue([]);
      await expect(service.pollRecent()).resolves.toMatchObject({ seen: 0 });
    });
  });
});
