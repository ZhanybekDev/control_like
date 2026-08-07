import { Test, TestingModule } from '@nestjs/testing';
import { InstagramService } from './instagram.service';
import { SettingsService } from '../settings/settings.service';

describe('InstagramService', () => {
  let service: InstagramService;
  const store = new Map<string, string>();
  const settings = {
    get: jest.fn((key: string) => store.get(key) ?? null),
    setMany: jest.fn((values: Record<string, string>) => {
      for (const [key, value] of Object.entries(values)) store.set(key, value);
      return Promise.resolve();
    }),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    store.clear();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InstagramService,
        { provide: SettingsService, useValue: settings },
      ],
    }).compile();
    service = module.get(InstagramService);
  });

  afterEach(() => jest.restoreAllMocks());

  const withSession = () => {
    store.set('instagram.sessionid', 's');
    store.set('instagram.csrftoken', 'c');
    store.set('instagram.ds_user_id', '42');
  };

  describe('checkConnection', () => {
    it('should_report_expired_when_cookies_missing', async () => {
      expect(await service.checkConnection()).toEqual({
        status: 'expired',
        message: 'not_configured',
      });
    });

    it('should_report_ok_with_username_on_200', async () => {
      withSession();
      jest.spyOn(global, 'fetch').mockResolvedValue(
        new Response(
          JSON.stringify({ status: 'ok', form_data: { username: 'me' } }),
          {
            status: 200,
          },
        ),
      );
      expect(await service.checkConnection()).toEqual({
        status: 'ok',
        username: 'me',
      });
    });

    // Instagram answers /api/v1/users/{id}/info/ with the HTML app shell when
    // the request carries a live session, and with JSON when it does not — so
    // probing it reported a working session as broken. Verified against
    // production: the same cookies get 200 text/html there and 200 JSON from
    // the authenticated endpoint below.
    it('should_probe_an_endpoint_that_requires_a_session', async () => {
      withSession();
      const requested: string[] = [];
      jest.spyOn(global, 'fetch').mockImplementation((input: unknown) => {
        const url = String(input);
        requested.push(url);
        if (url.includes('/users/42/info/')) {
          return Promise.resolve(
            new Response('<!DOCTYPE html><html></html>', {
              status: 200,
              headers: { 'Content-Type': 'text/html' },
            }),
          );
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              status: 'ok',
              form_data: { username: 'ssi.gp.bot' },
            }),
            { status: 200 },
          ),
        );
      });

      expect(await service.checkConnection()).toEqual({
        status: 'ok',
        username: 'ssi.gp.bot',
      });
      expect(requested[0]).not.toContain('/info/');
    });

    // A dead session is redirected to the login page. Followed automatically it
    // would arrive as 200 HTML and read as a broken endpoint rather than a
    // session that simply needs renewing.
    it('should_report_expired_on_a_redirect_to_login', async () => {
      withSession();
      jest.spyOn(global, 'fetch').mockResolvedValue(
        new Response('', {
          status: 302,
          headers: { Location: '/accounts/login/' },
        }),
      );
      expect((await service.checkConnection()).status).toBe('expired');
    });

    it('should_report_expired_on_200_with_fail_payload', async () => {
      withSession();
      jest
        .spyOn(global, 'fetch')
        .mockResolvedValue(
          new Response(
            JSON.stringify({ status: 'fail', message: 'login_required' }),
            { status: 200 },
          ),
        );
      expect((await service.checkConnection()).status).toBe('expired');
    });

    it('should_report_expired_on_401', async () => {
      withSession();
      jest
        .spyOn(global, 'fetch')
        .mockResolvedValue(new Response('{}', { status: 401 }));
      expect((await service.checkConnection()).status).toBe('expired');
    });

    it('should_report_error_on_network_failure', async () => {
      withSession();
      jest.spyOn(global, 'fetch').mockRejectedValue(new Error('boom'));
      expect(await service.checkConnection()).toMatchObject({
        status: 'error',
      });
    });
  });

  describe('getPostComments', () => {
    const routeFetch = (commentsResponse: Response) =>
      jest.spyOn(global, 'fetch').mockImplementation((input: unknown) => {
        const url = String(input);
        if (url.includes('/comments/'))
          return Promise.resolve(commentsResponse);
        // ensureWwwClaim probe — any response is fine.
        return Promise.resolve(new Response('{}', { status: 200 }));
      });

    it('should_collect_lowercased_comments_from_the_web_feed', async () => {
      withSession();
      routeFetch(
        new Response(
          JSON.stringify({
            comment_count: 2,
            has_more_comments: false,
            comments: [
              {
                text: 'Hi',
                created_at: 100,
                user: { username: 'Alice', full_name: 'A' },
              },
              { text: 'Yo', created_at: 200, user: { username: 'BOB' } },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

      const result = await service.getPostComments('m1', 'ABC');

      expect(result.total).toBe(2);
      expect(result.comments).toEqual([
        { username: 'alice', fullName: 'A', text: 'Hi', createdAt: 100 },
        { username: 'bob', fullName: null, text: 'Yo', createdAt: 200 },
      ]);
    });

    it('should_return_empty_on_a_non_json_response', async () => {
      withSession();
      routeFetch(
        new Response('<html></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        }),
      );

      expect(await service.getPostComments('m1', 'ABC')).toEqual({
        total: 0,
        comments: [],
        ok: false,
      });
    });

    it('should_paginate_by_cursor_even_when_has_more_comments_is_false', async () => {
      // The ranked preview feed reports has_more_comments=false while more
      // comments remain behind next_min_id — pagination must follow the cursor.
      withSession();
      const jsonPage = (body: unknown) =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      let commentsCall = 0;
      jest.spyOn(global, 'fetch').mockImplementation((input: unknown) => {
        const url = String(input);
        if (!url.includes('/comments/')) {
          return Promise.resolve(new Response('{}', { status: 200 }));
        }
        commentsCall += 1;
        if (commentsCall === 1) {
          return Promise.resolve(
            jsonPage({
              comment_count: 2,
              has_more_comments: false,
              next_min_id: 'CURSOR',
              comments: [{ text: 'a', created_at: 1, user: { username: 'x' } }],
            }),
          );
        }
        return Promise.resolve(
          jsonPage({
            comment_count: 2,
            has_more_comments: false,
            comments: [{ text: 'b', created_at: 2, user: { username: 'y' } }],
          }),
        );
      });

      const result = await service.getPostComments('m1', 'ABC');

      expect(commentsCall).toBe(2);
      expect(result.ok).toBe(true);
      expect(result.comments.map((c) => c.username)).toEqual(['x', 'y']);
    });
  });

  describe('isFollowerOf', () => {
    const routeFollowers = (followerUsernames: string[]) =>
      jest.spyOn(global, 'fetch').mockImplementation((input: unknown) => {
        const url = String(input);
        if (url.includes('web_profile_info')) {
          return Promise.resolve(
            new Response(JSON.stringify({ data: { user: { id: '999' } } }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
          );
        }
        if (url.includes('/followers/')) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                users: followerUsernames.map((username) => ({ username })),
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            ),
          );
        }
        return Promise.resolve(new Response('{}', { status: 200 }));
      });

    it('should_return_true_when_account_is_in_target_followers', async () => {
      withSession();
      routeFollowers(['John', 'someone_else']);
      expect(await service.isFollowerOf('ssi.gp.kg', 'john')).toBe(true);
    });

    it('should_return_false_when_account_is_absent', async () => {
      withSession();
      routeFollowers(['someone_else']);
      expect(await service.isFollowerOf('ssi.gp.kg', 'john')).toBe(false);
    });
  });

  describe('resolveUserId', () => {
    it('falls_back_to_search_when_web_profile_info_fails', async () => {
      withSession();
      jest.spyOn(global, 'fetch').mockImplementation((input: unknown) => {
        const url = String(input);
        // web_profile_info 400s for some business accounts (laser.provider bug).
        if (url.includes('web_profile_info')) {
          return Promise.resolve(
            new Response(JSON.stringify({ status: 'fail' }), { status: 400 }),
          );
        }
        if (url.includes('topsearch')) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                users: [
                  { user: { pk: '111', username: 'ssi.gp.kg.fanpage' } },
                  { user: { pk: '77442483155', username: 'ssi.gp.kg' } },
                ],
              }),
              {
                status: 200,
                headers: { 'content-type': 'application/json' },
              },
            ),
          );
        }
        // Any other call (e.g. the WWW-claim mint) — a harmless 200.
        return Promise.resolve(new Response('{}', { status: 200 }));
      });

      await expect(service.resolveUserId('ssi.gp.kg')).resolves.toBe(
        '77442483155',
      );
    });
  });

  describe('cookie values', () => {
    it('should_write_only_known_trimmed_fields', async () => {
      await service.updateCookieValues({
        sessionid: '  abc ',
        unknown: 'x',
      });
      expect(settings.setMany).toHaveBeenCalledWith({
        'instagram.sessionid': 'abc',
      });
    });

    it('should_read_back_stored_values_and_default_missing_to_empty', () => {
      store.set('instagram.sessionid', 'abc');
      const values = service.getCookieValues();
      expect(values.sessionid).toBe('abc');
      expect(values.mid).toBe('');
    });
  });
});
