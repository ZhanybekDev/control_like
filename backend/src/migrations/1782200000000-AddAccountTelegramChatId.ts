import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAccountTelegramChatId1782200000000 implements MigrationInterface {
  name = 'AddAccountTelegramChatId1782200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account" ADD "telegramChatId" bigint`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account" DROP COLUMN "telegramChatId"`,
    );
  }
}
