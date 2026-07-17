import { MigrationInterface, QueryRunner } from 'typeorm';

// Adds a role to users ('admin' | 'user'). New rows default to 'user' (least
// privilege). Every user that already exists predates roles and had full access,
// so they are promoted to 'admin'. Not enforced yet — the column is carried
// through login/session for the frontend and future guards.
export class AddUserRole1782500000000 implements MigrationInterface {
  name = 'AddUserRole1782500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user" ADD "role" character varying NOT NULL DEFAULT 'user'`,
    );
    await queryRunner.query(`UPDATE "user" SET "role" = 'admin'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "user" DROP COLUMN "role"`);
  }
}
