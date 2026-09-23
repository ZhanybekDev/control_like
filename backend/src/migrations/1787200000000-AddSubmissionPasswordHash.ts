import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Пароль задаётся в самой заявке, а не мастером первого входа.
 *
 * Раньше одобренному сотруднику бот присылал общий временный пароль, а мастер
 * при первом входе заставлял его сменить — регистрация растягивалась на две
 * сессии и три экрана. Теперь человек выбирает пароль там же, где заполняет
 * заявку, и хранится сразу bcrypt-хэш: заявка лежит в базе до модерации, и
 * открытый пароль в ней пережил бы и отказ, и любую выгрузку.
 *
 * Колонка nullable: заявки, поданные до выката, пароля не несут — их одобрение
 * работает по-старому, через временный пароль и мастер.
 */
export class AddSubmissionPasswordHash1787200000000 implements MigrationInterface {
  name = 'AddSubmissionPasswordHash1787200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account_submission" ADD "passwordHash" character varying`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account_submission" DROP COLUMN "passwordHash"`,
    );
  }
}
