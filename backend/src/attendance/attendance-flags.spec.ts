import { FLAG_FOREIGN_IP, FLAG_LATE } from './attendance.constants';
import {
  computeCheckinFlags,
  describeFlags,
  type CheckinFacts,
  type OfficeRules,
} from './attendance-flags';

const office = (overrides: Partial<OfficeRules> = {}): OfficeRules => ({
  ip: '203.0.113.10',
  workdayStart: '09:00',
  ...overrides,
});

const facts = (overrides: Partial<CheckinFacts> = {}): CheckinFacts => ({
  ip: '203.0.113.10',
  localTime: '08:30',
  ...overrides,
});

describe('computeCheckinFlags', () => {
  it('вовремя и из офиса — флагов нет', () => {
    expect(computeCheckinFlags(facts(), office())).toEqual([]);
  });

  it('позже начала дня — late', () => {
    expect(
      computeCheckinFlags(facts({ localTime: '09:01' }), office()),
    ).toEqual([FLAG_LATE]);
  });

  it('ровно в начало дня — ещё не опоздание', () => {
    expect(
      computeCheckinFlags(facts({ localTime: '09:00' }), office()),
    ).toEqual([]);
  });

  it('начало дня берётся из графика подразделения', () => {
    // У ПССИ в разных городах своё начало дня: 09:30 для того, кто начинает в 10:00, —
    // это не опоздание.
    expect(
      computeCheckinFlags(
        facts({ localTime: '09:30' }),
        office({ workdayStart: '10:00' }),
      ),
    ).toEqual([]);
  });

  it('другой адрес — foreign_ip', () => {
    expect(
      computeCheckinFlags(facts({ ip: '198.51.100.7' }), office()),
    ).toEqual([FLAG_FOREIGN_IP]);
  });

  it('неопределимый адрес считается чужим', () => {
    // Подтверждения «из офиса» нет, значит флаг ставится: иначе отметка выглядела бы
    // проверенной без проверки.
    expect(computeCheckinFlags(facts({ ip: null }), office())).toEqual([
      FLAG_FOREIGN_IP,
    ]);
  });

  it('без OFFICE_IP проверка адреса выключена целиком', () => {
    expect(
      computeCheckinFlags(facts({ ip: '198.51.100.7' }), office({ ip: null })),
    ).toEqual([]);
  });

  it('флаги складываются в фиксированном порядке', () => {
    expect(
      computeCheckinFlags(
        facts({ ip: '198.51.100.7', localTime: '10:00' }),
        office(),
      ),
    ).toEqual([FLAG_FOREIGN_IP, FLAG_LATE]);
  });

  it('гео-флагов не бывает: геопозиция не собирается', () => {
    // Приложение не запрашивает местоположение вовсе, поэтому «без геопозиции» не должно
    // появляться ни при каких входных данных.
    const flags = computeCheckinFlags(
      facts({ ip: null, localTime: '23:59' }),
      office(),
    );

    expect(flags).not.toContain('no_geo');
    expect(flags).not.toContain('far_from_office');
    expect(flags).not.toContain('low_gps_accuracy');
  });
});

describe('describeFlags', () => {
  it('переводит флаги на русский', () => {
    expect(describeFlags([FLAG_LATE, FLAG_FOREIGN_IP])).toBe(
      'опоздание, чужой IP',
    );
  });

  it('незнакомый флаг отдаёт как есть, а не теряет', () => {
    expect(describeFlags(['что_то_новое'])).toBe('что_то_новое');
  });
});
