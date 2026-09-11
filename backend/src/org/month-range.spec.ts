import { BadRequestException } from '@nestjs/common';
import { monthRange } from './month-range';

describe('monthRange', () => {
  // Бишкек — UTC+6 круглый год, поэтому местная полночь это 18:00 предыдущего
  // дня по UTC. Считать по UTC значило бы потерять задачи, созданные в первые
  // шесть часов первого числа: в отчёт они уехали бы за прошлый месяц.
  it('should_start_at_local_midnight_not_utc_midnight', () => {
    const { start } = monthRange('2026-09');
    expect(start.toISOString()).toBe('2026-08-31T18:00:00.000Z');
  });

  it('should_end_at_local_midnight_of_the_next_month', () => {
    const { end } = monthRange('2026-09');
    expect(end.toISOString()).toBe('2026-09-30T18:00:00.000Z');
  });

  it('should_roll_december_over_into_the_next_year', () => {
    const { start, end } = monthRange('2026-12');
    expect(start.toISOString()).toBe('2026-11-30T18:00:00.000Z');
    expect(end.toISOString()).toBe('2026-12-31T18:00:00.000Z');
  });

  it('should_cover_a_leap_february_whole', () => {
    const { start, end } = monthRange('2028-02');
    expect(start.toISOString()).toBe('2028-01-31T18:00:00.000Z');
    // 29 февраля включительно: граница исключающая и стоит на 1 марта.
    expect(end.toISOString()).toBe('2028-02-29T18:00:00.000Z');
  });

  it.each(['2026-13', '2026-00', '2026', '26-09', 'сентябрь', ''])(
    'should_refuse_the_malformed_month_%p',
    (month) => {
      expect(() => monthRange(month)).toThrow(BadRequestException);
    },
  );
});
