import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Руководитель сотрудника — первая вертикальная связь в справочнике.
 *
 * До сих пор людей связывало только подразделение (`pssiName`) — связь
 * горизонтальная: она отвечает «кто с кем рядом», но не «кто кому отвечает».
 * Оргструктуры в системе не было вовсе, поэтому ни дерево, ни агрегат по отделу,
 * ни адресное оповещение руководителя построить было не из чего.
 *
 * Ссылка на `account`, а не на `user`: логина у сотрудника может не быть вовсе
 * (карточка заводится раньше доступа и живёт без него), а в оргструктуре он
 * обязан быть виден. Это то же решение, что у языка и командировки.
 *
 * `ON DELETE SET NULL` — потому что удаление карточки не должно уносить с собой
 * ветку: подчинённые становятся корнями и попадаются кадровику на глаза, вместо
 * того чтобы исчезнуть вместе с руководителем. Каскад здесь означал бы удаление
 * отдела вслед за начальником.
 *
 * Колонка заполняется NULL у всех: дерево наполняется отдельно — кадровиком из
 * интерфейса или миграцией данных, когда готовый список будет предоставлен.
 * Выдумывать иерархию по подразделениям здесь нельзя: правильность такой
 * догадки никто не проверял, а выглядела бы она как факт.
 *
 * От циклов база не страхует — ациклчность в SQL не выражается ограничением.
 * Её держит `OrgService`: рекурсивный обход вверх по цепочке перед записью,
 * плюс `CYCLE` в каждом рекурсивном запросе, чтобы уже испорченные данные
 * (прямой UPDATE мимо приложения) не подвесили сервер.
 */
export class AddAccountManager1787200000000 implements MigrationInterface {
  name = 'AddAccountManager1787200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "account" ADD "managerId" integer`);
    await queryRunner.query(`
      ALTER TABLE "account"
      ADD CONSTRAINT "FK_account_manager"
      FOREIGN KEY ("managerId") REFERENCES "account"("id") ON DELETE SET NULL
    `);
    // Дерево читается сверху вниз — «дай подчинённых узла» это запрос по
    // managerId, и он идёт на каждое раскрытие уровня.
    await queryRunner.query(
      `CREATE INDEX "IDX_account_manager" ON "account" ("managerId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_account_manager"`);
    await queryRunner.query(
      `ALTER TABLE "account" DROP CONSTRAINT "FK_account_manager"`,
    );
    await queryRunner.query(`ALTER TABLE "account" DROP COLUMN "managerId"`);
  }
}
