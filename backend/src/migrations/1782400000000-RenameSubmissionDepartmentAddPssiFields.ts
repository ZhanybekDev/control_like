import { MigrationInterface, QueryRunner } from 'typeorm';

// Renames the submission's "department" column to "pssiName" (preserving existing
// data) and adds the personal ID number, date of birth and Telegram username so a
// self-registration collects the same data the account carries. The three new
// columns are nullable — submissions created before this migration have no values.
export class RenameSubmissionDepartmentAddPssiFields1782400000000 implements MigrationInterface {
  name = 'RenameSubmissionDepartmentAddPssiFields1782400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account_submission" RENAME COLUMN "department" TO "pssiName"`,
    );
    await queryRunner.query(
      `ALTER TABLE "account_submission" ADD "pin" character varying`,
    );
    await queryRunner.query(
      `ALTER TABLE "account_submission" ADD "birthDate" character varying`,
    );
    await queryRunner.query(
      `ALTER TABLE "account_submission" ADD "telegramUsername" character varying`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account_submission" DROP COLUMN "telegramUsername"`,
    );
    await queryRunner.query(
      `ALTER TABLE "account_submission" DROP COLUMN "birthDate"`,
    );
    await queryRunner.query(
      `ALTER TABLE "account_submission" DROP COLUMN "pin"`,
    );
    await queryRunner.query(
      `ALTER TABLE "account_submission" RENAME COLUMN "pssiName" TO "department"`,
    );
  }
}
