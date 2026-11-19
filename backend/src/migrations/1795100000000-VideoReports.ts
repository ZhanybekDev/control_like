import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Видеоотчёты судисполнителей о выездах.
 *
 * `video_case` — дело, по которому снимают выезды: номер хранится
 * нормализованным (см. `video-reports/case-number.ts`), закрытое дело новых
 * видео не принимает.
 *
 * `video_report` — один выезд: кто, по какому делу, когда начата запись
 * (серверное время сессии), где, и ключи файлов в MinIO. Файлы удаляются
 * руками после закрытия дела — строка при этом остаётся (`mediaDeletedAt`):
 * история выездов и сводка КПД не теряются.
 *
 * `sessionId` уникален: одна сессия записи — одно видео, повтор загрузки
 * отбивает индекс, а не проверка в коде.
 */
export class VideoReports1795100000000 implements MigrationInterface {
  name = 'VideoReports1795100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "video_case" (
        "id" SERIAL NOT NULL,
        "number" character varying(64) NOT NULL,
        "closedAt" TIMESTAMP WITH TIME ZONE,
        "closedBy" character varying,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_video_case" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_video_case_number" UNIQUE ("number")
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "video_report" (
        "id" uuid NOT NULL,
        "accountId" integer NOT NULL,
        "caseId" integer NOT NULL,
        "sessionId" uuid NOT NULL,
        "workDate" date NOT NULL,
        "startedAt" TIMESTAMP WITH TIME ZONE NOT NULL,
        "region" character varying(100) NOT NULL,
        "locality" character varying(150) NOT NULL,
        "street" character varying(200) NOT NULL,
        "latitude" double precision,
        "longitude" double precision,
        "accuracyM" integer,
        "durationMs" integer NOT NULL,
        "sizeBytes" integer NOT NULL,
        "objectKey" character varying,
        "posterKey" character varying,
        "mediaDeletedAt" TIMESTAMP WITH TIME ZONE,
        "mediaDeletedBy" character varying,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_video_report" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_video_report_sessionId" UNIQUE ("sessionId"),
        CONSTRAINT "FK_video_report_account" FOREIGN KEY ("accountId")
          REFERENCES "account"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_video_report_case" FOREIGN KEY ("caseId")
          REFERENCES "video_case"("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_video_report_account_day" ON "video_report" ("accountId", "workDate")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_video_report_case" ON "video_report" ("caseId")`,
    );
    // Список руководства — свежие сверху, постранично; до двух тысяч видео в
    // день, и без индекса каждая страница сортировала бы всю таблицу.
    await queryRunner.query(
      `CREATE INDEX "IDX_video_report_started" ON "video_report" ("startedAt" DESC)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_video_report_started"`);
    await queryRunner.query(`DROP INDEX "IDX_video_report_case"`);
    await queryRunner.query(`DROP INDEX "IDX_video_report_account_day"`);
    await queryRunner.query(`DROP TABLE "video_report"`);
    await queryRunner.query(`DROP TABLE "video_case"`);
  }
}
