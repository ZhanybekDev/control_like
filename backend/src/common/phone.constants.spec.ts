import { KYRGYZSTAN_PHONE_REGEX, normalizePhone } from './phone.constants';

describe('KYRGYZSTAN_PHONE_REGEX', () => {
  it('should_accept_valid_kg_number', () => {
    expect(KYRGYZSTAN_PHONE_REGEX.test('+996509311322')).toBe(true);
  });

  it.each([
    ['996509311322', 'missing plus'],
    ['+9965093113', 'too few digits'],
    ['+9965093113221', 'too many digits'],
    ['+7505093113', 'wrong country code'],
    ['+996abc311322', 'non-digit characters'],
  ])('should_reject_%s_(%s)', (value) => {
    expect(KYRGYZSTAN_PHONE_REGEX.test(value)).toBe(false);
  });
});

describe('normalizePhone', () => {
  it('should_strip_spaces_dashes_and_parentheses', () => {
    expect(normalizePhone({ value: '+996 (509) 311-322' })).toBe(
      '+996509311322',
    );
  });

  it('should_pass_non_string_values_through_untouched', () => {
    expect(normalizePhone({ value: 42 })).toBe(42);
  });
});
