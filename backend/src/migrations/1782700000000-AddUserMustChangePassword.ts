import * as bcrypt from 'bcrypt';
import { MigrationInterface, QueryRunner } from 'typeorm';

const BCRYPT_ROUNDS = 10;
const DEFAULT_PASSWORD = '123456';

// Adds the "must change password" flag and provisions a login for every tracked
// account that already has a Telegram username: username = Telegram login,
// password = the shared default (123456), role = user, must change on first
// login. Accounts without a Telegram username get no login (stays empty).
export class AddUserMustChangePassword1782700000000 implements MigrationInterface {
  name = 'AddUserMustChangePassword1782700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user" ADD "mustChangePassword" boolean NOT NULL DEFAULT false`,
    );

    // All provisioned users share the same default password, so hash it once.
    const passwordHash = await bcrypt.hash(DEFAULT_PASSWORD, BCRYPT_ROUNDS);
    await queryRunner.query(
      `INSERT INTO "user" ("username", "passwordHash", "role", "mustChangePassword")
       SELECT DISTINCT lower(trim("telegramUsername")), $1, 'user', true
       FROM "account"
       WHERE "telegramUsername" IS NOT NULL
         AND length(trim("telegramUsername")) > 0
         AND lower(trim("telegramUsername")) NOT IN (SELECT username FROM "user")`,
      [passwordHash],
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // The provisioned users are left in place; only the flag column is reverted.
    await queryRunner.query(
      `ALTER TABLE "user" DROP COLUMN "mustChangePassword"`,
    );
  }
}
