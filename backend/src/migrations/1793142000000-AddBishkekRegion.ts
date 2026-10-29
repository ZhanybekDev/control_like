import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBishkekRegion1793142000000 implements MigrationInterface {
  name = 'AddBishkekRegion1793142000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`INSERT INTO subdivision_region(name)
      VALUES ('Бишкек')
      ON CONFLICT (name) DO NOTHING`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`UPDATE config_option SET "regionId" = NULL
      WHERE "regionId" = (SELECT id FROM subdivision_region WHERE name = 'Бишкек')`);
    await q.query(`DELETE FROM subdivision_region WHERE name = 'Бишкек'`);
  }
}
