import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Zoom-встречи в обязательных уведомлениях.
 *
 * `mandatory_notice`: тип (`regular` | `zoom`), ID встречи Zoom, начало и
 * конец (из Zoom), когда забран отчёт об участниках и ошибка его забора.
 * `mandatory_notice_zoom_registrant`: регистрация получателя в Zoom — его
 * личная ссылка, когда перешёл по ней, был ли на встрече по отчёту Zoom.
 *
 * `IF NOT EXISTS`: прод опережает main по схеме — не падать на повторе.
 */
export class ZoomNotices1794400000000 implements MigrationInterface {
  name = 'ZoomNotices1794400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "mandatory_notice"
        ADD COLUMN IF NOT EXISTS "kind" character varying NOT NULL DEFAULT 'regular',
        ADD COLUMN IF NOT EXISTS "zoomMeetingId" character varying,
        ADD COLUMN IF NOT EXISTS "startsAt" TIMESTAMP WITH TIME ZONE,
        ADD COLUMN IF NOT EXISTS "endsAt" TIMESTAMP WITH TIME ZONE,
        ADD COLUMN IF NOT EXISTS "zoomReportAt" TIMESTAMP WITH TIME ZONE,
        ADD COLUMN IF NOT EXISTS "zoomReportError" text
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "mandatory_notice_zoom_registrant" (
        "id" SERIAL NOT NULL,
        "noticeId" integer NOT NULL,
        "accountId" integer NOT NULL,
        "registrantId" character varying NOT NULL,
        "joinUrl" character varying(2000) NOT NULL,
        "clickedAt" TIMESTAMP WITH TIME ZONE,
        "attended" boolean NOT NULL DEFAULT false,
        CONSTRAINT "PK_mandatory_notice_zoom_registrant" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_mandatory_notice_zoom_registrant" UNIQUE ("noticeId", "accountId"),
        CONSTRAINT "FK_mandatory_notice_zoom_registrant_notice" FOREIGN KEY ("noticeId")
          REFERENCES "mandatory_notice"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_mandatory_notice_zoom_registrant_account" FOREIGN KEY ("accountId")
          REFERENCES "account"("id") ON DELETE CASCADE
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "mandatory_notice_zoom_registrant"`,
    );
    await queryRunner.query(`
      ALTER TABLE "mandatory_notice"
        DROP COLUMN IF EXISTS "zoomReportError",
        DROP COLUMN IF EXISTS "zoomReportAt",
        DROP COLUMN IF EXISTS "endsAt",
        DROP COLUMN IF EXISTS "startsAt",
        DROP COLUMN IF EXISTS "zoomMeetingId",
        DROP COLUMN IF EXISTS "kind"
    `);
  }
}
