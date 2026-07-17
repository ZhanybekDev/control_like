import { MigrationInterface, QueryRunner } from 'typeorm';

// Adds the unit name ("Название ПССИ"), personal ID number ("ПИН") and year of
// birth to accounts. The NOT NULL default backfills every existing row's
// pssiName to the central office; pin and birthDate stay null for legacy rows.
export class AddAccountPssiPinBirthDate1782300000000 implements MigrationInterface {
  name = 'AddAccountPssiPinBirthDate1782300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account" ADD "pssiName" character varying NOT NULL DEFAULT 'Центральный аппарат'`,
    );
    await queryRunner.query(
      `ALTER TABLE "account" ADD "pin" character varying`,
    );
    await queryRunner.query(
      `ALTER TABLE "account" ADD "birthDate" character varying`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "account" DROP COLUMN "birthDate"`);
    await queryRunner.query(`ALTER TABLE "account" DROP COLUMN "pin"`);
    await queryRunner.query(`ALTER TABLE "account" DROP COLUMN "pssiName"`);
  }
}
