import { ZoomClient, type ZoomCredentials } from './zoom.client';
import { ZoomApiError } from './zoom.errors';

const CREDS: ZoomCredentials = {
  accountId: 'ACC',
  clientId: 'CID',
  clientSecret: 'SECRET',
};

type Call = { url: string; init: RequestInit };

/** Поддельный Zoom: токен OAuth и очередь ответов API по порядку. */
function fakeZoom(responses: { status?: number; body?: unknown }[]) {
  const calls: Call[] = [];
  let tokens = 0;
  jest
    .spyOn(global, 'fetch')
    .mockImplementation((input: string | URL | Request, init?: RequestInit) => {
      const url =
        input instanceof Request
          ? input.url
          : input instanceof URL
            ? input.href
            : input;
      calls.push({ url, init: init ?? {} });
      if (url.startsWith('https://zoom.us/oauth/token')) {
        tokens += 1;
        return Promise.resolve(
          new Response(
            JSON.stringify({ access_token: `tok${tokens}`, expires_in: 3600 }),
          ),
        );
      }
      const next = responses.shift() ?? { status: 500, body: {} };
      const body = next.body === undefined ? null : JSON.stringify(next.body);
      return Promise.resolve(
        new Response(body, { status: next.status ?? 200 }),
      );
    });
  return {
    calls,
    apiCalls: () =>
      calls.filter((c) => c.url.startsWith('https://api.zoom.us')),
    tokenCalls: () =>
      calls.filter((c) => c.url.startsWith('https://zoom.us/oauth')),
  };
}

const MEETING = {
  id: 85012345678,
  type: 2,
  topic: 'Планёрка',
  start_time: '2026-11-13T04:00:00Z',
  duration: 60,
};

