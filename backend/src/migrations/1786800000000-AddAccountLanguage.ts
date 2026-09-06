import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Язык, на котором с сотрудником говорит система.
 *
 * Хранится на карточке, а не на логине: адресат бота — именно карточка (в ней
 * `telegramChatId`), а логина у сотрудника может не быть вовсе. Интерфейс
 * держит свой выбор в браузере, но пишет и сюда — иначе бот, напоминающий про
 * КПД, продолжал бы писать по-русски тому, кто переключил сайт на кыргызский.
 *
 * По умолчанию `ru`: приложение написано на русском, и выкат не должен менять
 * язык никому без его ведома.
 */
export class AddAccountLanguage1786800000000 implements MigrationInterface {
  name = 'AddAccountLanguage1786800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account" ADD "language" character varying(2) NOT NULL DEFAULT 'ru'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "account" DROP COLUMN "language"`);
  }
}
