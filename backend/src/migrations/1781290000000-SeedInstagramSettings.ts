import { MigrationInterface, QueryRunner } from 'typeorm';

// env var → settings key. Kept inline so the migration is self-contained and
// does not depend on application code that may change after it is committed.
const SEED: ReadonlyArray<readonly [key: string, envVar: string]> = [
  ['instagram.sessionid', 'INSTAGRAM_SESSIONID'],
  ['instagram.csrftoken', 'INSTAGRAM_CSRFTOKEN'],
  ['instagram.ds_user_id', 'INSTAGRAM_DS_USER_ID'],
  ['instagram.mid', 'INSTAGRAM_MID'],
  ['instagram.ig_did', 'INSTAGRAM_IG_DID'],
  ['instagram.datr', 'INSTAGRAM_DATR'],
  ['instagram.rur', 'INSTAGRAM_RUR'],
  ['instagram.dpr', 'INSTAGRAM_DPR'],
  ['instagram.mobile_user_agent', 'INSTAGRAM_MOBILE_USER_AGENT'],
];

export class SeedInstagramSettings1781290000000 implements MigrationInterface {
  name = 'SeedInstagramSettings1781290000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "app_setting" ("key" character varying NOT NULL, "value" text NOT NULL, "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_app_setting" PRIMARY KEY ("key"))`,
    );

    // Migrate existing Instagram cookies out of the environment so the running
    // process keeps working after this becomes the source of truth.
    for (const [key, envVar] of SEED) {
      const value = process.env[envVar] ?? '';
      await queryRunner.query(
        `INSERT INTO "app_setting" ("key", "value") VALUES ($1, $2) ON CONFLICT ("key") DO NOTHING`,
        [key, value],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "app_setting"`);
  }
}
