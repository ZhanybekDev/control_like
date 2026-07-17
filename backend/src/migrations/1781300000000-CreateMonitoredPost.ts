import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateMonitoredPost1781300000000 implements MigrationInterface {
  name = 'CreateMonitoredPost1781300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "monitored_post" (
        "id" SERIAL NOT NULL,
        "shortcode" character varying NOT NULL,
        "mediaId" character varying NOT NULL,
        "postUrl" character varying NOT NULL,
        "caption" text,
        "thumbnail" bytea,
        "thumbnailMime" character varying,
        "totalLikes" integer NOT NULL DEFAULT 0,
        "likersFetched" integer NOT NULL DEFAULT 0,
        "likers" jsonb NOT NULL DEFAULT '[]',
        "lastCheckedAt" TIMESTAMP,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_monitored_post_shortcode" UNIQUE ("shortcode"),
        CONSTRAINT "PK_monitored_post" PRIMARY KEY ("id")
      )`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "monitored_post"`);
  }
}
