import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Обязательные уведомления: `mandatory_notice` (заголовок, текст, ссылка,
 * должности получателей, кто создал, когда снято) и `mandatory_notice_ack`
 * («Сделал» — одна отметка на человека и уведомление).
 *
 * Новое право `notices.view` / `notices.manage` ни одной роли не выдаётся:
 * администратор (суперпользователь) видит раздел сразу, остальным права
 * раздаются в «Ролях и доступах».
 */
export class MandatoryNotices1794200000000 implements MigrationInterface {
  name = 'MandatoryNotices1794200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "mandatory_notice" (
        "id" SERIAL NOT NULL,
        "title" character varying NOT NULL,
        "body" text NOT NULL DEFAULT '',
        "linkUrl" character varying,
        "positions" character varying[] NOT NULL,
        "createdById" integer,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "archivedAt" TIMESTAMP,
        CONSTRAINT "PK_mandatory_notice" PRIMARY KEY ("id"),
        CONSTRAINT "FK_mandatory_notice_creator" FOREIGN KEY ("createdById")
          REFERENCES "user"("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "mandatory_notice_ack" (
        "id" SERIAL NOT NULL,
        "noticeId" integer NOT NULL,
        "accountId" integer NOT NULL,
        "ackedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_mandatory_notice_ack" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_mandatory_notice_ack" UNIQUE ("noticeId", "accountId"),
        CONSTRAINT "FK_mandatory_notice_ack_notice" FOREIGN KEY ("noticeId")
          REFERENCES "mandatory_notice"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_mandatory_notice_ack_account" FOREIGN KEY ("accountId")
          REFERENCES "account"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_mandatory_notice_ack_notice" ON "mandatory_notice_ack" ("noticeId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "mandatory_notice_ack"`);
    await queryRunner.query(`DROP TABLE "mandatory_notice"`);
  }
}
