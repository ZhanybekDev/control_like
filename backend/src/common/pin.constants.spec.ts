import { birthDateFromPin, parsePin, pinProblemMessage } from './pin.constants';

describe('parsePin', () => {
  // A fixed "today", or the "not born in the future" case would rot.
  const today = new Date('2026-08-14T10:00:00Z');

  it('should_read_the_birth_date_out_of_the_pin', () => {
    expect(parsePin('20910200300383', today)).toEqual({
      ok: true,
      birthDate: '2003-10-09',
    });
  });

  it('should_accept_a_pin_typed_with_spaces', () => {
    expect(birthDateFromPin('2091 0200 3003 83', today)).toBe('2003-10-09');
  });

  it('should_accept_both_leading_digits', () => {
    expect(birthDateFromPin('11506199000001', today)).toBe('1990-06-15');
    expect(birthDateFromPin('21506199000001', today)).toBe('1990-06-15');
  });

  it('should_accept_29_february_in_a_leap_year', () => {
    expect(birthDateFromPin('12902200000001', today)).toBe('2000-02-29');
  });

  it.each([
    ['2091020030038', 'format', 'thirteen digits'],
    ['209102003003831', 'format', 'fifteen digits'],
    ['2091020030038a', 'format', 'a letter'],
    ['30910200300383', 'leading-digit', 'starts with 3'],
    ['09102003003831', 'leading-digit', 'starts with 0'],
    ['13202200300383', 'birth-date', 'day 32'],
    ['10913200300383', 'birth-date', 'month 13'],
    ['12902200300383', 'birth-date', '29 february in a common year'],
    ['13104200300383', 'birth-date', '31 april'],
    ['10910189900383', 'birth-date', 'year before 1900'],
    ['10910209900383', 'birth-date', 'date in the future'],
  ])('should_reject_%s_as_%s_(%s)', (value, problem) => {
    expect(parsePin(value, today)).toEqual({ ok: false, problem });
    expect(birthDateFromPin(value, today)).toBeNull();
  });

  it('should_name_the_broken_part_in_the_message', () => {
    expect(pinProblemMessage('format')).toContain('14 digits');
    expect(pinProblemMessage('leading-digit')).toContain('1 or 2');
    expect(pinProblemMessage('birth-date')).toContain('DDMMYYYY');
  });
});
