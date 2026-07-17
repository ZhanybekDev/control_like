import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAccountSubmission1781500000000 implements MigrationInterface {
  name = 'CreateAccountSubmission1781500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "account_submission" (
        "id" SERIAL NOT NULL,
        "fullName" character varying NOT NULL,
        "whatsapp" character varying NOT NULL,
        "department" character varying NOT NULL,
        "position" character varying NOT NULL,
        "instagramUsername" character varying NOT NULL,
        "status" character varying NOT NULL DEFAULT 'pending',
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_account_submission" PRIMARY KEY ("id")
      )`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "account_submission"`);
  }
}
