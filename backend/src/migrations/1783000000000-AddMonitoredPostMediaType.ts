import { MigrationInterface, QueryRunner } from 'typeorm';

// Distinguishes reels from regular posts so the monitoring UI can split them
// into «Посты» and «Reels» tabs. Existing rows default to 'post'; any whose URL
// is a reel link are backfilled to 'reel'.
export class AddMonitoredPostMediaType1783000000000 implements MigrationInterface {
  name = 'AddMonitoredPostMediaType1783000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "monitored_post" ADD "mediaType" character varying NOT NULL DEFAULT 'post'`,
    );
    await queryRunner.query(
      `UPDATE "monitored_post" SET "mediaType" = 'reel' WHERE "postUrl" ~ '/reels?/'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "monitored_post" DROP COLUMN "mediaType"`,
    );
  }
}
