import {
  InstagramGraphProfileService,
  PROFILE_TTL_MS,
} from './instagram-graph-profile.service';
import { InstagramGraphTokenInvalidException } from './instagram-graph.errors';
import type { GraphProfile } from './instagram-graph.types';

const PROFILE: GraphProfile = {
  username: 'ssi.gp.kg',
  name: 'ССИ',
  pictureUrl: 'https://cdn/avatar.jpg',
  followersCount: 1520,
  followsCount: 12,
  mediaCount: 340,
};

const PICTURE = { buffer: Buffer.from('jpeg'), mime: 'image/jpeg' };
const T0 = new Date('2026-11-10T05:00:00.000Z');
const after = (ms: number) => new Date(T0.getTime() + ms);

describe('InstagramGraphProfileService', () => {
  let status: { configured: boolean; userId: string | null };
  const tokens = {
    getStatus: jest.fn(() => status),
    requireToken: jest.fn(() => 'token'),
  };
  const client = { getProfile: jest.fn() };
  const instagram = { downloadImage: jest.fn() };
  let service: InstagramGraphProfileService;

  beforeEach(() => {
    jest.clearAllMocks();
    status = { configured: true, userId: '1784' };
    client.getProfile.mockResolvedValue(PROFILE);
    instagram.downloadImage.mockResolvedValue(PICTURE);
    service = new InstagramGraphProfileService(
      tokens as never,
      client as never,
      instagram as never,
    );
  });

  it('should_report_not_configured_without_calling_graph', async () => {
    status = { configured: false, userId: null };

    await expect(service.getProfile(T0)).resolves.toMatchObject({
      configured: false,
      username: null,
      followersCount: null,
      hasPicture: false,
    });
    expect(client.getProfile).not.toHaveBeenCalled();
    await expect(service.getPicture(T0)).resolves.toBeNull();
  });

  it('should_return_the_profile_with_counters_and_picture_flag', async () => {
    await expect(service.getProfile(T0)).resolves.toEqual({
      configured: true,
      username: 'ssi.gp.kg',
      name: 'ССИ',
      followersCount: 1520,
      followsCount: 12,
      mediaCount: 340,
      hasPicture: true,
      fetchedAt: T0.toISOString(),
    });
    expect(instagram.downloadImage).toHaveBeenCalledWith(
      'https://cdn/avatar.jpg',
    );
    await expect(service.getPicture(T0)).resolves.toBe(PICTURE);
  });

  it('should_serve_from_cache_within_the_ttl_and_refetch_after_it', async () => {
    await service.getProfile(T0);
    await service.getPicture(after(PROFILE_TTL_MS - 1));
    expect(client.getProfile).toHaveBeenCalledTimes(1);

    await service.getProfile(after(PROFILE_TTL_MS));
    expect(client.getProfile).toHaveBeenCalledTimes(2);
  });

  // Токен заменили на другой аккаунт — старая шапка не должна жить ещё
  // четверть часа.
  it('should_drop_the_cache_when_the_account_changes', async () => {
    await service.getProfile(T0);
    status = { configured: true, userId: '9999' };

    await service.getProfile(after(1000));

    expect(client.getProfile).toHaveBeenCalledTimes(2);
  });

  it('should_share_one_graph_request_between_concurrent_callers', async () => {
    await Promise.all([
      service.getProfile(T0),
      service.getProfile(T0),
      service.getPicture(T0),
    ]);
    expect(client.getProfile).toHaveBeenCalledTimes(1);
  });

  it('should_show_counters_even_when_the_avatar_did_not_download', async () => {
    instagram.downloadImage.mockResolvedValue(null);

    await expect(service.getProfile(T0)).resolves.toMatchObject({
      followersCount: 1520,
      hasPicture: false,
    });
    await expect(service.getPicture(T0)).resolves.toBeNull();
  });

  it('should_not_download_an_avatar_the_profile_does_not_have', async () => {
    client.getProfile.mockResolvedValue({ ...PROFILE, pictureUrl: null });

    await expect(service.getProfile(T0)).resolves.toMatchObject({
      hasPicture: false,
    });
    expect(instagram.downloadImage).not.toHaveBeenCalled();
  });

  // Без подмены устаревшим профилем: ошибка Graph видна как есть, а после неё
  // следующий заход снова идёт в Graph.
  it('should_propagate_graph_errors_and_retry_on_the_next_call', async () => {
    await service.getProfile(T0);
    client.getProfile.mockRejectedValueOnce(
      new InstagramGraphTokenInvalidException('expired'),
    );

    await expect(
      service.getProfile(after(PROFILE_TTL_MS)),
    ).rejects.toBeInstanceOf(InstagramGraphTokenInvalidException);
    await expect(
      service.getProfile(after(PROFILE_TTL_MS + 1)),
    ).resolves.toMatchObject({ configured: true });
    expect(client.getProfile).toHaveBeenCalledTimes(3);
  });
});
