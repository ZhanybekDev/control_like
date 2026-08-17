import { MigrationInterface, QueryRunner } from 'typeorm';

// Реестр срочных контрактов: кадровик заводит сроки, система напоминает о них
// заранее и потом ежедневно, пока просроченный контракт не закроют.
//
// ФИО, должности и ПССИ здесь нет — они в `account`, и копия завела бы второй
// реестр людей. Состояние контракта тоже не колонка: оно выводится из дат при
// чтении, иначе стало бы ложью в первый же день, когда крон не отработает.
//
// Даты — VARCHAR с ISO `YYYY-MM-DD`, как `account.birthDate`. Это календарные
// даты, а не моменты: у «31 августа» нет часового пояса, и DATE здесь ничего бы
// не добавил, зато развёл бы типы одного и того же понятия по схеме.
export class CreateEmploymentContract1785000000000 implements MigrationInterface {
  name = 'CreateEmploymentContract1785000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "employment_contract" (
        "id"                    SERIAL PRIMARY KEY,
        "accountId"             INTEGER NOT NULL REFERENCES "account"("id") ON DELETE CASCADE,
        "number"                VARCHAR,
        "startDate"             VARCHAR NOT NULL,
        "endDate"               VARCHAR NOT NULL,
        "terminatedOn"          VARCHAR,
        "terminationReason"     VARCHAR,
        "note"                  TEXT,
        "lastNotifiedDaysLeft"  INTEGER,
        "createdByUserId"       INTEGER REFERENCES "user"("id") ON DELETE SET NULL,
        "createdAt"             TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt"             TIMESTAMP NOT NULL DEFAULT now()
      )
    `);

    // Карточка сотрудника и проверка пересечения периодов всегда идут по человеку.
    await queryRunner.query(
      `CREATE INDEX "employment_contract_accountId_idx" ON "employment_contract" ("accountId")`,
    );

    // Ежедневная рассылка отбирает контракты по дате окончания.
    await queryRunner.query(
      `CREATE INDEX "employment_contract_endDate_idx" ON "employment_contract" ("endDate")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "employment_contract"`);
  }
}
