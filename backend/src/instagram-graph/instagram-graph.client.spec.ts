import { Logger } from '@nestjs/common';
import { InstagramGraphClient } from './instagram-graph.client';
import {
  InstagramGraphRateLimitException,
  InstagramGraphRequestError,
  InstagramGraphTokenInvalidException,
} from './instagram-graph.errors';

const TOKEN = 'IGAAsecret-token-value-1234567890';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

// Все запросы, которые ушли в Graph: путь и query отдельно, чтобы проверять
// курсоры и поля, не завязываясь на порядок параметров.
function captureFetch(
  respond: (url: URL) => Response | Promise<Response>,
): URL[] {
  const calls: URL[] = [];
  jest.spyOn(global, 'fetch').mockImplementation((input) => {
    const url = new URL(input instanceof Request ? input.url : input);
    calls.push(url);
    return Promise.resolve(respond(url));
  });
  return calls;
}

const comment = (id: string, username: string, extra: object = {}) => ({
  id,
  text: `текст ${id}`,
  timestamp: '2026-11-01T10:00:00+0000',
  from: { id: `u-${username}`, username },
  ...extra,
});

const MEDIA = {
  id: '1790001',
  shortcode: 'ABC',
  permalink: 'https://www.instagram.com/p/ABC/',
  media_type: 'IMAGE',
  media_url: 'https://cdn/abc.jpg',
  timestamp: '2026-11-01T09:00:00+0000',
  caption: 'Привет',
  comments_count: 3,
};

