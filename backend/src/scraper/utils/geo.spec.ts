import { isKyrgyzstanRelated } from './geo';

describe('isKyrgyzstanRelated', () => {
  it('should_detect_a_strong_marker_anywhere', () => {
    expect(isKyrgyzstanRelated('Отдых в Бишкеке этим летом')).toBe(true);
    expect(isKyrgyzstanRelated('best of kyrgyzstan')).toBe(true);
    expect(isKyrgyzstanRelated('visit shop.kg today')).toBe(true);
  });

  it('should_detect_a_short_marker_only_as_a_standalone_token', () => {
    expect(isKyrgyzstanRelated('город ош')).toBe(true);
    expect(isKyrgyzstanRelated('roshen chocolate')).toBe(false); // "osh" inside a word
  });

  it('should_not_flag_unrelated_text', () => {
    expect(isKyrgyzstanRelated('a viral cooking reel from paris')).toBe(false);
  });

  it('should_handle_empty_input', () => {
    expect(isKyrgyzstanRelated('')).toBe(false);
  });
});
