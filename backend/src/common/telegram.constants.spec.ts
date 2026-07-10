import {
  TELEGRAM_USERNAME_REGEX,
  normalizeTelegramUsername,
} from './telegram.constants';

describe('telegram.constants', () => {
  describe('normalizeTelegramUsername', () => {
    it('should_strip_leading_at_and_lowercase', () => {
      expect(normalizeTelegramUsername('  @Ivan_Petrov ')).toBe('ivan_petrov');
    });

    it('should_strip_multiple_leading_ats', () => {
      expect(normalizeTelegramUsername('@@john')).toBe('john');
    });

    it('should_return_empty_for_blank', () => {
      expect(normalizeTelegramUsername('   ')).toBe('');
    });
  });

  describe('TELEGRAM_USERNAME_REGEX', () => {
    it('should_accept_valid_usernames', () => {
      expect(TELEGRAM_USERNAME_REGEX.test('ivan_petrov')).toBe(true);
      expect(TELEGRAM_USERNAME_REGEX.test('abcde')).toBe(true);
    });

    it('should_reject_too_short_or_bad_chars', () => {
      expect(TELEGRAM_USERNAME_REGEX.test('abcd')).toBe(false); // < 5
      expect(TELEGRAM_USERNAME_REGEX.test('bad-name')).toBe(false);
      expect(TELEGRAM_USERNAME_REGEX.test('привет')).toBe(false);
    });
  });
});
