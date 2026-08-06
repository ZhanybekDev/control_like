import { MigrationInterface, QueryRunner } from 'typeorm';

// Candidate questionnaires submitted from the public «Анкета» page, plus the
// files attached to them.
//
// Hybrid shape: the columns are exactly what the admin list searches, filters
// and sorts on; every other answer lives in the `answers` jsonb document, so
// rewording a question is a form change rather than a migration.
//
// No foreign key to `config_option`: город and вакансия are picklists, and
// deleting an option must not rewrite or orphan an already-submitted answer.
export class CreateCvApplication1784500000000 implements MigrationInterface {
  name = 'CreateCvApplication1784500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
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
    // The admin list filters by status and shows newest first.
    await queryRunner.query(`
      CREATE INDEX "IDX_cv_application_status" ON "cv_application" ("status")
    `);

    // Attachments live apart from the questionnaire: the bytes are large, every
    // attachment is optional, and the list query must never load them.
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
        CONSTRAINT "UQ_cv_document_application_kind" UNIQUE ("applicationId", "kind")
      )
    `);
    await queryRunner.query(`
      ALTER TABLE "cv_document"
        ADD CONSTRAINT "FK_cv_document_application"
        FOREIGN KEY ("applicationId") REFERENCES "cv_application"("id") ON DELETE CASCADE
    `);
    // Indexed so the cascade on delete does not scan the table.
    await queryRunner.query(`
      CREATE INDEX "IDX_cv_document_application" ON "cv_document" ("applicationId")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_cv_document_application"`);
    await queryRunner.query(`DROP TABLE "cv_document"`);
    await queryRunner.query(`DROP INDEX "IDX_cv_application_status"`);
    await queryRunner.query(`DROP TABLE "cv_application"`);
  }
}
