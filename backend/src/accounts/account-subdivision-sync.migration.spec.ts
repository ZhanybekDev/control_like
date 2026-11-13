import { DataSource, QueryRunner } from 'typeorm';
import { dataSourceOptions } from '../config/typeorm.config';
import { SyncAccountSubdivisionId1794700000000 } from '../migrations/1794700000000-SyncAccountSubdivisionId';

/**
 * На проде у `account` есть `subdivisionId NOT NULL` (миграции невлитой
 * ветки), а код main его не заполняет — «Добавить пользователя» падал.
 * Триггер берёт id подразделения из справочника по `pssiName`. Своя схема —
 * чтобы не задеть данные параллельных тестов.
 */
jest.setTimeout(30_000);

describe('SyncAccountSubdivisionId migration (PostgreSQL)', () => {
  let db: DataSource;
  let q: QueryRunner;
  const schema = `acc_subdiv_spec_${process.pid}`;

  beforeAll(async () => {
    db = await new DataSource({
      ...dataSourceOptions,
      database: process.env.TEST_DB_DATABASE ?? 'control_like_test',
      entities: [],
      migrations: [],
    }).initialize();
    q = db.createQueryRunner();
    await q.connect();
  });
  beforeEach(async () => {
    await q.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await q.query(`CREATE SCHEMA "${schema}"`);
    await q.query(`SET search_path TO "${schema}"`);
    await q.query(`
      CREATE TABLE config_option (id serial PRIMARY KEY, category varchar NOT NULL, value varchar NOT NULL);
      INSERT INTO config_option (category, value) VALUES
        ('position', 'Центральный аппарат'),
        ('subdivision', 'Центральный аппарат'),
        ('subdivision', 'Ош шаардык САКБ');
    `);
  });
  afterAll(async () => {
    if (q) {
      await q.query('SET search_path TO public');
      await q.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await q.release();
    }
    if (db?.isInitialized) await db.destroy();
  });

  const subdivisionId = async (value: string): Promise<number> =>
    Number(
      (
        (await q.query(
          `SELECT id FROM config_option WHERE category = 'subdivision' AND value = $1`,
          [value],
        )) as { id: number }[]
      )[0].id,
    );

  it('should_fill_and_follow_the_subdivision_id_from_pssi_name', async () => {
    await q.query(`
      CREATE TABLE account (id serial PRIMARY KEY, "pssiName" varchar NOT NULL,
        "subdivisionId" int NOT NULL REFERENCES config_option(id));
    `);

    await new SyncAccountSubdivisionId1794700000000().up(q);

    await q.query(
      `INSERT INTO account ("pssiName") VALUES ('Центральный аппарат')`,
    );
    const [created] = (await q.query(
      `SELECT "subdivisionId" FROM account`,
    )) as { subdivisionId: number }[];
    expect(created.subdivisionId).toBe(
      await subdivisionId('Центральный аппарат'),
    );

    await q.query(`UPDATE account SET "pssiName" = 'Ош шаардык САКБ'`);
    const [moved] = (await q.query(`SELECT "subdivisionId" FROM account`)) as {
      subdivisionId: number;
    }[];
    expect(moved.subdivisionId).toBe(await subdivisionId('Ош шаардык САКБ'));
  });

  it('should_do_nothing_where_account_has_no_subdivision_id', async () => {
    await q.query(
      `CREATE TABLE account (id serial PRIMARY KEY, "pssiName" varchar NOT NULL)`,
    );

    await new SyncAccountSubdivisionId1794700000000().up(q);
    await q.query(
      `INSERT INTO account ("pssiName") VALUES ('Центральный аппарат')`,
    );

    expect(await q.query(`SELECT count(*)::int AS n FROM account`)).toEqual([
      { n: 1 },
    ]);
  });
});
