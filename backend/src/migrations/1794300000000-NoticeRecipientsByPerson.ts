import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Получатели обязательного уведомления — не только по должностям, но и
 * поимённо: `accountIds` (карточки сотрудников). Должности становятся
 * необязательными (пустой массив по умолчанию) — достаточно одного из двух.
 *
 * `IF NOT EXISTS`: прод опережает main по схеме, миграция не должна падать,
 * если колонка уже есть.
 */
export class NoticeRecipientsByPerson1794300000000 implements MigrationInterface {
  name = 'NoticeRecipientsByPerson1794300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "mandatory_notice" ADD COLUMN IF NOT EXISTS "accountIds" integer[] NOT NULL DEFAULT '{}'`,
    );
    await queryRunner.query(
      `ALTER TABLE "mandatory_notice" ALTER COLUMN "positions" SET DEFAULT '{}'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "mandatory_notice" ALTER COLUMN "positions" DROP DEFAULT`,
    );
    await queryRunner.query(
      `ALTER TABLE "mandatory_notice" DROP COLUMN IF EXISTS "accountIds"`,
    );
  }
}
