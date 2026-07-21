import {
  calculateViralScore,
  isViralScore,
  VIRAL_THRESHOLD,
} from './viral-score';

describe('calculateViralScore', () => {
  const nowIso = new Date().toISOString();

  it('should_return_0_when_views_are_zero', () => {
    expect(calculateViralScore(0, 100, 100, nowIso)).toBe(0);
  });

  it('should_score_higher_for_stronger_engagement_at_equal_views', () => {
    const low = calculateViralScore(100_000, 100, 10, nowIso);
    const high = calculateViralScore(100_000, 50_000, 5_000, nowIso);
    expect(high).toBeGreaterThan(low);
  });

  it('should_score_a_fresh_reel_above_an_old_one_with_the_same_metrics', () => {
    const fresh = calculateViralScore(500_000, 40_000, 2_000, nowIso);
    const old = calculateViralScore(
      500_000,
      40_000,
      2_000,
      new Date(Date.now() - 30 * 24 * 3_600_000).toISOString(),
    );
    expect(fresh).toBeGreaterThan(old);
  });

  it('should_return_an_integer', () => {
    expect(
      Number.isInteger(calculateViralScore(12_345, 6_789, 321, nowIso)),
    ).toBe(true);
  });
});

describe('isViralScore', () => {
  it('should_flag_above_the_threshold', () => {
    expect(isViralScore(VIRAL_THRESHOLD + 1)).toBe(true);
    expect(isViralScore(VIRAL_THRESHOLD)).toBe(false);
    expect(isViralScore(0)).toBe(false);
  });
});
