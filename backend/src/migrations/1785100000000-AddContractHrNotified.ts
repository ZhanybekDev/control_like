import { MigrationInterface, QueryRunner } from 'typeorm';

// Адресное предупреждение кадровику за N дней до конца контракта.
//
// Отметка отдельная от `lastNotifiedDaysLeft`: сотрудника предупреждают на своих
// порогах, кадровика — на своих, и одна колонка на двоих гасила бы одно из двух
// сообщений. NULL — по этому контракту кадровику ещё не писали.
export class AddContractHrNotified1785100000000 implements MigrationInterface {
  name = 'AddContractHrNotified1785100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "employment_contract" ADD COLUMN "hrNotifiedDaysLeft" INTEGER`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "employment_contract" DROP COLUMN "hrNotifiedDaysLeft"`,
    );
  }
}
