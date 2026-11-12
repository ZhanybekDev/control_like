import { DataSource, QueryRunner } from 'typeorm';
import { dataSourceOptions } from '../config/typeorm.config';
import { ClearOrgStructure1794250000000 } from '../migrations/1794250000000-ClearOrgStructure';

/**
 * Разовая очистка оргструктуры: все блоки и ручные закрепления уходят, люди
 * остаются. Своя схема — чтобы не задеть данные параллельных тестов.
 */
jest.setTimeout(30_000);

describe('ClearOrgStructure migration (PostgreSQL)', () => {
  let db: DataSource;
  let q: QueryRunner;
  const schema = `clear_org_spec_${process.pid}`;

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
  });
  afterAll(async () => {
    if (q) {
      await q.query('SET search_path TO public');
      await q.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await q.release();
    }
    if (db?.isInitialized) await db.destroy();
  });

  it('should_remove_every_block_and_pin_but_keep_people', async () => {
    await q.query(`
      CREATE TABLE org_unit (id serial PRIMARY KEY, name varchar NOT NULL,
        "parentId" int REFERENCES org_unit(id) ON DELETE RESTRICT);
      CREATE TABLE account (id serial PRIMARY KEY, "fullName" varchar,
        "orgUnitId" int REFERENCES org_unit(id) ON DELETE SET NULL);
      INSERT INTO org_unit (name) VALUES ('Директор');
      INSERT INTO org_unit (name, "parentId") VALUES ('Зам', 1);
      INSERT INTO org_unit (name, "parentId") VALUES ('Отдел', 2);
      INSERT INTO account ("fullName", "orgUnitId") VALUES ('Закреплённый', 2), ('Обычный', NULL);
    `);

    await new ClearOrgStructure1794250000000().up(q);

    expect(await q.query(`SELECT * FROM org_unit`)).toEqual([]);
    expect(
      await q.query(`SELECT "fullName", "orgUnitId" FROM account ORDER BY id`),
    ).toEqual([
      { fullName: 'Закреплённый', orgUnitId: null },
      { fullName: 'Обычный', orgUnitId: null },
    ]);
  });
});
