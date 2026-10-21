import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPushAccountState1792440000000 implements MigrationInterface {
  name = 'AddPushAccountState1792440000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user" ADD "notifications_enabled" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `ALTER TABLE "push_subscription" ADD "browserBinding" varchar(64)`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_push_subscription_browser_binding" ON "push_subscription" ("browserBinding") WHERE "browserBinding" IS NOT NULL`,
    );
    await queryRunner.query(
      `UPDATE "user" u SET "notifications_enabled" = EXISTS (SELECT 1 FROM "push_subscription" p WHERE p."userId" = u.id)`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "IDX_push_subscription_browser_binding"`,
    );
    await queryRunner.query(
      `ALTER TABLE "push_subscription" DROP COLUMN "browserBinding"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user" DROP COLUMN "notifications_enabled"`,
    );
  }
}
