import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { IsBirthDate, isAcceptableBirthDate } from './birth-date.validator';

class Probe {
  @IsBirthDate()
  birthDate: unknown;
}

const TODAY = '2026-11-08';

describe('isAcceptableBirthDate', () => {
  it.each([['1990-06-15'], ['1900-01-01'], [TODAY], ['2024-02-29']])(
    'should_accept_%s',
    (value) => {
      expect(isAcceptableBirthDate(value, TODAY)).toBe(true);
    },
  );

  it.each([
    ['1899-12-31', 'раньше 1900 года'],
    ['2026-11-09', 'завтра'],
    ['2026-02-31', 'несуществующая дата'],
    ['2025-02-29', '29 февраля в обычный год'],
    ['1990-6-15', 'не ISO'],
    ['', 'пусто'],
  ])('should_reject_%s_(%s)', (value) => {
    expect(isAcceptableBirthDate(value, TODAY)).toBe(false);
  });
});

describe('IsBirthDate', () => {
  it('should_pass_a_real_past_date', () => {
    const errors = validateSync(
      plainToInstance(Probe, { birthDate: '1990-06-15' }),
    );

    expect(errors).toHaveLength(0);
  });

  it.each([['2999-01-01'], [19900615], [null]])(
    'should_reject_%s_with_a_message',
    (birthDate) => {
      const [error] = validateSync(plainToInstance(Probe, { birthDate }));

      expect(Object.values(error.constraints ?? {}).join(' ')).toContain(
        'not before 1900 and not in the future',
      );
    },
  );
});
