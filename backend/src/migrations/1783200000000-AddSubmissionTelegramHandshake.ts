import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSubmissionTelegramHandshake1783200000000 implements MigrationInterface {
  name = 'AddSubmissionTelegramHandshake1783200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account_submission" ADD "telegramChatId" bigint`,
    );
    await queryRunner.query(
      `ALTER TABLE "account_submission" ADD "telegramDeepLinkToken" varchar`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account_submission" DROP COLUMN "telegramDeepLinkToken"`,
    );
    await queryRunner.query(
      `ALTER TABLE "account_submission" DROP COLUMN "telegramChatId"`,
    );
  }
}
