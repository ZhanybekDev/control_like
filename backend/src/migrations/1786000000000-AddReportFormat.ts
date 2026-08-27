import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Формат отчёта хранится явно, а не угадывается по содержимому.
 *
 * Три из четырёх путей записи КПД идут из Telegram — бот, Mini App и догоняющий
 * ответ — и форматирования не несут никогда. Разметку может дать только веб.
 * Определять формат по тому, похоже ли значение на JSON, значит однажды сломать
 * отчёт того, кто начал предложение с фигурной скобки.
 *
 * Существующие отчёты остаются `text` и не переносятся: они и есть обычный
 * текст, и читаются ровно как раньше.
 */
export class AddReportFormat1786000000000 implements MigrationInterface {
  name = 'AddReportFormat1786000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "shift" ADD "reportFormat" character varying NOT NULL DEFAULT 'text'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "shift" DROP COLUMN "reportFormat"`);
  }
}
