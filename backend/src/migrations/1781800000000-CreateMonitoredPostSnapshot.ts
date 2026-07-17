import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateMonitoredPostSnapshot1781800000000 implements MigrationInterface {
  name = 'CreateMonitoredPostSnapshot1781800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "monitored_post_snapshot" (
        "id" SERIAL NOT NULL,
        "monitoredPostId" integer NOT NULL,
        "totalLikes" integer NOT NULL,
        "commentCount" integer NOT NULL,
        "capturedAt" TIMESTAMP NOT NULL,
        CONSTRAINT "PK_monitored_post_snapshot" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_monitored_post_snapshot_post" ON "monitored_post_snapshot" ("monitoredPostId")`,
    );
    await queryRunner.query(
      `ALTER TABLE "monitored_post_snapshot" ADD CONSTRAINT "FK_monitored_post_snapshot_post" FOREIGN KEY ("monitoredPostId") REFERENCES "monitored_post"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    // Seed one baseline point per existing post so its timeline isn't empty.
    await queryRunner.query(
      `INSERT INTO "monitored_post_snapshot" ("monitoredPostId", "totalLikes", "commentCount", "capturedAt")
       SELECT "id", "totalLikes", "commentCount", COALESCE("lastCheckedAt", "createdAt")
       FROM "monitored_post"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "monitored_post_snapshot" DROP CONSTRAINT "FK_monitored_post_snapshot_post"`,
    );
    await queryRunner.query(`DROP INDEX "IDX_monitored_post_snapshot_post"`);
    await queryRunner.query(`DROP TABLE "monitored_post_snapshot"`);
  }
}
