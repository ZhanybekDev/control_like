import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * На проде (и в его локальной копии) у `account` есть `subdivisionId NOT NULL`
 * со ссылкой на справочник подразделений — из миграций невлитой ветки
 * `codex/accounts-directory-redesign`. Код main это поле не знает и не
 * заполняет, поэтому «Добавить пользователя» на проде падал с 500.
 *
 * Триггер держит `subdivisionId` в согласии с `pssiName`: при создании
 * сотрудника и при смене подразделения id берётся из «Конфигурации →
 * Подразделение». Нет такого значения в справочнике — поле не трогается.
 *
 * Где колонки нет (свежая база CI), миграция ничего не делает.
 */
export class SyncAccountSubdivisionId1794700000000 implements MigrationInterface {
  name = 'SyncAccountSubdivisionId1794700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const [{ exists }] = (await queryRunner.query(`
      SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'account'
          AND column_name = 'subdivisionId'
      ) AS "exists"
    `)) as { exists: boolean }[];
    if (!exists) return;

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION account_sync_subdivision_id() RETURNS trigger AS $$
      DECLARE
        found integer;
      BEGIN
        SELECT co."id" INTO found FROM "config_option" co
        WHERE co."category" = 'subdivision' AND co."value" = NEW."pssiName"
        ORDER BY co."id" LIMIT 1;
        IF found IS NOT NULL THEN
          NEW."subdivisionId" := found;
        END IF;
        RETURN NEW;
      END
      $$ LANGUAGE plpgsql
    `);
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS "TRG_account_sync_subdivision_id" ON "account"`,
    );
    await queryRunner.query(`
      CREATE TRIGGER "TRG_account_sync_subdivision_id"
      BEFORE INSERT OR UPDATE OF "pssiName" ON "account"
      FOR EACH ROW EXECUTE FUNCTION account_sync_subdivision_id()
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const [{ exists }] = (await queryRunner.query(
      `SELECT to_regclass('account') IS NOT NULL AS "exists"`,
    )) as { exists: boolean }[];
    if (exists) {
      await queryRunner.query(
        `DROP TRIGGER IF EXISTS "TRG_account_sync_subdivision_id" ON "account"`,
      );
    }
    await queryRunner.query(
      `DROP FUNCTION IF EXISTS account_sync_subdivision_id()`,
    );
  }
}
