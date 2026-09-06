import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Откомандирование сотрудника в другой район.
 *
 * До сих пор место работы было одно — `pssiName`. Организация работает районами,
 * и человека отправляют работать в соседний на срок: он приходит на смену там,
 * опаздывает по тамошнему графику и попадает в тамошнюю ленту КПД, оставаясь
 * при этом сотрудником своего района.
 *
 * Даты — строками ISO 'ГГГГ-ММ-ДД', как `birthDate` и сроки контрактов: у
 * календарной даты нет часового пояса, а колонка `date` возвращалась бы из
 * TypeORM объектом `Date` и разошлась бы со всеми остальными датами приложения.
 *
 * Пустой `secondedUntil` при заполненном `secondedTo` — открытая командировка:
 * так её и оформляют, когда срок возврата ещё не назван.
 */
export class AddAccountSecondment1786900000000 implements MigrationInterface {
  name = 'AddAccountSecondment1786900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account" ADD "secondedTo" character varying`,
    );
    await queryRunner.query(
      `ALTER TABLE "account" ADD "secondedFrom" character varying`,
    );
    await queryRunner.query(
      `ALTER TABLE "account" ADD "secondedUntil" character varying`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account" DROP COLUMN "secondedUntil"`,
    );
    await queryRunner.query(`ALTER TABLE "account" DROP COLUMN "secondedFrom"`);
    await queryRunner.query(`ALTER TABLE "account" DROP COLUMN "secondedTo"`);
  }
}
