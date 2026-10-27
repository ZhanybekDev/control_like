import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSubdivisionDetails1793140000000
  implements MigrationInterface
{
  name = 'AddSubdivisionDetails1793140000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE config_option
      ADD "postalIndex" varchar,
      ADD email varchar,
      ADD address varchar`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE config_option
      DROP COLUMN address,
      DROP COLUMN email,
      DROP COLUMN "postalIndex"`);
  }
}
