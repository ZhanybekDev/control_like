import { MigrationInterface, QueryRunner } from 'typeorm';

// Настройки сбора на дни рождения по подразделениям: сумма взноса и QR для
// оплаты. Ключ — название ПССИ строкой, как оно хранится в account."pssiName"
// (config_option — picklist, а не foreign key, поэтому связи по id нет).
export class CreatePssiFundSetting1784200000000 implements MigrationInterface {
  name = 'CreatePssiFundSetting1784200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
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

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "pssi_fund_setting"`);
  }
}
