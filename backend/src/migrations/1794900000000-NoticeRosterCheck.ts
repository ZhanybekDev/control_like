import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Обязательное уведомление со сверкой состава ПССИ.
 *
 * - `titleKy` / `bodyKy` — текст на кыргызском: показывается, когда сайт
 *   открыт на кыргызском; `NULL` — показывается русский.
 * - `pssiRoster` — в окне получателя список действующих сотрудников его ПССИ,
 *   вместо «Сделал» — ответ «Список верный» / «Есть расхождения».
 * - `mandatory_notice_ack.answer` — этот ответ; у обычных уведомлений `NULL`.
 *
 * `IF [NOT] EXISTS` — прод опережает main по схеме.
 */
export class NoticeRosterCheck1794900000000 implements MigrationInterface {
  name = 'NoticeRosterCheck1794900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "mandatory_notice" ADD COLUMN IF NOT EXISTS "titleKy" varchar`,
    );
    await queryRunner.query(
      `ALTER TABLE "mandatory_notice" ADD COLUMN IF NOT EXISTS "bodyKy" text`,
    );
    await queryRunner.query(
      `ALTER TABLE "mandatory_notice" ADD COLUMN IF NOT EXISTS "pssiRoster" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `ALTER TABLE "mandatory_notice_ack" ADD COLUMN IF NOT EXISTS "answer" varchar`,
    );
    await queryRunner.query(
      `ALTER TABLE "mandatory_notice_ack" DROP CONSTRAINT IF EXISTS "CHK_mandatory_notice_ack_answer"`,
    );
    await queryRunner.query(
      `ALTER TABLE "mandatory_notice_ack" ADD CONSTRAINT "CHK_mandatory_notice_ack_answer" CHECK ("answer" IS NULL OR "answer" IN ('confirmed', 'mismatch'))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "mandatory_notice_ack" DROP CONSTRAINT IF EXISTS "CHK_mandatory_notice_ack_answer"`,
    );
    await queryRunner.query(
      `ALTER TABLE "mandatory_notice_ack" DROP COLUMN IF EXISTS "answer"`,
    );
    await queryRunner.query(
      `ALTER TABLE "mandatory_notice" DROP COLUMN IF EXISTS "pssiRoster"`,
    );
    await queryRunner.query(
      `ALTER TABLE "mandatory_notice" DROP COLUMN IF EXISTS "bodyKy"`,
    );
    await queryRunner.query(
      `ALTER TABLE "mandatory_notice" DROP COLUMN IF EXISTS "titleKy"`,
    );
  }
}
