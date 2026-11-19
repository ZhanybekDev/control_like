import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Правки старшего к сверке состава ПССИ. Когда он скачивает исправленный
 * список, правки в JSON (кого вычеркнул, кого добавил, чьи командировки
 * поправил) уходят в хранилище (MinIO), а здесь — где они лежат. Хранятся
 * все скачивания: админ берёт последнее.
 */
export class NoticeRosterChanges1794900000001 implements MigrationInterface {
  name = 'NoticeRosterChanges1794900000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "mandatory_notice_roster_changes" (
        "id" SERIAL PRIMARY KEY,
        "noticeId" integer NOT NULL
          REFERENCES "mandatory_notice"("id") ON DELETE CASCADE,
        "accountId" integer NOT NULL
          REFERENCES "account"("id") ON DELETE CASCADE,
        "objectKey" varchar NOT NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_mandatory_notice_roster_changes_notice_account" ON "mandatory_notice_roster_changes" ("noticeId", "accountId", "createdAt")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "mandatory_notice_roster_changes"`,
    );
  }
}
