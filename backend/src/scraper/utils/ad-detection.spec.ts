import { detectAd } from './ad-detection';

describe('detectAd', () => {
  const base = { caption: 'обычное видео', likes: 100, ownerVerified: false };

  it('should_not_flag_an_ordinary_reel', () => {
    expect(detectAd(base)).toEqual({ isAd: false, adScore: 0 });
  });

  it('should_flag_an_explicit_ad_keyword', () => {
    const result = detectAd({ ...base, caption: 'This is #sponsored content' });
    expect(result.isAd).toBe(true);
    expect(result.adScore).toBeGreaterThanOrEqual(40);
  });

  it('should_flag_russian_ad_keyword', () => {
    expect(detectAd({ ...base, caption: 'реклама магазина' }).isAd).toBe(true);
  });

  it('should_add_score_for_hashtag_spam_but_not_flag_alone', () => {
    const caption = Array.from({ length: 16 }, (_, i) => `#tag${i}`).join(' ');
    const result = detectAd({ ...base, caption });
    expect(result.adScore).toBe(20);
    expect(result.isAd).toBe(false);
  });

  it('should_cap_the_score_at_100', () => {
    const caption = `#sponsored ${'😀'.repeat(20)} ${'#t '.repeat(20)} link bio`;
    const result = detectAd({ caption, likes: 20_000, ownerVerified: true });
    expect(result.adScore).toBeLessThanOrEqual(100);
    expect(result.isAd).toBe(true);
  });
});
