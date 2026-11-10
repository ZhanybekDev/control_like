import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * «Виральные видео» (сбор Reels по хештегу) убраны со страницы «Мониторинг»
 * вместе с модулем `scraper`: таблицы задач и собранных роликов больше никто не
 * читает и не пишет.
 *
 * `down` воссоздаёт пустые таблицы в схеме `CreateScraperTables1783300000000`,
 * чтобы откат кода не упал на отсутствующих таблицах. Собранные ролики не
 * восстанавливаются — только из дампа.
 */
export class DropScraperTables1793600000000 implements MigrationInterface {
  name = 'DropScraperTables1793600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "scraped_video"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "scrape_task"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "scrape_task" (
        "id" SERIAL NOT NULL,
        "hotWord" character varying NOT NULL,
        "status" character varying NOT NULL DEFAULT 'pending',
        "totalVideos" integer NOT NULL DEFAULT 0,
        "processedVideos" integer NOT NULL DEFAULT 0,
        "progress" integer NOT NULL DEFAULT 0,
        "platform" character varying NOT NULL DEFAULT 'instagram',
        "error" character varying,
        "lastRunAt" TIMESTAMP,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_scrape_task" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "scraped_video" (
        "id" SERIAL NOT NULL,
        "taskId" integer NOT NULL,
        "videoId" character varying NOT NULL,
        "shortcode" character varying,
        "previewUrl" character varying,
        "author" character varying NOT NULL,
        "description" text NOT NULL DEFAULT '',
        "url" character varying,
        "publishedAt" TIMESTAMP,
        "views" bigint NOT NULL DEFAULT 0,
        "likes" bigint NOT NULL DEFAULT 0,
        "comments" bigint NOT NULL DEFAULT 0,
        "viralScore" integer NOT NULL DEFAULT 0,
        "isViral" boolean NOT NULL DEFAULT false,
        "isAd" boolean NOT NULL DEFAULT false,
        "isKyrgyzstan" boolean NOT NULL DEFAULT false,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_scraped_video" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_scraped_video_task_video" UNIQUE ("taskId", "videoId")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_scraped_video_taskId" ON "scraped_video" ("taskId")`,
    );
  }
}
