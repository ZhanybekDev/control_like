import { MigrationInterface, QueryRunner } from 'typeorm';

export class RequireSubdivisionRegion1793143000000
  implements MigrationInterface
{
  name = 'RequireSubdivisionRegion1793143000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`UPDATE config_option
      SET "regionId" = (SELECT id FROM subdivision_region WHERE name = 'Бишкек')
      WHERE category = 'subdivision' AND "regionId" IS NULL`);
    await q.query(
      `ALTER TABLE config_option DROP CONSTRAINT "CHK_config_option_region"`,
    );
    await q.query(`ALTER TABLE config_option
      ADD CONSTRAINT "CHK_config_option_region" CHECK (
        (category = 'subdivision' AND "regionId" IS NOT NULL)
        OR (category <> 'subdivision' AND "regionId" IS NULL)
      )`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE config_option DROP CONSTRAINT "CHK_config_option_region"`,
    );
    await q.query(`ALTER TABLE config_option
      ADD CONSTRAINT "CHK_config_option_region" CHECK (
        "regionId" IS NULL OR category = 'subdivision'
      )`);
  }
}
