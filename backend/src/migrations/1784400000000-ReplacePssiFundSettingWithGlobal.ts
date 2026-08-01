import { MigrationInterface, QueryRunner } from 'typeorm';

// Сбор перевели на одну сумму и один QR для всех — настройки по подразделениям
// больше не нужны. Старая таблица удаляется целиком: перенести из неё нечего,
// потому что «какое из подразделений считать общим» — вопрос без ответа, а
// подставить произвольное значило бы завести оплату по случайным реквизитам.
export class ReplacePssiFundSettingWithGlobal1784400000000 implements MigrationInterface {
  name = 'ReplacePssiFundSettingWithGlobal1784400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "pssi_fund_setting"`);
    await queryRunner.query(`
      CREATE TABLE "fund_setting" (
        "id" integer NOT NULL,
        "amount" integer NOT NULL,
        "qr" bytea,
        "qrMime" character varying,
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_fund_setting" PRIMARY KEY ("id")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "fund_setting"`);
    await queryRunner.query(`
      CREATE TABLE "pssi_fund_setting" (
        "pssiName" character varying NOT NULL,
        "amount" integer NOT NULL,
        "qr" bytea,
        "qrMime" character varying,
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_pssi_fund_setting" PRIMARY KEY ("pssiName")
      )
    `);
  }
}
