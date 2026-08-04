import { MigrationInterface, QueryRunner } from 'typeorm';

// Candidate questionnaires submitted from the public «Анкета» page.
//
// Hybrid shape: the columns are exactly what the admin list searches, filters
// and sorts on; every other answer lives in the `answers` jsonb document, so
// rewording a question is a form change rather than a migration.
//
// No foreign key to `config_option`: город/вакансия/смена are picklists, and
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
        "email" character varying NOT NULL,
        "vacancy" character varying NOT NULL,
        "shift" character varying NOT NULL,
        "minSalary" integer,
        "desiredSalary" integer,
        "availableFrom" character varying,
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
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_cv_application_status"`);
    await queryRunner.query(`DROP TABLE "cv_application"`);
  }
}
