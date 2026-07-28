import { MigrationInterface, QueryRunner } from 'typeorm';

// One-time normalization requested by the client: set EVERY account's position
// («Должность») to «Сотрудник» (a seeded option). This overwrites any existing
// value. Irreversible — the previous per-account positions are not preserved, so
// `down` is intentionally a no-op.
export class SetAllPositionsToEmployee1784000000000 implements MigrationInterface {
  name = 'SetAllPositionsToEmployee1784000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`UPDATE "account" SET "position" = 'Сотрудник'`);
  }

  public async down(): Promise<void> {
    // Irreversible: original positions were overwritten and are not recoverable.
  }
}
