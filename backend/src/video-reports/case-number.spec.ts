import { normalizeCaseNumber } from './case-number';

describe('normalizeCaseNumber', () => {
  it('срезает края, схлопывает пробелы и поднимает регистр', () => {
    expect(normalizeCaseNumber('  12-34 \t а/2026  ')).toBe('12-34 А/2026');
  });

  it('одно дело в разном написании даёт один номер', () => {
    expect(normalizeCaseNumber('иш №5  б')).toBe(
      normalizeCaseNumber('ИШ №5 Б'),
    );
  });

  it('из одних пробелов выходит пустой номер', () => {
    expect(normalizeCaseNumber('   ')).toBe('');
  });
});
