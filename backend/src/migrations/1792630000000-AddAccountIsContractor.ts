import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Отдельный статус сотрудника, работающего по контракту.
 *
 * Это свойство карточки `account`, а не логина `user`: часть сотрудников не
 * имеет отдельного логина, но всё равно должна отображаться в кадровом списке.
 * `false` по умолчанию безопасно покрывает все существующие и новые карточки.
 */
export class AddAccountIsContractor1792630000000 implements MigrationInterface {
  name = 'AddAccountIsContractor1792630000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account" ADD "isContractor" boolean NOT NULL DEFAULT false`,
    );

    // Актуальный список контрактников Центрального аппарата на 22.10.2026.
    // Ограничение по подразделению защищает однофамильцев из районов.
    await queryRunner.query(`
      UPDATE "account"
      SET "isContractor" = true
      WHERE "pssiName" = 'Центральный аппарат'
        AND "fullName" IN (
          'Минбай уулу Бексултан',
          'Сталбеков Баатырбек Бакытович',
          'Насридинова Анара',
          'Бейшекеев Эмил Бекболотович',
          'Индира Бекеева Бекмуратовна',
          'Жолдошева Канышай Жолдошева',
          'Абдынасырова Назик',
          'Эсенкулов Айбек Асылбекович',
          'Маришова Жаныл Каныбековна'
        )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "account" DROP COLUMN "isContractor"`);
  }
}
