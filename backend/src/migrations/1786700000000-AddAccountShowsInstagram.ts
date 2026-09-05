import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * «Показывать мой Instagram коллегам» — выбор самого сотрудника.
 *
 * Instagram-логин лежит в справочнике, который видит каждый авторизованный: по
 * нему коллеги находят друг друга. Но это личный аккаунт, и не всякий готов
 * показывать его всей организации — до сих пор выбора не было вовсе.
 *
 * По умолчанию `true`: выкат не должен ничего прятать задним числом. Скрыть
 * логин человек решает сам, переключателем в своём профиле.
 *
 * Администратор видит логин всегда: он ключ входа для тех, у кого нет Telegram
 * (`loginUsernameOf`), и спрятать его от того, кто раздаёт доступы, значило бы
 * спрятать причину, по которой человек не может войти.
 */
export class AddAccountShowsInstagram1786700000000 implements MigrationInterface {
  name = 'AddAccountShowsInstagram1786700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account" ADD "showsInstagram" boolean NOT NULL DEFAULT true`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account" DROP COLUMN "showsInstagram"`,
    );
  }
}
