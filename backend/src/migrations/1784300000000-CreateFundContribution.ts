import { MigrationInterface, QueryRunner } from 'typeorm';

// Взносы на дни рождения: по одному чеку на сотрудника за период 'YYYY-MM'.
// Уникальность (period, accountId) делает повторную присылку чека заменой, а не
// дублем. CASCADE — чтобы удаление сотрудника не оставляло висячих взносов.
export class CreateFundContribution1784300000000 implements MigrationInterface {
  name = 'CreateFundContribution1784300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "fund_contribution" (
        "id" SERIAL NOT NULL,
        "period" character varying NOT NULL,
        "accountId" integer NOT NULL,
        "receipt" bytea NOT NULL,
        "receiptMime" character varying NOT NULL,
        "paidAt" TIMESTAMP NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_fund_contribution" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_fund_contribution_period_account" UNIQUE ("period", "accountId"),
        CONSTRAINT "FK_fund_contribution_account" FOREIGN KEY ("accountId")
          REFERENCES "account"("id") ON DELETE CASCADE
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "fund_contribution"`);
  }
}