describe('InstagramGraphClient', () => {
  const client = new InstagramGraphClient();

  afterEach(() => jest.restoreAllMocks());

  describe('requests', () => {
    it('should_send_the_token_as_access_token_to_the_pinned_version', async () => {
      const calls = captureFetch(() =>
        json({ user_id: '1784', username: 'ssi.gp.kg' }),
      );

      const me = await client.getMe(TOKEN);

      expect(me).toEqual({ userId: '1784', username: 'ssi.gp.kg' });
      expect(calls[0].origin + calls[0].pathname).toBe(
        'https://graph.instagram.com/v27.0/me',
      );
      expect(calls[0].searchParams.get('access_token')).toBe(TOKEN);
      expect(calls[0].searchParams.get('fields')).toBe('user_id,username');
    });

    it('should_read_the_company_profile_with_counters', async () => {
      const calls = captureFetch(() =>
        json({
          user_id: '1784',
          username: 'ssi.gp.kg',
          name: 'ССИ',
          profile_picture_url: 'https://cdn/avatar.jpg',
          followers_count: 1520,
          follows_count: 12,
          media_count: 340,
        }),
      );

      await expect(client.getProfile(TOKEN)).resolves.toEqual({
        username: 'ssi.gp.kg',
        name: 'ССИ',
        pictureUrl: 'https://cdn/avatar.jpg',
        followersCount: 1520,
        followsCount: 12,
        mediaCount: 340,
      });
      expect(calls[0].pathname).toBe('/v27.0/me');
      expect(calls[0].searchParams.get('fields')).toBe(
        'user_id,username,name,profile_picture_url,followers_count,follows_count,media_count',
      );
    });

    // Пустой счётчик — «Graph не сказал», а не ноль подписчиков.
    it('should_keep_missing_profile_fields_as_null', async () => {
      captureFetch(() => json({ user_id: '1784', username: 'ssi.gp.kg' }));

      await expect(client.getProfile(TOKEN)).resolves.toEqual({
        username: 'ssi.gp.kg',
        name: null,
        pictureUrl: null,
        followersCount: null,
        followsCount: null,
        mediaCount: null,
      });
    });

    it('should_reject_a_profile_without_username', async () => {
      captureFetch(() => json({ user_id: '1784', followers_count: 1 }));

      await expect(client.getProfile(TOKEN)).rejects.toBeInstanceOf(
        InstagramGraphRequestError,
      );
    });

    it('should_abort_a_request_after_the_timeout', async () => {
      const timeout = jest.spyOn(AbortSignal, 'timeout');
      captureFetch(() => json({ user_id: '1', username: 'x' }));

      await client.getMe(TOKEN);

      expect(timeout).toHaveBeenCalledWith(20_000);
    });

    it('should_normalize_media_without_requesting_like_count', async () => {
      const calls = captureFetch(() =>
        json({
          data: [MEDIA],
          paging: {
            cursors: { after: 'CUR1' },
            next: `https://graph.instagram.com/v27.0/me/media?access_token=${TOKEN}&after=CUR1`,
          },
        }),
      );

      const page = await client.listMedia(TOKEN, 25);

      expect(calls[0].searchParams.get('fields')).not.toContain('like_count');
      expect(calls[0].searchParams.get('limit')).toBe('25');
      expect(page.nextCursor).toBe('CUR1');
      expect(page.items[0]).toEqual({
        id: '1790001',
        shortcode: 'ABC',
        permalink: 'https://www.instagram.com/p/ABC/',
        mediaType: 'IMAGE',
        mediaUrl: 'https://cdn/abc.jpg',
        thumbnailUrl: null,
        takenAt: new Date('2026-11-01T09:00:00Z'),
        caption: 'Привет',
        commentsCount: 3,
        children: [],
      });
    });

    it('should_pass_the_cursor_of_the_next_page', async () => {
      const calls = captureFetch(() => json({ data: [] }));

      const page = await client.listMedia(TOKEN, 50, 'CUR9');

      expect(calls[0].searchParams.get('after')).toBe('CUR9');
      expect(page.nextCursor).toBeNull();
    });

    it('should_reject_media_whose_permalink_points_elsewhere', async () => {
      captureFetch(() =>
        json({ ...MEDIA, permalink: 'https://www.instagram.com/p/XYZ/' }),
      );

      await expect(client.getMedia(TOKEN, '1790001')).rejects.toBeInstanceOf(
        InstagramGraphRequestError,
      );
    });

    it('should_refresh_the_long_lived_token', async () => {
      const calls = captureFetch(() =>
        json({
          access_token: 'NEW',
          token_type: 'bearer',
          expires_in: 5184000,
        }),
      );

      const refreshed = await client.refreshToken(TOKEN);

      expect(refreshed).toEqual({ accessToken: 'NEW', expiresIn: 5184000 });
      expect(calls[0].pathname).toBe('/refresh_access_token');
      expect(calls[0].searchParams.get('grant_type')).toBe('ig_refresh_token');
    });
  });

  describe('listComments', () => {
    it('should_read_a_single_page_with_inline_replies', async () => {
      const calls = captureFetch(() =>
        json({
          data: [
            comment('c1', 'alice', {
              replies: { data: [comment('r1', 'bob')] },
            }),
            comment('c2', 'stranger'),
          ],
        }),
      );

      const comments = await client.listComments(TOKEN, '1790001');

      expect(comments.map((c) => [c.id, c.username])).toEqual([
        ['c1', 'alice'],
        ['r1', 'bob'],
        ['c2', 'stranger'],
      ]);
      expect(calls).toHaveLength(1);
      expect(calls[0].pathname).toBe('/v27.0/1790001/comments');
      expect(calls[0].searchParams.get('fields')).toContain('replies{');
    });

    it('should_walk_every_page_by_the_after_cursor', async () => {
      const pages: Record<string, unknown> = {
        '': {
          data: [comment('c1', 'a')],
          paging: { cursors: { after: 'P2' }, next: 'https://next' },
        },
        P2: {
          data: [comment('c2', 'b')],
          paging: { cursors: { after: 'P3' }, next: 'https://next' },
        },
        P3: { data: [comment('c3', 'c')], paging: { cursors: { after: 'X' } } },
      };
      const calls = captureFetch((url) =>
        json(pages[url.searchParams.get('after') ?? '']),
      );

      const comments = await client.listComments(TOKEN, '1790001');

      expect(comments.map((c) => c.id)).toEqual(['c1', 'c2', 'c3']);
      expect(calls.map((url) => url.searchParams.get('after'))).toEqual([
        null,
        'P2',
        'P3',
      ]);
    });

    // У вложенных ответов своя пагинация: первую вложенную страницу не
    // склеиваем с догрузкой, а перечитываем ответы целиком — без дублей.
    it('should_load_all_replies_when_the_inline_page_is_truncated', async () => {
      captureFetch((url) => {
        if (url.pathname.endsWith('/c1/replies')) {
          return url.searchParams.get('after') === 'R2'
            ? json({ data: [comment('r3', 'dave')] })
            : json({
                data: [comment('r1', 'bob'), comment('r2', 'carol')],
                paging: { cursors: { after: 'R2' }, next: 'https://next' },
              });
        }
        return json({
          data: [
            comment('c1', 'alice', {
              replies: {
                data: [comment('r1', 'bob')],
                paging: { cursors: { after: 'R1' }, next: 'https://next' },
              },
            }),
          ],
        });
      });

      const comments = await client.listComments(TOKEN, '1790001');

      expect(comments.map((c) => c.id)).toEqual(['c1', 'r1', 'r2', 'r3']);
    });

    it('should_take_the_author_from_the_username_field_when_from_is_absent', async () => {
      captureFetch(() =>
        json({
          data: [
            {
              id: 'c1',
              text: 'hi',
              timestamp: '2026-11-01T10:00:00+0000',
              username: 'Alice',
            },
          ],
        }),
      );

      const [only] = await client.listComments(TOKEN, '1790001');
      expect(only.username).toBe('Alice');
    });

    // Автор удалён или ограничен: такой комментарий заведомо не от активного
    // сотрудника, и он не должен оставлять весь пост без свежего снимка.
    it('should_skip_a_comment_without_an_author_and_keep_the_rest', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      captureFetch(() =>
        json({
          data: [
            {
              id: 'c-ghost',
              text: 'секретный текст',
              timestamp: '2026-11-01T10:00:00+0000',
              replies: { data: [comment('r1', 'bob')] },
            },
            comment('c2', 'alice', {
              replies: {
                data: [
                  {
                    id: 'r-ghost',
                    text: 'ещё текст',
                    timestamp: '2026-11-01T10:00:00+0000',
                    from: { id: 'u-x' },
                  },
                ],
              },
            }),
          ],
        }),
      );

      const comments = await client.listComments(TOKEN, '1790001');

      // Ответы на комментарий без автора остаются — их авторы известны.
      expect(comments.map((c) => c.id)).toEqual(['r1', 'c2']);
      const logged = warn.mock.calls.map(([message]) => String(message));
      expect(logged).toHaveLength(2);
      expect(logged[0]).toContain('c-ghost');
      expect(logged[0]).toContain('1790001');
      expect(logged[1]).toContain('r-ghost');
      for (const line of logged) {
        expect(line).not.toContain(TOKEN);
        expect(line).not.toContain('текст');
      }
    });

    it('should_still_fail_on_a_comment_without_a_timestamp', async () => {
      captureFetch(() => json({ data: [{ id: 'c1', username: 'alice' }] }));

      await expect(
        client.listComments(TOKEN, '1790001'),
      ).rejects.toBeInstanceOf(InstagramGraphRequestError);
    });

    // Зацикленный курсор не должен ни висеть вечно, ни молча обрезать список.
    it('should_stop_with_an_error_after_200_pages', async () => {
      const calls = captureFetch(() =>
        json({
          data: [comment('c', 'a')],
          paging: { cursors: { after: 'SAME' }, next: 'https://next' },
        }),
      );

      await expect(client.listComments(TOKEN, '1790001')).rejects.toThrow(
        /слишком много страниц/,
      );
      expect(calls).toHaveLength(200);
    });

    it('should_fail_when_graph_promises_a_next_page_without_a_cursor', async () => {
      captureFetch(() =>
        json({ data: [comment('c', 'a')], paging: { next: 'https://next' } }),
      );

      await expect(
        client.listComments(TOKEN, '1790001'),
      ).rejects.toBeInstanceOf(InstagramGraphRequestError);
    });
  });

  describe('errors', () => {
    const graphError = (code: number, status = 400) =>
      captureFetch(() =>
        json(
          {
            error: {
              message: 'Something went wrong',
              type: 'OAuthException',
              code,
              fbtrace_id: 'TRACE1',
            },
          },
          status,
        ),
      );

    it('should_map_code_190_to_token_invalid_503', async () => {
      graphError(190);

      const error = await client.getMe(TOKEN).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(InstagramGraphTokenInvalidException);
      expect((error as InstagramGraphTokenInvalidException).getStatus()).toBe(
        503,
      );
      expect(
        (error as InstagramGraphTokenInvalidException).getResponse(),
      ).toMatchObject({ code: 'INSTAGRAM_GRAPH_TOKEN_INVALID' });
    });

    it.each([4, 17, 32, 613])(
      'should_map_code_%i_to_rate_limit_503',
      async (code) => {
        graphError(code);

        const error = await client
          .listMedia(TOKEN, 25)
          .catch((e: unknown) => e);

        expect(error).toBeInstanceOf(InstagramGraphRateLimitException);
        expect(
          (error as InstagramGraphRateLimitException).getResponse(),
        ).toMatchObject({ code: 'INSTAGRAM_GRAPH_RATE_LIMIT' });
      },
    );

    it('should_map_other_codes_to_502_with_graph_details', async () => {
      graphError(100);

      const error = await client
        .getMedia(TOKEN, '1790001')
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(InstagramGraphRequestError);
      expect((error as InstagramGraphRequestError).getStatus()).toBe(502);
      expect((error as Error).message).toContain('Something went wrong');
      expect((error as Error).message).toContain('code 100');
      expect((error as Error).message).toContain('fbtrace_id TRACE1');
    });

    it('should_report_a_network_failure_as_502', async () => {
      jest.spyOn(global, 'fetch').mockRejectedValue(new Error('ECONNRESET'));

      await expect(client.getMe(TOKEN)).rejects.toBeInstanceOf(
        InstagramGraphRequestError,
      );
    });

    it('should_report_a_timeout_as_502', async () => {
      jest
        .spyOn(global, 'fetch')
        .mockRejectedValue(
          new DOMException(
            'The operation was aborted due to timeout',
            'TimeoutError',
          ),
        );

      await expect(client.getMe(TOKEN)).rejects.toThrow(/timeout/);
    });

    it('should_report_a_non_json_body_as_502', async () => {
      captureFetch(() => new Response('<html>', { status: 500 }));

      await expect(client.getMe(TOKEN)).rejects.toBeInstanceOf(
        InstagramGraphRequestError,
      );
    });

    // Текст ошибки уходит в лог и в статус, который видит администратор.
    it('should_never_put_the_token_into_an_error_message', async () => {
      jest
        .spyOn(global, 'fetch')
        .mockRejectedValueOnce(
          new Error(`connect failed for ?access_token=${TOKEN}`),
        );
      const network = await client.getMe(TOKEN).catch((e: unknown) => e);

      captureFetch(() =>
        json({ error: { message: `bad token ${TOKEN}`, code: 190 } }, 400),
      );
      const graph = await client.getMe(TOKEN).catch((e: unknown) => e);

      for (const error of [network, graph]) {
        expect((error as Error).message).not.toContain(TOKEN);
        expect(
          JSON.stringify(
            (error as { getResponse: () => unknown }).getResponse(),
          ),
        ).not.toContain(TOKEN);
      }
    });
  });
});
