import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSubmissionVerification1781600000000 implements MigrationInterface {
  name = 'AddSubmissionVerification1781600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account_submission" ADD "codeHash" character varying`,
    );
    await queryRunner.query(
      `ALTER TABLE "account_submission" ADD "codeExpiresAt" TIMESTAMP`,
    );
    await queryRunner.query(
      `ALTER TABLE "account_submission" ADD "codeAttempts" integer NOT NULL DEFAULT 0`,
    );
    await queryRunner.query(
      `ALTER TABLE "account_submission" ADD "codeSentAt" TIMESTAMP`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account_submission" DROP COLUMN "codeSentAt"`,
    );
    await queryRunner.query(
      `ALTER TABLE "account_submission" DROP COLUMN "codeAttempts"`,
    );
    await queryRunner.query(
      `ALTER TABLE "account_submission" DROP COLUMN "codeExpiresAt"`,
    );
    await queryRunner.query(
      `ALTER TABLE "account_submission" DROP COLUMN "codeHash"`,
    );
  }
}
