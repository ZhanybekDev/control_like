import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Карточки и места оргструктуры ссылаются на единый справочник подразделений.
 * Текстовые поля пока остаются как совместимый снимок для старых запросов.
 */
export class LinkSubdivisionsToConfig1793220000000 implements MigrationInterface {
  name = 'LinkSubdivisionsToConfig1793220000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      INSERT INTO config_option(category, value)
      SELECT 'subdivision', names.value
      FROM (
        SELECT DISTINCT "pssiName" AS value FROM account
        UNION
        SELECT DISTINCT "pssiName" AS value FROM org_position
      ) names
      WHERE names.value IS NOT NULL AND btrim(names.value) <> ''
      ON CONFLICT (category, value) DO NOTHING
    `);

    await q.query(`ALTER TABLE account ADD COLUMN "subdivisionId" integer`);
    await q.query(
      `ALTER TABLE org_position ADD COLUMN "subdivisionId" integer`,
    );

    await q.query(`
      UPDATE account a SET "subdivisionId" = c.id
      FROM config_option c
      WHERE c.category = 'subdivision' AND c.value = a."pssiName"
    `);
    await q.query(`
      UPDATE org_position p SET "subdivisionId" = c.id
      FROM config_option c
      WHERE c.category = 'subdivision' AND c.value = p."pssiName"
    `);

    await q.query(
      `ALTER TABLE account ALTER COLUMN "subdivisionId" SET NOT NULL`,
    );
    await q.query(
      `ALTER TABLE org_position ALTER COLUMN "subdivisionId" SET NOT NULL`,
    );
    await q.query(
      `CREATE INDEX "IDX_account_subdivision" ON account ("subdivisionId")`,
    );
    await q.query(
      `CREATE INDEX "IDX_org_position_subdivision" ON org_position ("subdivisionId")`,
    );
    await q.query(`
      ALTER TABLE account ADD CONSTRAINT "FK_account_subdivision"
      FOREIGN KEY ("subdivisionId") REFERENCES config_option(id)
      ON DELETE RESTRICT
    `);
    await q.query(`
      ALTER TABLE org_position ADD CONSTRAINT "FK_org_position_subdivision"
      FOREIGN KEY ("subdivisionId") REFERENCES config_option(id)
      ON DELETE RESTRICT
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE org_position DROP CONSTRAINT "FK_org_position_subdivision"`,
    );
    await q.query(
      `ALTER TABLE account DROP CONSTRAINT "FK_account_subdivision"`,
    );
    await q.query(`DROP INDEX "IDX_org_position_subdivision"`);
    await q.query(`DROP INDEX "IDX_account_subdivision"`);
    await q.query(`ALTER TABLE org_position DROP COLUMN "subdivisionId"`);
    await q.query(`ALTER TABLE account DROP COLUMN "subdivisionId"`);
  }
}
