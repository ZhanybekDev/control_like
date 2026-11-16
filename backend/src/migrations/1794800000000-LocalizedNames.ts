import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Названия справочников на двух языках. Само значение (`value` / `name`)
 * остаётся ключом — его хранят карточки сотрудников, блоки и рассылки, — а
 * `labelRu` / `labelKy` дают перевод для показа на выбранном языке сайта.
 * `NULL` — перевода нет, показывается исходное значение.
 *
 * Подразделения и должности в справочнике заведены в основном по-кыргызски,
 * области и блоки оргструктуры — по-русски, поэтому колонки обе.
 *
 * `IF [NOT] EXISTS` — прод опережает main по схеме.
 */
export class LocalizedNames1794800000000 implements MigrationInterface {
  name = 'LocalizedNames1794800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['config_option', 'subdivision_region', 'org_unit']) {
      await queryRunner.query(
        `ALTER TABLE IF EXISTS "${table}" ADD COLUMN IF NOT EXISTS "labelRu" varchar(255)`,
      );
      await queryRunner.query(
        `ALTER TABLE IF EXISTS "${table}" ADD COLUMN IF NOT EXISTS "labelKy" varchar(255)`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['config_option', 'subdivision_region', 'org_unit']) {
      await queryRunner.query(
        `ALTER TABLE IF EXISTS "${table}" DROP COLUMN IF EXISTS "labelKy"`,
      );
      await queryRunner.query(
        `ALTER TABLE IF EXISTS "${table}" DROP COLUMN IF EXISTS "labelRu"`,
      );
    }
  }
}
