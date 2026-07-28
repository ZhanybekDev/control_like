import { MigrationInterface, QueryRunner } from 'typeorm';

// Editable option lists for the «Подразделение» (subdivision) and «Должность»
// (position) form fields. Seeded minimally so registration — which requires both
// fields — keeps working out of the box; admins add the rest on the
// Configuration page.
export class CreateConfigOption1783800000000 implements MigrationInterface {
  name = 'CreateConfigOption1783800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "config_option" (
        "id" SERIAL NOT NULL,
        "category" character varying NOT NULL,
        "value" character varying NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_config_option" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_config_option_category_value" UNIQUE ("category", "value")
      )
    `);

    // 'Центральный аппарат' is the historical default subdivision; 'Сотрудник' is
    // a neutral placeholder position so the required field has something to pick.
    await queryRunner.query(`
      INSERT INTO "config_option" ("category", "value") VALUES
        ('subdivision', 'Центральный аппарат'),
        ('position', 'Сотрудник')
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "config_option"`);
  }
}
