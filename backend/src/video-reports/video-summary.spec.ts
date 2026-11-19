import {
  dateTimeInAppZone,
  earlierReportOf,
  overlayLines,
  summaryText,
  withEarlierReport,
  type TripFacts,
} from './video-summary';

const trip = (over: Partial<TripFacts> = {}): TripFacts => ({
  startedAt: new Date('2026-11-18T03:05:00Z'),
  caseNumber: '12-34',
  region: 'Чуйская область',
  locality: 'Аламедин',
  street: 'ул. Ленина 5',
  ...over,
});

describe('сводка видеоотчётов в КПД', () => {
  it('считает выезды от цели и перечисляет их по времени в зоне приложения', () => {
    const text = summaryText(
      [
        trip({ startedAt: new Date('2026-11-18T08:30:00Z'), caseNumber: '2' }),
        trip({ startedAt: new Date('2026-11-18T03:05:00Z'), caseNumber: '1' }),
      ],
      5,
    );

    expect(text).toBe(
      [
        'Видеоотчёт о выездах: 2 из 5',
        '09:05 — дело №1, Чуйская область, Аламедин, ул. Ленина 5',
        '14:30 — дело №2, Чуйская область, Аламедин, ул. Ленина 5',
      ].join('\n'),
    );
  });

  it('ранее написанный КПД уходит под сводку и достаётся обратно', () => {
    const earlier = 'Утром принял\n\nдвенадцать заявлений';
    const combined = withEarlierReport('Видеоотчёт о выездах: 1 из 5', earlier);

    expect(combined).toBe(
      'Видеоотчёт о выездах: 1 из 5\n\nРанее написанный КПД:\nУтром принял\n\nдвенадцать заявлений',
    );
    expect(earlierReportOf(combined)).toBe(earlier);
  });

  it('без прежнего текста сводка остаётся сводкой', () => {
    expect(withEarlierReport('сводка', null)).toBe('сводка');
    expect(earlierReportOf('сводка')).toBeNull();
  });
});

describe('надпись на кадре', () => {
  it('адрес, дело и время старта в зоне приложения', () => {
    expect(overlayLines(trip())).toEqual([
      'Чуйская область, Аламедин, ул. Ленина 5',
      'Дело №12-34',
      '18.11.2026 09:05:00',
    ]);
  });

  // Полночь в h23 — «00», а не «24»: проверка ровно той минуты, где ломается.
  it('полночь в зоне приложения — 00 часов', () => {
    expect(dateTimeInAppZone(new Date('2026-11-17T18:00:00Z'))).toBe(
      '18.11.2026 00:00:00',
    );
  });
});
