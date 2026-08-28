import { MigrationInterface, QueryRunner } from 'typeorm';

/** Ключ отметки «утренний вопрос про КПД за этот день уже задан». */
const KPD_ASKED_KEY = 'attendance_followup_last_asked_on';

/**
 * Время отправки системных писем.
 *
 * Таблица создаётся пустой: пока администратор ничего не менял, письма уходят в
 * те же часы, что и раньше — они лежат в каталоге кода.
 *
 * Вторым запросом ставится отметка «утренний вопрос про КПД сегодня уже задан».
 * Она новая, и без неё выкат в любое время после девяти утра означал бы, что
 * вопрос уйдёт сотрудникам ВТОРОЙ раз за день: утром его уже задал прежний
 * крон, а новый поминутный тик увидел бы «время наступило, отметки нет». У трёх
 * остальных рассылок отметки за сегодня уже стоят, их выкат не задевает.
 *
 * Дата берётся в зоне приложения, а не в UTC: Бишкек это UTC+6, и первые шесть
 * часов суток отметка ушла бы во вчерашний день.
 */
export class CreateMailingSchedule1786400000000 implements MigrationInterface {
  name = 'CreateMailingSchedule1786400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "mailing_schedule" (
        "mailing" character varying NOT NULL,
        "sendAt" character varying NOT NULL,
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_mailing_schedule" PRIMARY KEY ("mailing")
      )
    `);
    await queryRunner.query(
      `
      INSERT INTO "app_setting" ("key", "value")
      VALUES ($1, to_char(now() AT TIME ZONE 'Asia/Bishkek', 'YYYY-MM-DD'))
      ON CONFLICT ("key") DO NOTHING
      `,
      [KPD_ASKED_KEY],
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM "app_setting" WHERE "key" = $1`, [
      KPD_ASKED_KEY,
    ]);
    await queryRunner.query(`DROP TABLE "mailing_schedule"`);
  }
}
