import { BadRequestException } from '@nestjs/common';
import { DataSource, QueryRunner } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import { dataSourceOptions } from '../config/typeorm.config';
import { SubdivisionHierarchy1792773182000 } from '../migrations/1792773182000-SubdivisionHierarchy';
import { AddSubdivisionDetails1793140000000 } from '../migrations/1793140000000-AddSubdivisionDetails';
import { FixKyrgyzstanRegions1793141000000 } from '../migrations/1793141000000-FixKyrgyzstanRegions';
import { AddBishkekRegion1793142000000 } from '../migrations/1793142000000-AddBishkekRegion';
import { ConfigOptionsService } from './config-options.service';
import { ConfigOption } from './entities/config-option.entity';
import {
  KYRGYZSTAN_REGIONS,
  SubdivisionRegion,
} from './entities/subdivision-region.entity';

jest.setTimeout(30_000);

describe('Fixed regions and unchanged PSSI records (PostgreSQL)', () => {
  let db: DataSource;
  let q: QueryRunner;
  let service: ConfigOptionsService;
  let originalRows: unknown[];
  const schema = `regions_spec_${process.pid}`;
  const hierarchy = new SubdivisionHierarchy1792773182000();
  const details = new AddSubdivisionDetails1793140000000();
  const fixedRegions = new FixKyrgyzstanRegions1793141000000();
  const bishkek = new AddBishkekRegion1793142000000();

  beforeAll(async () => {
    db = await new DataSource({
      ...dataSourceOptions,
      database: process.env.TEST_DB_DATABASE ?? 'control_like_test',
      schema,
      migrations: [],
    }).initialize();
    q = db.createQueryRunner();
    await q.connect();
    service = new ConfigOptionsService(
      db.getRepository(ConfigOption),
      db.getRepository(Account),
    );
  });
  beforeEach(async () => {
    await q.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await q.query(`CREATE SCHEMA "${schema}"`);
    await q.query(`SET search_path TO "${schema}"`);
    await q.query(`CREATE TABLE config_option(id serial PRIMARY KEY, category varchar NOT NULL, value varchar NOT NULL,
      "createdAt" timestamp NOT NULL DEFAULT now(), CONSTRAINT "UQ_config_option_category_value" UNIQUE(category,value));
      CREATE TABLE account(id serial PRIMARY KEY,"pssiName" varchar NOT NULL,"secondedTo" varchar,"subdivisionId" integer,
        "updatedAt" timestamp NOT NULL DEFAULT now());
      CREATE TABLE org_position(id serial PRIMARY KEY,"pssiName" varchar NOT NULL,"subdivisionId" integer,
        "updatedAt" timestamp NOT NULL DEFAULT now());
      INSERT INTO config_option(category,value) VALUES ('subdivision','Home'),('position','Inspector'),('subdivision','Host');
      INSERT INTO account("pssiName","secondedTo","subdivisionId") VALUES ('Home','External legacy name',1);
      INSERT INTO org_position("pssiName","subdivisionId") VALUES ('Home',1);`);
    originalRows = (await q.query(
      'SELECT * FROM config_option ORDER BY id',
    )) as unknown[];
    await hierarchy.up(q);
    await details.up(q);
  });
  afterAll(async () => {
    if (q) {
      await q.query('SET search_path TO public');
      await q.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await q.release();
    }
    if (db?.isInitialized) await db.destroy();
  });

  async function addRegion(
    name = 'Чуйская область',
  ): Promise<SubdivisionRegion> {
    return db.getRepository(SubdivisionRegion).save({ name });
  }

  it('preserves configuration IDs, values and employee fields across the new migrations', async () => {
    await fixedRegions.up(q);
    await bishkek.up(q);
    expect(
      await q.query(
        'SELECT id,category,value,"createdAt" FROM config_option ORDER BY id',
      ),
    ).toEqual(originalRows);
    expect(
      await q.query(
        'SELECT DISTINCT "regionId","postalIndex",email,address FROM config_option',
      ),
    ).toEqual([
      { regionId: null, postalIndex: null, email: null, address: null },
    ]);
    expect((await service.findRegions()).map((row) => row.name).sort()).toEqual(
      [...KYRGYZSTAN_REGIONS].sort(),
    );
    expect(
      await q.query('SELECT "pssiName","secondedTo" FROM account'),
    ).toEqual([{ pssiName: 'Home', secondedTo: 'External legacy name' }]);
  });

  it('assigns a fixed region on the same PSSI ID without adding it to the picklist and never clears it', async () => {
    const region = await addRegion();
    expect(await service.update(1, { regionId: region.id })).toMatchObject({
      id: 1,
      value: 'Home',
      regionId: region.id,
    });
    const options = await service.findAll();
    expect(options.map((row) => row.value)).toEqual([
      'Inspector',
      'Home',
      'Host',
    ]);
    expect(options.find((row) => row.id === 1)?.region).toMatchObject(region);
    // Область у ПССИ обязательна: снять её нельзя, только сменить.
    await expect(service.update(1, { regionId: null })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(
      (await service.findAll()).find((row) => row.id === 1)?.region,
    ).toMatchObject(region);
  });

  it('rejects missing and noncanonical regions and region metadata on other categories', async () => {
    const legacy = await addRegion('Other region');
    const region = await addRegion();
    await expect(
      service.update(1, { regionId: legacy.id }),
    ).rejects.toBeInstanceOf(BadRequestException);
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
    expect(await service.findRegions()).toEqual([region]);
  });

  it('normalizes legacy region links without changing PSSI or employee values and is idempotent', async () => {
    const legacy = await addRegion('Чүй облусу');
    const unknown = await addRegion('Unknown legacy region');
    await q.query('UPDATE config_option SET "regionId"=$1 WHERE id=1', [
      legacy.id,
    ]);
    await q.query('UPDATE config_option SET "regionId"=$1 WHERE id=3', [
      unknown.id,
    ]);
    await fixedRegions.up(q);
    await fixedRegions.up(q);
    expect((await service.findAll()).find((row) => row.id === 1)).toMatchObject(
      { value: 'Home', region: { name: 'Чуйская область' } },
    );
    expect((await service.findAll()).find((row) => row.id === 3)).toMatchObject(
      { value: 'Host', regionId: null },
    );
    expect(await service.findRegions()).toHaveLength(7);
    expect(
      await q.query('SELECT "pssiName","secondedTo" FROM account'),
    ).toEqual([{ pssiName: 'Home', secondedTo: 'External legacy name' }]);
  });

  it('persists trimmed subdivision contacts and rejects them on a position', async () => {
    const result = await service.update(1, {
      postalIndex: ' 720000 ',
      email: ' pssi@example.com ',
      address: ' Адрес ',
    });
    expect(result).toMatchObject({
      id: 1,
      postalIndex: '720000',
      email: 'pssi@example.com',
      address: 'Адрес',
    });
    expect((await service.findAll()).find((row) => row.id === 1)).toMatchObject(
      {
        id: 1,
        postalIndex: '720000',
        email: 'pssi@example.com',
        address: 'Адрес',
      },
    );
    await service.update(1, { email: null, address: ' ' });
    expect((await service.findAll()).find((row) => row.id === 1)).toMatchObject(
      { email: null, address: null },
    );
    await expect(
      service.update(2, { email: 'position@example.com' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('preserves a concurrent region and contact change during a name-only update', async () => {
    const region = await addRegion();
    await Promise.all([
      service.update(1, { regionId: region.id, postalIndex: '720000' }),
      service.update(1, { value: 'Renamed PSSI' }),
    ]);
    expect((await service.findAll()).find((row) => row.id === 1)).toMatchObject(
      { value: 'Renamed PSSI', regionId: region.id, postalIndex: '720000' },
    );
    // Снимки названия в карточках и местах идут за справочником.
    expect(await q.query('SELECT "pssiName" FROM account')).toEqual([
      { pssiName: 'Renamed PSSI' },
    ]);
    expect(await q.query('SELECT "pssiName" FROM org_position')).toEqual([
      { pssiName: 'Renamed PSSI' },
    ]);
  });

  it('rolls back and reapplies the contact schema while preserving PSSI records', async () => {
    const region = await addRegion();
    await service.create({
      category: 'subdivision',
      value: 'New PSSI',
      regionId: region.id,
      address: 'Address',
    });
    const before = (await q.query(
      'SELECT id,category,value,"createdAt" FROM config_option ORDER BY id',
    )) as unknown[];
    await details.down(q);
    await hierarchy.down(q);
    expect(await q.query('SELECT * FROM config_option ORDER BY id')).toEqual(
      before,
    );
    await hierarchy.up(q);
    await details.up(q);
    expect(
      await q.query(
        'SELECT id,category,value,"createdAt" FROM config_option ORDER BY id',
      ),
    ).toEqual(before);
  });
});
