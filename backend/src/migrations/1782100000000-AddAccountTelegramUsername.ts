import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAccountTelegramUsername1782100000000 implements MigrationInterface {
  name = 'AddAccountTelegramUsername1782100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account" ADD "telegramUsername" character varying`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account" DROP COLUMN "telegramUsername"`,
    );
  }
}
