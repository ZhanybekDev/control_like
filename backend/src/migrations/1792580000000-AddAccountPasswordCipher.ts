import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAccountPasswordCipher1792580000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "user" ADD "passwordCipher" varchar');
    await queryRunner.query(
      'ALTER TABLE "account_submission" ADD "passwordCipher" varchar',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE "account_submission" DROP COLUMN "passwordCipher"',
    );
    await queryRunner.query('ALTER TABLE "user" DROP COLUMN "passwordCipher"');
  }
}
