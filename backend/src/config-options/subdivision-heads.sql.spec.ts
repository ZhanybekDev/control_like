import { DataSource, QueryRunner } from 'typeorm';
import { dataSourceOptions } from '../config/typeorm.config';
import { SUBDIVISION_HEADS_SQL } from './subdivision-heads.sql';

/**
 * «Текущий старший» против настоящего PostgreSQL: старший — по должности,
 * уволенные и рядовые не попадают. Своя схема, чтобы не трогать данные.
 */
jest.setTimeout(30_000);

describe('SUBDIVISION_HEADS_SQL (PostgreSQL)', () => {
  let db: DataSource;
  let q: QueryRunner;
  const schema = `heads_spec_${process.pid}`;

  beforeAll(async () => {
    db = await new DataSource({
      ...dataSourceOptions,
      database: process.env.TEST_DB_DATABASE ?? 'control_like_test',
      entities: [],
      migrations: [],
    }).initialize();
    q = db.createQueryRunner();
    await q.connect();
    await q.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await q.query(`CREATE SCHEMA "${schema}"`);
    await q.query(`SET search_path TO "${schema}"`);
    await q.query(`CREATE TABLE account(id serial PRIMARY KEY, "fullName" varchar,
      position varchar, "pssiName" varchar, "isActive" boolean NOT NULL DEFAULT true)`);
  });
  afterAll(async () => {
    if (q) {
      await q.query('SET search_path TO public');
      await q.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await q.release();
    }
    if (db?.isInitialized) await db.destroy();
  });

  it('picks the most senior active employee per subdivision', async () => {
    await q.query(`INSERT INTO account("fullName", position, "pssiName", "isActive") VALUES
      ('Исполнитель', 'Сот аткаруучу', 'Район', true),
      ('И.о. старшего', 'Улук сот аткаруучу (м.а.)', 'Район', true),
      ('Старший', 'Улук сот аткаруучу', 'Район', true),
      ('Уволенный начальник', 'Бөлүм башчысы', 'Район', false),
      ('Главный специалист', 'Башкы адис', 'Область', true),
      ('Начальник отдела', 'САКБнын иш аракетин көзөмөлдөө бөлүмүнүн башчысы', 'Область', true),
      ('Зам', 'Директордун орун басары – сот аткаруучу', 'ЦА', true),
      ('Начальник сектора', 'Бухгалтердик эсеп жана отчеттук секторунун башчысы', 'ЦА', true),
      ('Делопроизводитель', 'Иш-кагаздарын жүргүзүүчүсү', 'Без старшего', true)`);

    const rows = (await q.query(SUBDIVISION_HEADS_SQL)) as {
      fullName: string;
      pssiName: string;
    }[];

    expect(
      Object.fromEntries(rows.map((row) => [row.pssiName, row.fullName])),
    ).toEqual({
      Район: 'Старший',
      Область: 'Начальник отдела',
      ЦА: 'Зам',
    });
  });
});
