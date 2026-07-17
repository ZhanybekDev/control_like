import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMonitoredPostCommentCount1781400000000 implements MigrationInterface {
  name = 'AddMonitoredPostCommentCount1781400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "monitored_post" ADD "commentCount" integer NOT NULL DEFAULT 0`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "monitored_post" DROP COLUMN "commentCount"`,
    );
  }
}
