import { MigrationInterface, QueryRunner } from 'typeorm';

const OLD_NAME = 'Чүй облусунун Аламүдүн райондук САКБмү';
const NEW_NAME = 'Чуй облусунун Аламудун райондук САКБму';

export class UnifyAlamudunSubdivision1792740000000 implements MigrationInterface {
  name = 'UnifyAlamudunSubdivision1792740000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `
        INSERT INTO "config_option" ("category", "value")
        VALUES ('subdivision', $1)
        ON CONFLICT ("category", "value") DO NOTHING
      `,
      [NEW_NAME],
    );

    await queryRunner.query(
      `DELETE FROM "config_option"
       WHERE "category" = 'subdivision' AND "value" = $1`,
      [OLD_NAME],
    );
    await queryRunner.query(
      `UPDATE "account" SET "pssiName" = $1 WHERE "pssiName" = $2`,
      [NEW_NAME, OLD_NAME],
    );
    await queryRunner.query(
      `UPDATE "account" SET "secondedTo" = $1 WHERE "secondedTo" = $2`,
      [NEW_NAME, OLD_NAME],
    );
    await queryRunner.query(
      `UPDATE "account_submission" SET "pssiName" = $1 WHERE "pssiName" = $2`,
      [NEW_NAME, OLD_NAME],
    );
    await queryRunner.query(
      `UPDATE "org_position" SET "pssiName" = $1 WHERE "pssiName" = $2`,
      [NEW_NAME, OLD_NAME],
    );
    await queryRunner.query(
      `UPDATE "custom_mailing"
       SET "subdivisions" = array_replace("subdivisions", $2::text, $1::text)
       WHERE $2::text = ANY("subdivisions")`,
      [NEW_NAME, OLD_NAME],
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "custom_mailing"
       SET "subdivisions" = array_replace("subdivisions", $2::text, $1::text)
       WHERE $2::text = ANY("subdivisions")`,
      [OLD_NAME, NEW_NAME],
    );
    await queryRunner.query(
      `UPDATE "org_position" SET "pssiName" = $1 WHERE "pssiName" = $2`,
      [OLD_NAME, NEW_NAME],
    );
    await queryRunner.query(
      `UPDATE "account_submission" SET "pssiName" = $1 WHERE "pssiName" = $2`,
      [OLD_NAME, NEW_NAME],
    );
    await queryRunner.query(
      `UPDATE "account" SET "secondedTo" = $1 WHERE "secondedTo" = $2`,
      [OLD_NAME, NEW_NAME],
    );
    await queryRunner.query(
      `UPDATE "account" SET "pssiName" = $1 WHERE "pssiName" = $2`,
      [OLD_NAME, NEW_NAME],
    );
    await queryRunner.query(
      `UPDATE "config_option"
       SET "value" = $1
       WHERE "category" = 'subdivision' AND "value" = $2`,
      [OLD_NAME, NEW_NAME],
    );
  }
}
