import { BadRequestException, ConflictException } from '@nestjs/common';
import { DataSource, QueryRunner } from 'typeorm';
import { dataSourceOptions } from '../config/typeorm.config';
import { SubdivisionHierarchy1792773182000 } from '../migrations/1792773182000-SubdivisionHierarchy';
import { ConfigOptionsService } from './config-options.service';
import { ConfigOption } from './entities/config-option.entity';
import { SubdivisionRegion } from './entities/subdivision-region.entity';

jest.setTimeout(30_000);

describe('Separate regions and unchanged PSSI records (PostgreSQL)', () => {
  let db: DataSource;
  let q: QueryRunner;
  let service: ConfigOptionsService;
  let originalRows: unknown[];
  const schema = `regions_spec_${process.pid}`;
  const migration = new SubdivisionHierarchy1792773182000();

  beforeAll(async () => {
    db = await new DataSource({
      ...dataSourceOptions,
      database: process.env.TEST_DB_DATABASE ?? 'control_like_test',
      schema,
      entities: [ConfigOption, SubdivisionRegion],
      migrations: [],
    }).initialize();
    q = db.createQueryRunner();
    await q.connect();
    service = new ConfigOptionsService(db.getRepository(ConfigOption));
  });
  beforeEach(async () => {
    await q.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await q.query(`CREATE SCHEMA "${schema}"`);
    await q.query(`SET search_path TO "${schema}"`);
    await q.query(`CREATE TABLE config_option(id serial PRIMARY KEY, category varchar NOT NULL, value varchar NOT NULL,
      "createdAt" timestamp NOT NULL DEFAULT now(), CONSTRAINT "UQ_config_option_category_value" UNIQUE(category,value));
      CREATE TABLE account(id serial PRIMARY KEY,"pssiName" varchar NOT NULL,"secondedTo" varchar);
      INSERT INTO config_option(category,value) VALUES ('subdivision','Home'),('position','Inspector'),('subdivision','Host');
      INSERT INTO account("pssiName","secondedTo") VALUES ('Home','External legacy name');`);
    originalRows = (await q.query(
      'SELECT * FROM config_option ORDER BY id',
    )) as unknown[];
    await migration.up(q);
  });
  afterAll(async () => {
    if (q) {
      await q.query('SET search_path TO public');
      await q.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await q.release();
    }
    if (db?.isInitialized) await db.destroy();
  });

  it('preserves every configuration row and business field, adds only nullable regionId and an empty region table', async () => {
    expect(
      await q.query(
        'SELECT id,category,value,"createdAt" FROM config_option ORDER BY id',
      ),
    ).toEqual(originalRows);
    expect(
      await q.query('SELECT DISTINCT "regionId" FROM config_option'),
    ).toEqual([{ regionId: null }]);
    expect(await service.findRegions()).toEqual([]);
    expect(
      await q.query('SELECT "pssiName","secondedTo" FROM account'),
    ).toEqual([{ pssiName: 'Home', secondedTo: 'External legacy name' }]);
    const columns = (await q.query(
      `SELECT column_name FROM information_schema.columns WHERE table_schema=$1 AND table_name='config_option' ORDER BY ordinal_position`,
      [schema],
    )) as { column_name: string }[];
    expect(columns.map((row) => row.column_name)).toEqual([
      'id',
      'category',
      'value',
      'createdAt',
      'regionId',
    ]);
  });
  it('keeps regions out of the employee picklist and assigns a region to the same PSSI ID', async () => {
    const region = await service.createRegion({ name: '  Chuy region  ' });
    expect(region).toMatchObject({ id: 1, name: 'Chuy region' });
    const result = await service.update(1, { regionId: region.id });
    expect(result).toMatchObject({ id: 1, value: 'Home', regionId: region.id });
    const options = await service.findAll();
    expect(options).toHaveLength(3);
    expect(options.map((row) => row.value)).toEqual([
      'Inspector',
      'Home',
      'Host',
    ]);
    expect(options.find((row) => row.id === 1)?.region).toMatchObject({
      id: region.id,
      name: 'Chuy region',
    });
    await service.update(1, { regionId: null });
    expect(
      (await service.findAll()).find((row) => row.id === 1)?.region,
    ).toBeNull();
  });
  it('rejects a PSSI ID as a region when it is absent in the region table', async () => {
    await expect(service.update(1, { regionId: 3 })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    const region = await service.createRegion({ name: 'Chuy' });
    await expect(
      service.update(2, { regionId: region.id }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.create({
        category: 'subdivision',
        value: 'Invalid',
        regionId: 999,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(await service.findAll()).toHaveLength(3);
  });
  it('renames a region in place without renaming any PSSI or employee field', async () => {
    const region = await service.createRegion({ name: 'Old region' });
    await service.update(1, { regionId: region.id });
    await service.updateRegion(region.id, { name: 'New region' });
    expect((await service.findAll()).find((row) => row.id === 1)).toMatchObject(
      { id: 1, value: 'Home', region: { name: 'New region' } },
    );
    expect(
      await q.query('SELECT "pssiName","secondedTo" FROM account'),
    ).toEqual([{ pssiName: 'Home', secondedTo: 'External legacy name' }]);
    await expect(
      service.createRegion({ name: 'New region' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
  it('rejects removal of a used region and permits it after unlinking without deleting PSSI', async () => {
    const region = await service.createRegion({ name: 'Chuy' });
    await service.update(1, { regionId: region.id });
    await expect(service.removeRegion(region.id)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await service.update(1, { regionId: null });
    await service.removeRegion(region.id);
    expect(await service.findRegions()).toEqual([]);
    expect(await service.findAll()).toHaveLength(3);
  });
  it('serializes region deletion and assignment without dangling links or losing PSSI', async () => {
    const region = await service.createRegion({ name: 'Chuy' });
    const results = await Promise.allSettled([
      service.update(1, { regionId: region.id }),
      service.removeRegion(region.id),
    ]);
    expect(
      results.filter((result) => result.status === 'rejected'),
    ).toHaveLength(1);
    expect(await q.query('SELECT count(*)::int n FROM config_option')).toEqual([
      { n: 3 },
    ]);
    expect(
      await q.query(
        'SELECT c.id FROM config_option c LEFT JOIN subdivision_region r ON r.id=c."regionId" WHERE c."regionId" IS NOT NULL AND r.id IS NULL',
      ),
    ).toEqual([]);
  });
  it('does not lose the region when a concurrent name-only update is saved', async () => {
    const region = await service.createRegion({ name: 'Chuy' });
    await Promise.all([
      service.update(1, { regionId: region.id }),
      service.update(1, { value: 'Renamed PSSI' }),
    ]);
    expect((await service.findAll()).find((row) => row.id === 1)).toMatchObject(
      { value: 'Renamed PSSI', regionId: region.id },
    );
  });
  it('rolls back and reapplies the schema while preserving all PSSI records including newly created ones', async () => {
    const region = await service.createRegion({ name: 'Chuy' });
    await service.create({
      category: 'subdivision',
      value: 'New PSSI',
      regionId: region.id,
    });
    const before = (await q.query(
      'SELECT id,category,value,"createdAt" FROM config_option ORDER BY id',
    )) as unknown[];
    await migration.down(q);
    expect(await q.query('SELECT * FROM config_option ORDER BY id')).toEqual(
      before,
    );
    await migration.up(q);
    expect(
      await q.query(
        'SELECT id,category,value,"createdAt" FROM config_option ORDER BY id',
      ),
    ).toEqual(before);
  });
});
