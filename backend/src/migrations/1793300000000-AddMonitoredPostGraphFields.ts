import { MigrationInterface, QueryRunner } from 'typeorm';

// Посты и комментарии теперь приходят из официального Instagram API.
// `igMediaId` — ID публикации в Graph (не совпадает с приватным pk в `mediaId`),
// уникален, как и shortcode. `commentsCheckedAt` — время последнего снимка
// комментариев: он обновляется по расписанию отдельно от лайков, поэтому
// `lastCheckedAt` больше не говорит, проверялись ли комментарии. Старые строки
// наследуют его из `lastCheckedAt` — до сих пор снимок комментариев писался
// именно при проверке лайков.
export class AddMonitoredPostGraphFields1793300000000 implements MigrationInterface {
  name = 'AddMonitoredPostGraphFields1793300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "monitored_post" ADD "igMediaId" character varying`,
    );
    await queryRunner.query(
      `ALTER TABLE "monitored_post" ADD "commentsCheckedAt" TIMESTAMP`,
    );
    await queryRunner.query(
      `ALTER TABLE "monitored_post" ADD CONSTRAINT "UQ_monitored_post_igMediaId" UNIQUE ("igMediaId")`,
    );
    await queryRunner.query(
      `UPDATE "monitored_post" SET "commentsCheckedAt" = "lastCheckedAt"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "monitored_post" DROP CONSTRAINT "UQ_monitored_post_igMediaId"`,
    );
    await queryRunner.query(
      `ALTER TABLE "monitored_post" DROP COLUMN "commentsCheckedAt"`,
    );
    await queryRunner.query(
      `ALTER TABLE "monitored_post" DROP COLUMN "igMediaId"`,
    );
  }
}
