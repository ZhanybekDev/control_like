import {
  APP_TIME_ZONE,
  birthdayFallsOn,
  isLeapYear,
  todayInZone,
} from './birthday-date.util';

describe('todayInZone', () => {
  // 20:00 UTC — это уже 02:00 следующих суток в Бишкеке (UTC+6). Если считать
  // день по UTC, поздравление за 1 августа ушло бы 31 июля вечером.
  it('should return the Bishkek calendar day, not the UTC one', () => {
    expect(
      todayInZone(new Date('2026-07-31T20:00:00Z'), APP_TIME_ZONE),
    ).toEqual({ year: 2026, month: 8, day: 1 });
  });

  it('should keep the same day for midday UTC', () => {
    expect(
      todayInZone(new Date('2026-07-31T09:00:00Z'), APP_TIME_ZONE),
    ).toEqual({ year: 2026, month: 7, day: 31 });
  });
});

describe('isLeapYear', () => {
  it('should follow the century rule', () => {
    expect(isLeapYear(2028)).toBe(true);
    expect(isLeapYear(2026)).toBe(false);
    expect(isLeapYear(1900)).toBe(false);
    expect(isLeapYear(2000)).toBe(true);
  });
});

describe('birthdayFallsOn', () => {
  it('should match the same day and month regardless of year', () => {
    expect(
      birthdayFallsOn('1990-07-31', { year: 2026, month: 7, day: 31 }),
    ).toBe(true);
  });

  it('should not match a different day', () => {
    expect(
      birthdayFallsOn('1990-07-30', { year: 2026, month: 7, day: 31 }),
    ).toBe(false);
  });

  it('should not match the same day in a different month', () => {
    expect(
      birthdayFallsOn('1990-08-31', { year: 2026, month: 7, day: 31 }),
    ).toBe(false);
  });

  // Иначе такой человек остаётся без поздравления три года из четырёх.
  it('should celebrate a 29 February birthday on the 28th in a common year', () => {
    expect(
      birthdayFallsOn('2000-02-29', { year: 2026, month: 2, day: 28 }),
    ).toBe(true);
  });

  it('should keep 29 February on its own day in a leap year', () => {
    expect(
      birthdayFallsOn('2000-02-29', { year: 2028, month: 2, day: 29 }),
    ).toBe(true);
    expect(
      birthdayFallsOn('2000-02-29', { year: 2028, month: 2, day: 28 }),
    ).toBe(false);
  });

  it('should not drag an ordinary 28 February birthday onto the 29th', () => {
    expect(
      birthdayFallsOn('1990-02-28', { year: 2028, month: 2, day: 29 }),
    ).toBe(false);
  });
});
