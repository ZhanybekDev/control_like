import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Разовая очистка оргструктуры по просьбе владельца (2026-11-12): он строит
 * её заново сам, с нуля, через «Оргструктура → Добавить блок».
 *
 * Уходят все блоки (`org_unit`) и ручные закрепления людей (`account.orgUnitId`).
 * Сотрудники, их должности, справочник должностей, роли — не трогаются.
 *
 * Связь блока с родителем — RESTRICT, поэтому сначала она обнуляется, потом
 * удаляются все блоки. Таблицы может не быть (прод опережает main) — тогда
 * миграция ничего не делает.
 *
 * `down` пуст: удалённые блоки не восстановить — только из резервной копии.
 */
export class ClearOrgStructure1794250000000 implements MigrationInterface {
  name = 'ClearOrgStructure1794250000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const [{ exists }] = (await queryRunner.query(
      `SELECT to_regclass('org_unit') IS NOT NULL AS "exists"`,
    )) as { exists: boolean }[];
    if (!exists) return;
    await queryRunner.query(
      `UPDATE "account" SET "orgUnitId" = NULL WHERE "orgUnitId" IS NOT NULL`,
    );
    await queryRunner.query(`UPDATE "org_unit" SET "parentId" = NULL`);
    await queryRunner.query(`DELETE FROM "org_unit"`);
  }

  public async down(): Promise<void> {
    // Необратимо: удалённые блоки восстанавливаются только из резервной копии.
  }
}
