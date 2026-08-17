import { MigrationInterface, QueryRunner } from 'typeorm';

// График смен на подразделение: начало и конец дня, часы автозакрытия, координаты офиса.
//
// До этого значения были одни на всю систему (переменные окружения), и для организации
// с ПССИ в разных городах это означало сравнение всех с одной точкой на карте и одним
// временем начала дня.
//
// Ключ — название подразделения (`account.pssiName`), не внешний ключ: подразделения —
// это picklist в `config_option`, и переименование не должно каскадом ломать графики.
// Подразделение без строки работает по общим значениям по умолчанию.
export class CreateShiftSchedule1784900000000 implements MigrationInterface {
  name = 'CreateShiftSchedule1784900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "shift_schedule" (
        "id"             SERIAL PRIMARY KEY,
        "subdivision"    VARCHAR NOT NULL,
        "workdayStart"   VARCHAR NOT NULL,
        "workdayEnd"     VARCHAR NOT NULL,
        "autoCloseHours" INTEGER NOT NULL,
        "officeLat"      DOUBLE PRECISION,
        "officeLon"      DOUBLE PRECISION,
        "officeRadiusM"  INTEGER,
        "createdAt"      TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt"      TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "shift_schedule_subdivision_key" UNIQUE ("subdivision")
      )
    `);

    // Существующим подразделениям — строки с текущими общими значениями, чтобы
    // поведение не изменилось в момент выкатки, а редактирование началось с того, что
    // уже действует. Берём список из фактических значений у сотрудников: именно они
    // определяют, для кого график вообще нужен.
    await queryRunner.query(`
      INSERT INTO "shift_schedule" ("subdivision", "workdayStart", "workdayEnd", "autoCloseHours")
      SELECT DISTINCT a."pssiName", '09:00', '18:30', 14
      FROM "account" a
      WHERE a."pssiName" IS NOT NULL AND a."pssiName" <> ''
      ON CONFLICT ("subdivision") DO NOTHING
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "shift_schedule"`);
  }
}
