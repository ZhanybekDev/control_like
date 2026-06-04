import { extractShortcode, shortcodeToMediaId } from './instagram.util';

describe('extractShortcode', () => {
  it.each([
    ['https://www.instagram.com/p/CqAbc_-X/', 'CqAbc_-X'],
    ['https://instagram.com/reel/ABC123/?utm_source=ig', 'ABC123'],
    ['https://www.instagram.com/reels/XyZ-9/', 'XyZ-9'],
    ['https://www.instagram.com/tv/Short01/', 'Short01'],
  ])('extracts shortcode from %s', (url, expected) => {
    expect(extractShortcode(url)).toBe(expected);
  });

  it('should_throw_for_non_instagram_url', () => {
    expect(() => extractShortcode('https://example.com/p/abc')).toThrow();
  });

  it('should_throw_for_profile_url_without_media', () => {
    expect(() =>
      extractShortcode('https://www.instagram.com/john.doe/'),
    ).toThrow();
  });
});

describe('shortcodeToMediaId', () => {
  it.each([
    ['A', '0'],
    ['B', '1'],
    ['BA', '64'],
    ['__', '4095'],
  ])('converts %s to media id %s', (shortcode, expected) => {
    expect(shortcodeToMediaId(shortcode)).toBe(expected);
  });

  it('should_throw_on_invalid_character', () => {
    expect(() => shortcodeToMediaId('!!')).toThrow();
  });
});