describe('ZoomClient', () => {
  let client: ZoomClient;
  beforeEach(() => {
    client = new ZoomClient();
  });
  afterEach(() => jest.restoreAllMocks());

  it('should_reuse_the_access_token_until_it_expires', async () => {
    const zoom = fakeZoom([{ body: MEETING }, { body: MEETING }]);

    const meeting = await client.getMeeting(CREDS, '85012345678');
    await client.getMeeting(CREDS, '85012345678');

    expect(meeting).toEqual({
      id: '85012345678',
      type: 2,
      topic: 'Планёрка',
      startTime: new Date('2026-11-13T04:00:00Z'),
      durationMinutes: 60,
    });
    expect(zoom.tokenCalls()).toHaveLength(1);
    const [token] = zoom.tokenCalls();
    expect(token.url).toContain('grant_type=account_credentials');
    expect(token.url).toContain('account_id=ACC');
    expect((token.init.headers as Record<string, string>).Authorization).toBe(
      `Basic ${Buffer.from('CID:SECRET').toString('base64')}`,
    );
    expect(
      (zoom.apiCalls()[1].init.headers as Record<string, string>).Authorization,
    ).toBe('Bearer tok1');
  });

  it('should_get_a_fresh_token_once_when_zoom_answers_401', async () => {
    const zoom = fakeZoom([
      { status: 401, body: { code: 124, message: 'Invalid access token.' } },
      { body: MEETING },
    ]);

    await client.getMeeting(CREDS, '85012345678');

    expect(zoom.tokenCalls()).toHaveLength(2);
  });

  it('should_page_the_participants_report_asking_for_registrant_ids_on_every_page', async () => {
    const zoom = fakeZoom([
      {
        body: {
          participants: [{ registrant_id: 'r1' }, { registrant_id: '' }],
          next_page_token: 'p2',
        },
      },
      {
        body: { participants: [{ registrant_id: 'r2' }], next_page_token: '' },
      },
    ]);

    const rows = await client.listParticipants(CREDS, '85012345678');

    expect(rows).toEqual([
      { registrantId: 'r1' },
      { registrantId: null },
      { registrantId: 'r2' },
    ]);
    const [first, second] = zoom.apiCalls().map((c) => new URL(c.url));
    expect(first.pathname).toBe('/v2/report/meetings/85012345678/participants');
    expect(first.searchParams.get('include_fields')).toBe('registrant_id');
    expect(second.searchParams.get('include_fields')).toBe('registrant_id');
    expect(second.searchParams.get('next_page_token')).toBe('p2');
  });

  it('should_register_people_in_batches_of_30', async () => {
    const people = Array.from({ length: 65 }, (_, i) => ({
      email: `acc-${i}@zoom.ssi-dev.com`,
      firstName: `ПССИ ${i}`,
    }));
    const answer = (from: number, to: number) => ({
      body: {
        registrants: people.slice(from, to).map((p, i) => ({
          email: p.email,
          registrant_id: `r${from + i}`,
          join_url: `https://zoom.us/w/1?tk=${from + i}`,
        })),
      },
    });
    const zoom = fakeZoom([answer(0, 30), answer(30, 60), answer(60, 65)]);

    const registered = await client.addRegistrants(CREDS, '1', people);

    expect(zoom.apiCalls()).toHaveLength(3);
    expect(registered).toHaveLength(65);
    expect(registered[64]).toEqual({
      email: 'acc-64@zoom.ssi-dev.com',
      registrantId: 'r64',
      joinUrl: 'https://zoom.us/w/1?tk=64',
    });
    const body = JSON.parse(zoom.apiCalls()[0].init.body as string) as {
      auto_approve: boolean;
      registrants: { email: string; first_name: string }[];
    };
    expect(body.auto_approve).toBe(true);
    expect(body.registrants[0]).toEqual({
      email: 'acc-0@zoom.ssi-dev.com',
      first_name: 'ПССИ 0',
    });
  });

  it('should_turn_a_zoom_error_into_ZoomApiError_with_its_message', async () => {
    fakeZoom([
      { status: 404, body: { code: 3001, message: 'Meeting does not exist.' } },
    ]);

    await expect(client.getMeeting(CREDS, '1')).rejects.toMatchObject({
      constructor: ZoomApiError,
      status: 404,
      code: 3001,
      message: 'Meeting does not exist.',
    });
  });

  // Хост мог запускать встречу накануне или перезапускать её: берём все
  // сеансы в окне встречи, а не только последний.
  it('should_merge_participants_of_every_session_inside_the_meeting_window', async () => {
    const zoom = fakeZoom([
      {
        body: {
          meetings: [
            { uuid: 'trial==', start_time: '2026-11-12T10:00:00Z' },
            { uuid: '/first//x==', start_time: '2026-11-13T04:01:00Z' },
            { uuid: 'restart==', start_time: '2026-11-13T04:20:00Z' },
          ],
        },
      },
      {
        body: { participants: [{ registrant_id: 'r1' }], next_page_token: '' },
      },
      {
        body: { participants: [{ registrant_id: 'r2' }], next_page_token: '' },
      },
    ]);

    const rows = await client.listParticipants(CREDS, '85012345678', {
      from: new Date('2026-11-13T03:30:00Z'),
      to: new Date('2026-11-13T05:00:00Z'),
    });

    expect(rows).toEqual([{ registrantId: 'r1' }, { registrantId: 'r2' }]);
    const paths = zoom.apiCalls().map((c) => new URL(c.url).pathname);
    expect(paths[0]).toBe('/v2/past_meetings/85012345678/instances');
    // UUID с «/» кодируется дважды — так требует Zoom.
    expect(paths[1]).toBe(
      `/v2/report/meetings/${encodeURIComponent(encodeURIComponent('/first//x=='))}/participants`,
    );
    expect(paths[2]).toBe('/v2/report/meetings/restart%3D%3D/participants');
  });

  it('should_enable_registration_without_the_recurring_only_field', async () => {
    const zoom = fakeZoom([{ status: 204 }]);

    await client.enableRegistration(CREDS, '1');

    const body = JSON.parse(zoom.apiCalls()[0].init.body as string) as {
      settings: Record<string, unknown>;
    };
    expect(body.settings).toEqual({
      approval_type: 0,
      registrants_confirmation_email: false,
      registrants_email_notification: false,
    });
  });
});
