import { MigrationInterface, QueryRunner } from 'typeorm';

// Adds the job title ("Должность") to accounts. Nullable with no default, so
// every existing account keeps an empty position until it's filled in. New
// submissions carry their position over to the account on approval.
export class AddAccountPosition1782600000000 implements MigrationInterface {
  name = 'AddAccountPosition1782600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account" ADD "position" character varying`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "account" DROP COLUMN "position"`);
  }
}
