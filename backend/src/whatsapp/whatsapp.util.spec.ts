import {
  buildReminderText,
  capRecipients,
  phoneToJid,
  randomDelayMs,
} from './whatsapp.util';

describe('phoneToJid', () => {
  it('should_convert_canonical_kg_number_to_jid', () => {
    expect(phoneToJid('+996990990295')).toBe('996990990295@s.whatsapp.net');
  });

  it('should_strip_spaces_and_separators_before_converting', () => {
    expect(phoneToJid('+996 990 99-02 95')).toBe('996990990295@s.whatsapp.net');
  });

  it('should_return_null_for_non_kg_or_malformed_numbers', () => {
    expect(phoneToJid('+15551234567')).toBeNull();
    expect(phoneToJid('996990990295')).toBeNull();
    expect(phoneToJid('not-a-phone')).toBeNull();
  });
});

describe('buildReminderText', () => {
  it('should_prepend_name_and_include_url_and_12_hours', () => {
    const text = buildReminderText('Иван', 'https://insta/p/ABC/');
    expect(text).toContain('Иван,');
    expect(text).toContain('12 часов');
    expect(text).toContain('https://insta/p/ABC/');
  });

  it('should_omit_greeting_when_name_is_empty_or_null', () => {
    // Without a name the text starts directly with the request (no "Name, ").
    expect(buildReminderText(null, 'u').startsWith('пожалуйста')).toBe(true);
    expect(buildReminderText('   ', 'u').startsWith('пожалуйста')).toBe(true);
  });
});

describe('randomDelayMs', () => {
  it('should_return_a_value_within_the_inclusive_range', () => {
    expect(randomDelayMs(1000, 2000, () => 0)).toBe(1000);
    expect(randomDelayMs(1000, 2000, () => 0.999999)).toBe(2000);
    expect(randomDelayMs(1000, 2000, () => 0.5)).toBe(1500);
  });

  it('should_tolerate_reversed_bounds', () => {
    expect(randomDelayMs(2000, 1000, () => 0)).toBe(1000);
  });
});

describe('capRecipients', () => {
  it('should_cap_to_max_when_positive', () => {
    expect(capRecipients([1, 2, 3, 4], 2)).toEqual([1, 2]);
  });

  it('should_return_all_when_max_is_zero_or_negative', () => {
    expect(capRecipients([1, 2, 3], 0)).toEqual([1, 2, 3]);
    expect(capRecipients([1, 2, 3], -5)).toEqual([1, 2, 3]);
  });
});
