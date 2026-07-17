import { MigrationInterface, QueryRunner } from 'typeorm';

// Placeholder for accounts that predate the phone field. It is a valid
// +996XXXXXXXXX shape so the NOT NULL constraint holds, but it is obviously
// a stub to be corrected via the UI.
const PLACEHOLDER_PHONE = '+996000000000';

export class AddAccountPhone1781286642000 implements MigrationInterface {
  name = 'AddAccountPhone1781286642000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Add nullable first so existing rows survive, backfill, then enforce NOT NULL.
    await queryRunner.query(
      `ALTER TABLE "account" ADD "phone" character varying`,
    );
    await queryRunner.query(
      `UPDATE "account" SET "phone" = $1 WHERE "phone" IS NULL`,
      [PLACEHOLDER_PHONE],
    );
    await queryRunner.query(
      `ALTER TABLE "account" ALTER COLUMN "phone" SET NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "account" DROP COLUMN "phone"`);
  }
}
