import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Функциональные обязанности блока оргструктуры — свободный текст, который
 * показывается при нажатии на блок вместе с его людьми. `NULL` — не заданы.
 *
 * `IF [NOT] EXISTS` — прод опережает main по схеме.
 */
export class OrgUnitDuties1794600000000 implements MigrationInterface {
  name = 'OrgUnitDuties1794600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "org_unit" ADD COLUMN IF NOT EXISTS "duties" text`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "org_unit" DROP COLUMN IF EXISTS "duties"`,
    );
  }
}
