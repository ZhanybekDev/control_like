import { MigrationInterface, QueryRunner } from 'typeorm';

// Удаление сотрудника раньше сносило только строку `account`, а его логин
// оставался жить: JWT-стратегия проверяет существование логина, находила его —
// и открытая сессия удалённого человека продолжала работать, как и вход по
// прежнему паролю.
//
// Логин при этом нельзя просто удалить: `task` (assignee/createdBy/assignedBy),
// `task_comment` и `proposal` ссылаются на него с ON DELETE CASCADE, то есть
// вместе с логином исчезли бы и задачи, которые человек раздал ДРУГИМ.
//
// Поэтому логин помечается отключённым. Существующие строки — активные (NULL):
// про них неизвестно, что они отключены, а угадывать «этот, наверное, уволен»
// значит запереть живого сотрудника.
export class AddUserDisabledAt1784700000000 implements MigrationInterface {
  name = 'AddUserDisabledAt1784700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user" ADD COLUMN "disabledAt" TIMESTAMP NULL`,
    );

    // Уже удалённые сотрудники: их логины остались от прежнего поведения, и без
    // этой правки открытые сессии продолжили бы работать и после деплоя.
    //
    // Логин заводится только под аккаунт (`ensureLoginUser` зовут из создания
    // аккаунта, простановки ПИНа/Telegram и входа по номеру) — значит логин без
    // аккаунта и есть след удаления. Ключ логина — `telegramUsername ?? username`,
    // поэтому сверяем оба столбца. Единственное исключение — посевной `admin`:
    // он заведён миграцией, аккаунта у него нет и никогда не было.
    await queryRunner.query(`
      UPDATE "user" u
      SET "disabledAt" = now()
      WHERE u."username" <> 'admin'
        AND NOT EXISTS (
          SELECT 1 FROM "account" a
          WHERE a."username" = u."username"
             OR a."telegramUsername" = u."username"
        )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "user" DROP COLUMN "disabledAt"`);
  }
}
