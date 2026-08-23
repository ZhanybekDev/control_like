import { MigrationInterface, QueryRunner } from 'typeorm';

// Контракт перестаёт быть ссылкой на сотрудника и становится самостоятельным
// кадровым документом.
//
// Исходная схема исходила из того, что контрактник — это сотрудник, который уже
// заведён в системе. Он там не появляется: доступа к приложению у контрактников
// нет, и выбирать в форме было не из кого. Данные человека переезжают в сам
// контракт — это не второй реестр людей, а свойство документа: он фиксирует,
// кем человек был на момент подписания.
//
// `pin` и `district` nullable: в кадровом списке, который переносится следом, их
// нет ни у одной строки. Обязательность живёт в DTO и в форме — новую запись без
// них завести нельзя, а перенесённая честно показывает пробел.
//
// `lastNotifiedDaysLeft` уходит вместе со связью: он помнил порог напоминания,
// отправленного САМОМУ сотруднику в Telegram, а писать теперь некуда.
// `hrNotifiedDaysLeft` остаётся — он про кадровика.
export class ContractStandalone1785300000000 implements MigrationInterface {
  name = 'ContractStandalone1785300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "employment_contract" ADD COLUMN "fullName" VARCHAR NOT NULL DEFAULT ''`,
    );
    await queryRunner.query(
      `ALTER TABLE "employment_contract" ADD COLUMN "position" VARCHAR`,
    );
    await queryRunner.query(
      `ALTER TABLE "employment_contract" ADD COLUMN "pin" VARCHAR`,
    );
    await queryRunner.query(
      `ALTER TABLE "employment_contract" ADD COLUMN "district" VARCHAR`,
    );
    // Значение по умолчанию нужно было только чтобы добавить NOT NULL-колонку к
    // существующей таблице; дальше ФИО всегда приходит из формы.
    await queryRunner.query(
      `ALTER TABLE "employment_contract" ALTER COLUMN "fullName" DROP DEFAULT`,
    );

    await queryRunner.query(
      `DROP INDEX IF EXISTS "employment_contract_accountId_idx"`,
    );
    await queryRunner.query(
      `ALTER TABLE "employment_contract" DROP COLUMN "accountId"`,
    );
    await queryRunner.query(
      `ALTER TABLE "employment_contract" DROP COLUMN "lastNotifiedDaysLeft"`,
    );

    // Пересечение сроков теперь ищется по ПИНу — по нему и индекс.
    await queryRunner.query(
      `CREATE INDEX "employment_contract_pin_idx" ON "employment_contract" ("pin")`,
    );
  }

  // Откат несимметричен намеренно: `accountId` возвращается nullable, хотя был
  // NOT NULL. Значения не восстановить — связь удалена вместе с данными, — а
  // NOT NULL на пустой колонке уронил бы откат на первой же существующей строке.
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "employment_contract_pin_idx"`);
    await queryRunner.query(
      `ALTER TABLE "employment_contract" ADD COLUMN "lastNotifiedDaysLeft" INTEGER`,
    );
    await queryRunner.query(
      `ALTER TABLE "employment_contract" ADD COLUMN "accountId" INTEGER REFERENCES "account"("id") ON DELETE CASCADE`,
    );
    await queryRunner.query(
      `CREATE INDEX "employment_contract_accountId_idx" ON "employment_contract" ("accountId")`,
    );
    await queryRunner.query(
      `ALTER TABLE "employment_contract" DROP COLUMN "district"`,
    );
    await queryRunner.query(
      `ALTER TABLE "employment_contract" DROP COLUMN "pin"`,
    );
    await queryRunner.query(
      `ALTER TABLE "employment_contract" DROP COLUMN "position"`,
    );
    await queryRunner.query(
      `ALTER TABLE "employment_contract" DROP COLUMN "fullName"`,
    );
  }
}
