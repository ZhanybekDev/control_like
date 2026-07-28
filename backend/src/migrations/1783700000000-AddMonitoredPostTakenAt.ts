import { MigrationInterface, QueryRunner } from 'typeorm';

// Stores each monitored post's Instagram publish time (`taken_at`) so the list
// can be ordered newest-first like Instagram itself. Nullable: existing rows
// keep null until a refresh/re-sync backfills the value.
export class AddMonitoredPostTakenAt1783700000000 implements MigrationInterface {
  name = 'AddMonitoredPostTakenAt1783700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "monitored_post" ADD "takenAt" TIMESTAMP`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "monitored_post" DROP COLUMN "takenAt"`,
    );
  }
}
