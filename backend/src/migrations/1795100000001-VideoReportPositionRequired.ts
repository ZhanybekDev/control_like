import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Геопозиция выезда обязательна: видео без координат больше не принимается
 * (422 `POSITION_REQUIRED`), и у каждой строки `video_report` есть широта,
 * долгота и точность — по ним выезд встаёт на карту.
 *
 * Строки без координат ничем не заполняются: выдуманная точка на карте хуже
 * отказа. Если такие есть, миграция останавливается и называет их число —
 * решать, что с ними делать, человеку.
 */
export class VideoReportPositionRequired1795100000001 implements MigrationInterface {
  name = 'VideoReportPositionRequired1795100000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const [{ missing }] = (await queryRunner.query(`
      SELECT count(*)::int AS "missing" FROM "video_report"
      WHERE "latitude" IS NULL OR "longitude" IS NULL OR "accuracyM" IS NULL
    `)) as { missing: number }[];
    if (missing > 0) {
      throw new Error(
        `В video_report ${missing} строк без координат — NOT NULL не поставить. Координаты не подставляются: разберите эти строки вручную.`,
      );
    }

    await queryRunner.query(`
      ALTER TABLE "video_report"
        ALTER COLUMN "latitude" SET NOT NULL,
        ALTER COLUMN "longitude" SET NOT NULL,
        ALTER COLUMN "accuracyM" SET NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "video_report"
        ALTER COLUMN "latitude" DROP NOT NULL,
        ALTER COLUMN "longitude" DROP NOT NULL,
        ALTER COLUMN "accuracyM" DROP NOT NULL
    `);
  }
}
