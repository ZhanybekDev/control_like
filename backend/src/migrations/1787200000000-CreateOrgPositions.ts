import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Должности как узлы оргструктуры — первая вертикальная связь в справочнике.
 *
 * До сих пор людей связывало только подразделение (`pssiName`) — связь
 * горизонтальная: она отвечает «кто с кем рядом», но не «кто кому отвечает».
 * Оргструктуры в системе не было вовсе.
 *
 * Связь заводится между ДОЛЖНОСТЯМИ, а не между людьми: «Специалист ПССИ
 * Нарын» подчиняется «Начальнику ПССИ Нарын», кто бы на этих местах ни стоял.
 * Уйдёт начальник — его должность с подчинёнными останется, и преемник её
 * займёт; связь на человеке оставила бы всю ветку сиротами при каждой смене.
 *
 * Должность определяют два поля, которые у аккаунта уже есть: подразделение и
 * название. Поэтому таблица заполняется отсюда же — по одной строке на каждую
 * встречающуюся пару, и каждый аккаунт с должностью сразу прикреплён к своей.
 * Подчинение (`parentId`) остаётся пустым у всех: дерево подвешивает кадровик
 * из интерфейса. Выдумывать иерархию по названиям здесь нельзя: правильность
 * такой догадки никто не проверял, а выглядела бы она как факт.
 *
 * `ON DELETE SET NULL` в обеих связях: удаление должности не уносит ни
 * подчинённые должности (они становятся корнями и попадаются на глаза), ни
 * карточки сотрудников.
 *
 * От циклов база не страхует — ациклчность в SQL не выражается ограничением.
 * Её держит `OrgService`: обход вверх по цепочке перед записью, плюс `CYCLE`
 * в каждом рекурсивном запросе, чтобы уже испорченные данные (прямой UPDATE
 * мимо приложения) не подвесили сервер.
 */
export class CreateOrgPositions1787200000000 implements MigrationInterface {
  name = 'CreateOrgPositions1787200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "org_position" (
        "id" SERIAL NOT NULL,
        "title" character varying NOT NULL,
        "pssiName" character varying NOT NULL,
        "parentId" integer,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_org_position" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_org_position_unit_title" UNIQUE ("pssiName", "title"),
        CONSTRAINT "FK_org_position_parent"
          FOREIGN KEY ("parentId") REFERENCES "org_position"("id") ON DELETE SET NULL
      )
    `);
    // Дерево читается сверху вниз — «дай подчинённые должности» это запрос по
    // parentId, и он идёт на каждое раскрытие уровня.
    await queryRunner.query(
      `CREATE INDEX "IDX_org_position_parent" ON "org_position" ("parentId")`,
    );

    await queryRunner.query(`ALTER TABLE "account" ADD "positionId" integer`);
    await queryRunner.query(`
      ALTER TABLE "account"
      ADD CONSTRAINT "FK_account_position"
      FOREIGN KEY ("positionId") REFERENCES "org_position"("id") ON DELETE SET NULL
    `);
    // Держатели должности — запрос по positionId на каждый узел дерева.
    await queryRunner.query(
      `CREATE INDEX "IDX_account_position" ON "account" ("positionId")`,
    );

    // Пустая строка должности — то же, что её отсутствие: такую пару в дерево
    // не заводим, иначе в нём появилась бы должность без названия.
    await queryRunner.query(`
      INSERT INTO "org_position" ("title", "pssiName")
      SELECT DISTINCT btrim(a."position"), a."pssiName"
      FROM "account" a
      WHERE a."position" IS NOT NULL AND btrim(a."position") <> ''
    `);
    await queryRunner.query(`
      UPDATE "account" a
      SET "positionId" = p."id"
      FROM "org_position" p
      WHERE a."position" IS NOT NULL
        AND btrim(a."position") = p."title"
        AND a."pssiName" = p."pssiName"
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_account_position"`);
    await queryRunner.query(
      `ALTER TABLE "account" DROP CONSTRAINT "FK_account_position"`,
    );
    await queryRunner.query(`ALTER TABLE "account" DROP COLUMN "positionId"`);
    await queryRunner.query(`DROP INDEX "IDX_org_position_parent"`);
    await queryRunner.query(`DROP TABLE "org_position"`);
  }
}
