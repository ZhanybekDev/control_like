import { MigrationInterface, QueryRunner } from 'typeorm';

// Enforces that a PIN identifies at most one account (PIN login relies on a
// single match). NULL pins are allowed to repeat — Postgres treats NULLs as
// distinct in a UNIQUE constraint — so accounts without a PIN are unaffected.
export class AddAccountPinUnique1784100000000 implements MigrationInterface {
  name = 'AddAccountPinUnique1784100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account" ADD CONSTRAINT "UQ_account_pin" UNIQUE ("pin")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account" DROP CONSTRAINT "UQ_account_pin"`,
    );
  }
}
