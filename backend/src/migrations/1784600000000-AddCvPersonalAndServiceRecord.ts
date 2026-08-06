import { MigrationInterface, QueryRunner } from 'typeorm';

// «Раздел 1» gained the personnel-record identity fields and a new «Раздел 2.
// Дополнительные сведения». Both live inside the `answers` jsonb, so the table
// itself does not change — but questionnaires submitted before today have
// neither key, and a reader that has to test for a missing key on every field
// is a reader that will eventually forget one.
//
// So the keys are added to the existing documents with null answers. Null is
// the truth here: those candidates were never asked. Nothing is guessed — not
// even `gender`, which the form now requires of new submissions.
export class AddCvPersonalAndServiceRecord1784600000000 implements MigrationInterface {
  name = 'AddCvPersonalAndServiceRecord1784600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "cv_application"
      SET "answers" = "answers" || jsonb_build_object(
        'personal', jsonb_build_object(
          'gender', NULL,
          'nationality', NULL,
          'citizenship', NULL,
          'passportNumber', NULL,
          'passportIssuedBy', NULL,
          'homeAddress', NULL
        ),
        'serviceRecord', jsonb_build_object(
          'party', NULL,
          'academicDegree', NULL,
          'scientificWorks', NULL,
          'professionalDevelopment', NULL,
          'concurrentEmployment', NULL,
          'staysAbroad', NULL,
          'electedBodies', NULL,
          'governmentAwards', NULL,
          'specialTitles', NULL,
          'militaryService', NULL,
          'militaryOffice', NULL
        )
      )
      WHERE NOT ("answers" ? 'personal')
    `);
  }

  // Dropping the keys loses every answer given to the new questions. That is
  // what reverting this migration means, and it is why `up` is guarded by the
  // key check rather than rewriting every row.
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "cv_application"
      SET "answers" = "answers" - 'personal' - 'serviceRecord'
    `);
  }
}
