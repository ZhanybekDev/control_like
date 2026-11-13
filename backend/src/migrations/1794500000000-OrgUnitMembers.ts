import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Состав блока оргструктуры: кроме должностей — подразделения целиком
 * (`org_unit.subdivisions`) и люди поимённо (`org_unit_member`). Человек
 * может стоять в нескольких блоках, поэтому одно поле `account.orgUnitId`
 * заменено таблицей: прежние закрепления переносятся в неё, поле удаляется.
 *
 * `IF [NOT] EXISTS` и проверки колонок — прод опережает main по схеме.
 */
export class OrgUnitMembers1794500000000 implements MigrationInterface {
  name = 'OrgUnitMembers1794500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "org_unit" ADD COLUMN IF NOT EXISTS "subdivisions" character varying[] NOT NULL DEFAULT '{}'`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "org_unit_member" (
        "unitId" integer NOT NULL,
        "accountId" integer NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_org_unit_member" PRIMARY KEY ("unitId", "accountId"),
        CONSTRAINT "FK_org_unit_member_unit" FOREIGN KEY ("unitId")
          REFERENCES "org_unit"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_org_unit_member_account" FOREIGN KEY ("accountId")
          REFERENCES "account"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_org_unit_member_account" ON "org_unit_member" ("accountId")`,
    );
    const [{ exists }] = (await queryRunner.query(`
      SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'account'
          AND column_name = 'orgUnitId'
      ) AS "exists"
    `)) as { exists: boolean }[];
    if (exists) {
      await queryRunner.query(`
        INSERT INTO "org_unit_member" ("unitId", "accountId")
        SELECT "orgUnitId", "id" FROM "account" WHERE "orgUnitId" IS NOT NULL
        ON CONFLICT DO NOTHING
      `);
      await queryRunner.query(`ALTER TABLE "account" DROP COLUMN "orgUnitId"`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account" ADD COLUMN IF NOT EXISTS "orgUnitId" integer`,
    );
    await queryRunner.query(`
      UPDATE "account" a SET "orgUnitId" = m."unitId"
      FROM (SELECT "accountId", min("unitId") AS "unitId" FROM "org_unit_member" GROUP BY "accountId") m
      WHERE m."accountId" = a."id"
    `);
    await queryRunner.query(`
      ALTER TABLE "account" ADD CONSTRAINT "FK_account_org_unit"
        FOREIGN KEY ("orgUnitId") REFERENCES "org_unit"("id") ON DELETE SET NULL
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_account_org_unit" ON "account" ("orgUnitId")`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "org_unit_member"`);
    await queryRunner.query(
      `ALTER TABLE "org_unit" DROP COLUMN IF EXISTS "subdivisions"`,
    );
  }
}
