import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Свои тексты системных писем.
 *
 * Таблица создаётся пустой, и это главное свойство выката: пустая строка кода
 * означает «текст не переписывали», письма продолжают уходить встроенными
 * текстами слово в слово. Ни одно сообщение в день выката не меняется.
 *
 * Ключ — код текста, а не рассылки: у договоров два разных письма (сводка и
 * адресное предупреждение), и правятся они порознь.
 */
export class CreateMailingTemplate1786300000000 implements MigrationInterface {
  name = 'CreateMailingTemplate1786300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "mailing_template" (
        "code" character varying NOT NULL,
        "body" text NOT NULL,
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_mailing_template" PRIMARY KEY ("code")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "mailing_template"`);
  }
}
