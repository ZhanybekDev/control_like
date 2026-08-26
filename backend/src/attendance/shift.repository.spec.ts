import { DataSource, QueryFailedError } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import { dataSourceOptions } from '../config/typeorm.config';
import { FLAG_EDITED, FLAG_LATE } from './attendance.constants';
import { Shift } from './entities/shift.entity';

/**
 * Единственный тест проекта, работающий против настоящего PostgreSQL.
 *
 * Остальные сервисы тестируются с замоканным репозиторием — и это правильно для
 * логики. Но три вещи мок доказать не может в принципе:
 *
 *  1. что частичный уникальный индекс действительно запрещает вторую открытую смену
 *     (мок пропустит обе записи, и тест будет зелёным при отсутствующей защите);
 *  2. что `text[]` в сущности и в миграции описаны согласованно (при `simple-array`
 *     флаги легли бы строкой через запятую и `= ANY(flags)` перестал бы работать);
 *  3. что `inet` принимает адрес и отдаёт его строкой.
 *
 * База: `control_like_test` (или TEST_DB_DATABASE). Если её нет — тест падает с
 * инструкцией, а не пропускается: зелёный прогон без проверки хуже красного.
 */
jest.setTimeout(120_000);

const TEST_DATABASE = process.env.TEST_DB_DATABASE ?? 'control_like_test';

describe('Shift — настоящая база', () => {
  let dataSource: DataSource;
  let accountId: number;

  beforeAll(async () => {
    // dataSourceOptions — union по всем драйверам TypeORM, и подмена `database`
    // ломает её разбор. Проект на postgres, поэтому пересобираем options явно.
    dataSource = new DataSource({
      ...dataSourceOptions,
      database: TEST_DATABASE,
    } as typeof dataSourceOptions);
    try {
      await dataSource.initialize();
    } catch (cause) {
      throw new Error(
        `Нет доступа к тестовой базе "${TEST_DATABASE}".\n` +
          `Создайте её:  createdb -U postgres -h localhost ${TEST_DATABASE}\n` +
          `или укажите другую через TEST_DB_DATABASE.\nПричина: ${String(cause)}`,
      );
    }
    await dataSource.runMigrations();
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) await dataSource.destroy();
  });

  beforeEach(async () => {
    await dataSource.query('TRUNCATE "shift" RESTART IDENTITY CASCADE');
    await dataSource.query('DELETE FROM "account" WHERE "username" = $1', [
      'tester',
    ]);
    const account = await dataSource.getRepository(Account).save(
      dataSource.getRepository(Account).create({
        username: 'tester',
        fullName: 'Тестовый Сотрудник',
        phone: '+996700000000',
      }),
    );
    accountId = account.id;
  });

  // dataSource.query() отдаёт any — оборачиваем один раз, чтобы в тестах не было
  // непроверяемых присваиваний.
  const countRows = async (
    sql: string,
    params: unknown[] = [],
  ): Promise<number> => {
    const rows: { count: number }[] = await dataSource.query<
      { count: number }[]
    >(sql, params);
    return rows[0].count;
  };

  // Каждая смена — свой день: с одной сменой в сутки два вызова подряд с одной
  // датой упёрлись бы в уникальный индекс, а тесты здесь не про него.
  // Смены в разные дни: с одной отметкой в сутки два вызова подряд с общей
  // датой упёрлись бы в `one_shift_per_day`, а большинству тестов здесь важен
  // не он, а колонки и каскады.
  let dayCounter = 0;
  const openShift = (flags: string[] = []) =>
    openShiftOn(`2026-08-${String(++dayCounter).padStart(2, '0')}`, flags);

  const openShiftOn = (workDate: string, flags: string[] = []) =>
    dataSource
      .getRepository(Shift)
      .save(
        dataSource.getRepository(Shift).create({ accountId, workDate, flags }),
      );

  it('сохраняет флаги настоящим массивом Postgres', async () => {
    const saved = await openShift([FLAG_LATE, FLAG_EDITED]);
    const loaded = await dataSource
      .getRepository(Shift)
      .findOneByOrFail({ id: saved.id });

    expect(loaded.flags).toEqual([FLAG_LATE, FLAG_EDITED]);

    // Главное: массив ищется через ANY. С simple-array здесь лежала бы строка
    // "no_geo,late" и запрос не нашёл бы ничего.
    const withLate = await countRows(
      `SELECT count(*)::int AS count FROM "shift" WHERE $1 = ANY("flags")`,
      [FLAG_LATE],
    );
    expect(withLate).toBe(1);
  });

  it('по умолчанию флагов нет, а не NULL', async () => {
    const saved = await openShift();
    const loaded = await dataSource
      .getRepository(Shift)
      .findOneByOrFail({ id: saved.id });

    expect(loaded.flags).toEqual([]);
  });

  it('запрещает вторую открытую смену на уровне базы', async () => {
    await openShift();

    await expect(openShift()).rejects.toBeInstanceOf(QueryFailedError);

    expect(await countRows('SELECT count(*)::int AS count FROM "shift"')).toBe(
      1,
    );
  });

  // Главное ограничение задачи, и проверять его нужно именно здесь: в этой
  // спеке живой DataSource, а не мок. Закрытие смены роли не играет — второй
  // отметки за день нет вовсе.
  it('запрещает вторую смену за тот же календарный день', async () => {
    const first = await openShiftOn('2026-08-20');
    await dataSource.getRepository(Shift).update(first.id, {
      checkoutAt: new Date(),
      report: 'Отчёт достаточной длины для проверки.',
    });

    await expect(openShiftOn('2026-08-20')).rejects.toThrow(
      /one_shift_per_day/,
    );
  });

  it('разрешает смену на следующий день', async () => {
    const first = await openShiftOn('2026-08-20');
    await dataSource.getRepository(Shift).update(first.id, {
      checkoutAt: new Date(),
      report: 'Отчёт достаточной длины для проверки.',
    });

    const second = await openShiftOn('2026-08-21');

    expect(second.id).not.toBe(first.id);
  });

  // Дефолт БД остался страховкой: рабочий путь (`AttendanceService.openShift`)
  // передаёт `checkinAt` явно, чтобы он не разошёлся с `workDate` в полночь.
  it('без явного значения время прихода ставит база', async () => {
    const before = new Date();
    const saved = await openShift();
    const loaded = await dataSource
      .getRepository(Shift)
      .findOneByOrFail({ id: saved.id });

    expect(loaded.checkinAt.getTime()).toBeGreaterThanOrEqual(
      before.getTime() - 1000,
    );
    expect(loaded.checkinAt.getTime()).toBeLessThanOrEqual(Date.now() + 1000);
  });

  it('принимает адрес в колонку inet и отдаёт строкой', async () => {
    const saved = await openShift();
    await dataSource
      .getRepository(Shift)
      .update(saved.id, { checkinIp: '203.0.113.10' });
    const loaded = await dataSource
      .getRepository(Shift)
      .findOneByOrFail({ id: saved.id });

    expect(loaded.checkinIp).toBe('203.0.113.10');
  });

  it('удаление сотрудника уносит его смены (CASCADE, как у задач)', async () => {
    await openShift();
    await dataSource.getRepository(Account).delete(accountId);

    expect(await countRows('SELECT count(*)::int AS count FROM "shift"')).toBe(
      0,
    );
  });
});
