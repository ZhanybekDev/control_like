import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMonitoredPostComments1781900000000 implements MigrationInterface {
  name = 'AddMonitoredPostComments1781900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "monitored_post" ADD "comments" jsonb NOT NULL DEFAULT '[]'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "monitored_post" DROP COLUMN "comments"`,
    );
  }
}
