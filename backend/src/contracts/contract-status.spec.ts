import {
  contractStatusOf,
  daysBetween,
  daysLeftOf,
  effectiveEndOf,
  rangesOverlap,
  shouldNotify,
  thresholdFor,
  todayIsoInZone,
} from './contract-status';
import { APP_TIME_ZONE } from '../common/time.constants';
import { EXPIRED_NOTICE_THRESHOLD } from './contracts.constants';

const contract = (
  startDate: string,
  endDate: string,
  terminatedOn: string | null = null,
) => ({ startDate, endDate, terminatedOn });

describe('todayIsoInZone', () => {
  it('считает дату по Бишкеку, а не по UTC', () => {
    // 20:00 UTC — это уже 02:00 следующего дня в Бишкеке (UTC+6). Именно здесь
    // ломался бы «остался 1 день», считай мы дату через toISOString().
    const lateEvening = new Date('2026-08-17T20:00:00Z');

    expect(todayIsoInZone(lateEvening, APP_TIME_ZONE)).toBe('2026-08-18');
    expect(lateEvening.toISOString().slice(0, 10)).toBe('2026-08-17');
  });

  it('дополняет месяц и день до двух цифр', () => {
    expect(
      todayIsoInZone(new Date('2026-01-05T06:00:00Z'), APP_TIME_ZONE),
    ).toBe('2026-01-05');
  });
});

describe('daysBetween', () => {
  it('считает целые дни вперёд и назад', () => {
    expect(daysBetween('2026-08-17', '2026-08-20')).toBe(3);
    expect(daysBetween('2026-08-20', '2026-08-17')).toBe(-3);
    expect(daysBetween('2026-08-17', '2026-08-17')).toBe(0);
  });

  it('переживает границу месяца и года', () => {
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
  });

  it('учитывает 29 февраля високосного года', () => {
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2);
    expect(daysBetween('2026-02-28', '2026-03-01')).toBe(1);
  });
});

describe('effectiveEndOf', () => {
  it('досрочное расторжение заменяет плановый конец', () => {
    expect(
      effectiveEndOf(contract('2026-06-01', '2026-08-31', '2026-07-15')),
    ).toBe('2026-07-15');
  });

  it('без расторжения действует плановая дата', () => {
    expect(effectiveEndOf(contract('2026-06-01', '2026-08-31'))).toBe(
      '2026-08-31',
    );
  });
});

describe('daysLeftOf', () => {
  it('в день окончания остаётся ноль дней, а не один', () => {
    expect(daysLeftOf(contract('2026-06-01', '2026-08-17'), '2026-08-17')).toBe(
      0,
    );
  });

  it('вчерашний конец даёт отрицательный остаток', () => {
    expect(daysLeftOf(contract('2026-06-01', '2026-08-16'), '2026-08-17')).toBe(
      -1,
    );
  });
});

describe('contractStatusOf', () => {
  it('расторжение перевешивает любые даты', () => {
    expect(
      contractStatusOf(
        contract('2026-06-01', '2026-12-31', '2026-07-15'),
        '2026-08-17',
      ),
    ).toBe('terminated');
  });

  it('контракт с будущим началом ещё не действует', () => {
    expect(
      contractStatusOf(contract('2026-09-01', '2026-12-01'), '2026-08-17'),
    ).toBe('upcoming');
  });

  it('вчерашний конец — просрочен', () => {
    expect(
      contractStatusOf(contract('2026-06-01', '2026-08-16'), '2026-08-17'),
    ).toBe('expired');
  });

  it('день окончания ещё не просрочен', () => {
    expect(
      contractStatusOf(contract('2026-06-01', '2026-08-17'), '2026-08-17'),
    ).toBe('expiring');
  });

  it('ровно тридцать дней — уже истекает, тридцать один — ещё действует', () => {
    expect(
      contractStatusOf(contract('2026-06-01', '2026-09-16'), '2026-08-17'),
    ).toBe('expiring');
    expect(
      contractStatusOf(contract('2026-06-01', '2026-09-17'), '2026-08-17'),
    ).toBe('active');
  });

  it('начавшийся сегодня контракт действует, а не «предстоит»', () => {
    expect(
      contractStatusOf(contract('2026-08-17', '2026-12-31'), '2026-08-17'),
    ).toBe('active');
  });
});

describe('rangesOverlap', () => {
  it('соседние периоды не пересекаются', () => {
    expect(
      rangesOverlap(
        { start: '2026-06-01', end: '2026-08-31' },
        { start: '2026-09-01', end: '2026-11-30' },
      ),
    ).toBe(false);
  });

  it('общий день — уже пересечение', () => {
    expect(
      rangesOverlap(
        { start: '2026-06-01', end: '2026-08-31' },
        { start: '2026-08-31', end: '2026-11-30' },
      ),
    ).toBe(true);
  });

  it('вложенный период считается пересечением', () => {
    expect(
      rangesOverlap(
        { start: '2026-06-01', end: '2026-12-31' },
        { start: '2026-08-01', end: '2026-08-10' },
      ),
    ).toBe(true);
  });
});

describe('thresholdFor', () => {
  it('берёт самый тесный из достигнутых порогов', () => {
    expect(thresholdFor(30)).toBe(30);
    expect(thresholdFor(20)).toBe(30);
    expect(thresholdFor(14)).toBe(14);
    expect(thresholdFor(5)).toBe(7);
    expect(thresholdFor(1)).toBe(1);
    expect(thresholdFor(0)).toBe(0);
  });

  it('до первого порога молчит', () => {
    expect(thresholdFor(31)).toBeNull();
    expect(thresholdFor(90)).toBeNull();
  });

  it('истёкший срок разбирается отдельной веткой, а не порогом «сегодня»', () => {
    expect(thresholdFor(-1)).toBe(EXPIRED_NOTICE_THRESHOLD);
    expect(thresholdFor(-40)).toBe(EXPIRED_NOTICE_THRESHOLD);
  });
});

describe('shouldNotify', () => {
  it('первый достигнутый порог отправляется', () => {
    expect(shouldNotify(30, null)).toBe(true);
  });

  it('тот же порог второй раз не отправляется', () => {
    expect(shouldNotify(30, 30)).toBe(false);
  });

  it('следующий, более тесный порог отправляется', () => {
    expect(shouldNotify(7, 14)).toBe(true);
  });

  it('пропущенный день догоняется: с 14 сразу на 3', () => {
    expect(shouldNotify(3, 14)).toBe(true);
  });

  it('сообщение об истечении уходит после порога «сегодня»', () => {
    expect(shouldNotify(EXPIRED_NOTICE_THRESHOLD, 0)).toBe(true);
    expect(
      shouldNotify(EXPIRED_NOTICE_THRESHOLD, EXPIRED_NOTICE_THRESHOLD),
    ).toBe(false);
  });

  it('без порога не отправляется ничего', () => {
    expect(shouldNotify(null, null)).toBe(false);
  });
});
