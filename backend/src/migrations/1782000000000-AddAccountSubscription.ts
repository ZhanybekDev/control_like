import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAccountSubscription1782000000000 implements MigrationInterface {
  name = 'AddAccountSubscription1782000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "account" ADD "isSubscribed" boolean`);
    await queryRunner.query(
      `ALTER TABLE "account" ADD "subscriptionCheckedAt" TIMESTAMP`,
    );
    // Default subscription target — the account every login should follow.
    await queryRunner.query(
      `INSERT INTO "app_setting"("key", "value") VALUES ('subscription.target_username', 'ssi.gp.kg') ON CONFLICT ("key") DO NOTHING`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "app_setting" WHERE "key" = 'subscription.target_username'`,
    );
    await queryRunner.query(
      `ALTER TABLE "account" DROP COLUMN "subscriptionCheckedAt"`,
    );
    await queryRunner.query(`ALTER TABLE "account" DROP COLUMN "isSubscribed"`);
  }
}
