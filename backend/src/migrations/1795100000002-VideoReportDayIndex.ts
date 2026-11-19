import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Карта выездов и список руководства фильтруют по дню без сотрудника: до двух
 * тысяч видео в день, и без индекса каждый запрос читал бы всю таблицу.
 * Индекс `(accountId, workDate)` здесь не помогает — день в нём второй.
 */
export class VideoReportDayIndex1795100000002 implements MigrationInterface {
  name = 'VideoReportDayIndex1795100000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE INDEX "IDX_video_report_day" ON "video_report" ("workDate")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_video_report_day"`);
  }
}
