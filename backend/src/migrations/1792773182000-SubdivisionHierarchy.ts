import { MigrationInterface, QueryRunner } from 'typeorm';

export class SubdivisionHierarchy1792773182000 implements MigrationInterface {
  name = 'SubdivisionHierarchy1792773182000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE subdivision_region (
      id SERIAL PRIMARY KEY, name varchar NOT NULL,
      "createdAt" timestamp NOT NULL DEFAULT now(),
      CONSTRAINT "UQ_subdivision_region_name" UNIQUE(name)
    )`);
    await q.query(`ALTER TABLE config_option ADD "regionId" integer,
      ADD CONSTRAINT "FK_config_option_region" FOREIGN KEY ("regionId")
        REFERENCES subdivision_region(id) ON DELETE RESTRICT,
      ADD CONSTRAINT "CHK_config_option_region" CHECK (
        "regionId" IS NULL OR category = 'subdivision'
      )`);
    await q.query(
      `CREATE INDEX "IDX_config_option_region" ON config_option("regionId")`,
    );
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE config_option DROP COLUMN "regionId"`);
    await q.query(`DROP TABLE subdivision_region`);
  }
}
