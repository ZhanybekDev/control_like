import * as ru from '../../attendance/attendance.texts';
import * as ky from './attendance.ky';
import { attendanceTexts } from './attendance-texts';

/**
 * Два набора текстов легко разъезжаются: русский правят, когда меняется смысл,
 * а кыргызский переносят руками — и однажды перенести забывают. Тест не судит о
 * качестве перевода, он ловит то, что видно машине: пропавший текст и текст, у
 * которого перевод совпал с оригиналом.
 */
describe('тексты отметки на двух языках', () => {
  it('наборы совпадают по составу', () => {
    expect(Object.keys(ky).sort()).toEqual(Object.keys(ru).sort());
  });

  it('каждая строка переведена, а не скопирована', () => {
    const copied = Object.entries(ru)
      .filter(([, value]) => typeof value === 'string')
      .filter(([key, value]) => (ky as Record<string, unknown>)[key] === value)
      .map(([key]) => key);

    expect(copied).toEqual([]);
  });

  it('функции остались функциями и подставляют аргумент', () => {
    expect(ky.unfinishedShift('2026-09-15')).toContain('15.09.2026');
    expect(ky.reportTooShort(30)).toContain('30');
    expect(ky.checkinDone('09:15')).toContain('09:15');
  });

  it('язык сотрудника выбирает набор, незнакомый — русский', () => {
    expect(attendanceTexts('ky').NO_OPEN_SHIFT).toBe(ky.NO_OPEN_SHIFT);
    expect(attendanceTexts('ru').NO_OPEN_SHIFT).toBe(ru.NO_OPEN_SHIFT);
    expect(attendanceTexts(null).NO_OPEN_SHIFT).toBe(ru.NO_OPEN_SHIFT);
    expect(attendanceTexts('de').NO_OPEN_SHIFT).toBe(ru.NO_OPEN_SHIFT);
  });
});
