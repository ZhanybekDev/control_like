import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Свои рассылки: то, что администратор написал сам.
 *
 * Время отправки — `timestamptz`, в отличие от наивных `timestamp` остальной
 * схемы: «19:00 по Бишкеку» обязано означать один и тот же момент независимо от
 * того, где стоит браузер автора.
 *
 * Индекс по `(status, scheduledAt)` — рабочий инструмент минутного крона: он
 * спрашивает «что наступило и всё ещё ждёт» шестьдесят раз в час.
 *
 * Автор — `SET NULL`: отправленная рассылка остаётся историей и после того, как
 * логин автора удалили.
 */
export class CreateCustomMailing1786200000000 implements MigrationInterface {
  name = 'CreateCustomMailing1786200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "custom_mailing" (
        "id" SERIAL NOT NULL,
        "title" character varying NOT NULL,
        "body" text NOT NULL,
        "audienceKind" character varying NOT NULL,
        "roleCodes" text array NOT NULL DEFAULT '{}',
        "subdivisions" text array NOT NULL DEFAULT '{}',
        "status" character varying NOT NULL DEFAULT 'draft',
        "scheduledAt" TIMESTAMP WITH TIME ZONE,
        "sentAt" TIMESTAMP WITH TIME ZONE,
        "audienceCount" integer NOT NULL DEFAULT 0,
        "reachableCount" integer NOT NULL DEFAULT 0,
        "sentCount" integer NOT NULL DEFAULT 0,
        "failedCount" integer NOT NULL DEFAULT 0,
        "createdById" integer,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_custom_mailing" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      ALTER TABLE "custom_mailing"
      ADD CONSTRAINT "FK_custom_mailing_created_by"
      FOREIGN KEY ("createdById") REFERENCES "user"("id")
      ON DELETE SET NULL ON UPDATE NO ACTION
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_custom_mailing_due" ON "custom_mailing" ("status", "scheduledAt")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_custom_mailing_due"`);
    await queryRunner.query(
      `ALTER TABLE "custom_mailing" DROP CONSTRAINT "FK_custom_mailing_created_by"`,
    );
    await queryRunner.query(`DROP TABLE "custom_mailing"`);
  }
}
