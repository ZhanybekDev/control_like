import {
  AttendanceAdminController,
  csvSafe,
} from './attendance-admin.controller';
import type { ActivityService } from './activity.service';
import type { AttendanceService } from './attendance.service';
import type { PhotoStorage } from './photo-storage';
import type { ShiftScheduleService } from './shift-schedule.service';

// Значение ячейки после снятия CSV-кавычек — именно его увидит Excel. Проверять
// сырую строку нельзя: значение с кавычками внутри дополнительно оборачивается, и
// апостроф оказывается не первым символом строки, оставаясь первым символом ячейки.
function cellValue(raw: string): string {
  return raw.startsWith('"') ? raw.slice(1, -1).replace(/""/g, '"') : raw;
}

describe('csvSafe', () => {
  it.each([
    ['=HYPERLINK("http://attacker.example","отчёт")'],
    ['+1+1'],
    ['-2+3'],
    ['@SUM(A1:A9)'],
    ['\tтаб в начале'],
  ])('обезвреживает формулу: %s', (dangerous) => {
    // Отчёт пишет сотрудник, а открывает файл руководитель: ячейка, начинающаяся с
    // = + - @, исполняется Excel как формула.
    expect(cellValue(csvSafe(dangerous)).startsWith("'")).toBe(true);
  });

  it('обычный текст не портит', () => {
    expect(csvSafe('Иван Иванов')).toBe('Иван Иванов');
  });

  it('переводы строк не рвут строку CSV', () => {
    expect(csvSafe('первая\nвторая\r\nтретья')).toBe('первая вторая третья');
  });

  it('точку с запятой заключает в кавычки, иначе колонки разъезжаются', () => {
    expect(csvSafe('Иванов; Иван')).toBe('"Иванов; Иван"');
  });

  it('кавычки внутри значения удваивает', () => {
    expect(csvSafe('он сказал "да"; и ушёл')).toBe(
      '"он сказал ""да""; и ушёл"',
    );
  });

  it('пустое значение — пустая ячейка', () => {
    expect(csvSafe(null)).toBe('');
  });
});

/**
 * Умолчания маршрутов ленты.
 *
 * Контейнер живёт в UTC, а компания — в Бишкеке. Раньше умолчание считалось часами
 * сервера, и первые шесть часов бишкекских суток раздел открывался на вчерашнем дне:
 * пришедший в 03:00 видел не тот день и не понимал, куда делись отметки.
 */
describe('AttendanceAdminController — умолчания дня и месяца', () => {
  const activity = {
    dayReport: jest.fn().mockResolvedValue({
      day: '',
      entries: [],
      withoutReport: [],
      absent: [],
    }),
    daysOfMonth: jest.fn().mockResolvedValue([]),
  };

  const controller = new AttendanceAdminController(
    activity as unknown as ActivityService,
    {} as ShiftScheduleService,
    {} as AttendanceService,
    {} as PhotoStorage,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    // 21:30 UTC 16 августа — это уже 03:30 семнадцатого по Бишкеку.
    jest.useFakeTimers().setSystemTime(new Date('2026-08-16T21:30:00Z'));
  });

  afterEach(() => jest.useRealTimers());

  it('день по умолчанию — сегодняшний в зоне приложения, а не по часам сервера', async () => {
    await controller.day();

    expect(activity.dayReport).toHaveBeenCalledWith('2026-08-17');
  });

  it('месяц по умолчанию берётся из того же календаря', async () => {
    await controller.days();

    expect(activity.daysOfMonth).toHaveBeenCalledWith('2026-08');
  });

  it('явно переданный день умолчание не трогает', async () => {
    await controller.day('2026-07-01');

    expect(activity.dayReport).toHaveBeenCalledWith('2026-07-01');
  });
});
