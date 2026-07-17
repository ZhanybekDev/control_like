import { MigrationInterface, QueryRunner } from 'typeorm';

// Verification switched from a DM'd secret code (hashed) to a code the applicant
// places in their Instagram bio (stored as-is, matched against the bio).
export class RenameSubmissionCodeColumn1781700000000 implements MigrationInterface {
  name = 'RenameSubmissionCodeColumn1781700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account_submission" RENAME COLUMN "codeHash" TO "verificationCode"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account_submission" RENAME COLUMN "verificationCode" TO "codeHash"`,
    );
  }
}
