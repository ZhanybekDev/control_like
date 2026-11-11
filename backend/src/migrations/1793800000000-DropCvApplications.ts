import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Раздел «Анкеты» (публичная анкета кандидата `/apply`, просмотр и печать
 * анкет) удалён целиком вместе с модулем `cv-applications`.
 *
 * - Таблицы `cv_document` и `cv_application` удаляются: их больше никто не
 *   читает и не пишет. Фото и сканы документов хранились в них же (bytea), так
 *   что вне базы ничего не остаётся.
 * - Права `cv.*` снимаются с ролей: группы «Анкеты» больше нет в каталоге, и
 *   сохранение прав такой роли падало бы на «Неизвестные права».
 * - Варианты категории `city` («Город / регион») удаляются: список заполнялся
 *   только для анкеты, категории больше нет в `CONFIG_CATEGORIES`.
 *
 * `down` воссоздаёт пустые таблицы в последней схеме, чтобы откат кода не упал
 * на отсутствующих таблицах. Анкеты, права ролей и варианты городов не
 * восстанавливаются — только из дампа.
 */
export class DropCvApplications1793800000000 implements MigrationInterface {
  name = 'DropCvApplications1793800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "cv_document"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "cv_application"`);
    await queryRunner.query(
      `DELETE FROM "role_permission" WHERE "permission" LIKE 'cv.%'`,
    );
    await queryRunner.query(
      `DELETE FROM "config_option" WHERE "category" = 'city'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "cv_application" (
        "id" SERIAL NOT NULL,
        "status" character varying NOT NULL DEFAULT 'new',
        "photo" bytea NOT NULL,
        "photoMime" character varying NOT NULL,
        "lastName" character varying NOT NULL,
        "firstName" character varying NOT NULL,
        "middleName" character varying,
        "birthDate" character varying NOT NULL,
        "city" character varying NOT NULL,
        "district" character varying,
        "phone" character varying NOT NULL,
        "vacancy" character varying NOT NULL,
        "answers" jsonb NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_cv_application" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_cv_application_status" ON "cv_application" ("status")`,
    );
    await queryRunner.query(`
      CREATE TABLE "cv_document" (
        "id" SERIAL NOT NULL,
        "applicationId" integer NOT NULL,
        "kind" character varying NOT NULL,
        "content" bytea NOT NULL,
        "mime" character varying NOT NULL,
        "fileName" character varying NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_cv_document" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_cv_document_application_kind" UNIQUE ("applicationId", "kind"),
        CONSTRAINT "FK_cv_document_application" FOREIGN KEY ("applicationId")
          REFERENCES "cv_application"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_cv_document_application" ON "cv_document" ("applicationId")`,
    );
  }
}
