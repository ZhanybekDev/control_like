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
 * Должность — ПЕРСОНАЛЬНОЕ место: на ней стоит не больше одного человека
 * (`UQ_account_position_holder`). Троим специалистам одного ПССИ отвечают три
 * должности с одним названием — по одной на каждого, — и у каждой свои
 * подчинённые: у одного человека не бывает двух непосредственных
 * руководителей, а у общей на троих должности с подчинёнными было бы ровно
 * это. Место при этом не человек: уволился — место осталось вакантным вместе
 * со всеми, кто ему подчинён; пришёл новый с той же должностью в карточке —
 * занял его (`org/position-resolver.ts`).
 *
 * Поэтому таблица заполняется по одной строке НА КАЖДОГО сотрудника с
 * должностью, а не на каждую пару «подразделение + название», и уникальности
 * на паре нет. Подчинение (`parentId`) остаётся пустым у всех: дерево
 * подвешивает кадровик из интерфейса. Выдумывать иерархию по названиям здесь
 * нельзя: правильность такой догадки никто не проверял, а выглядела бы она
 * как факт.
 *
 * `ON DELETE SET NULL` в обеих связях: удаление должности не уносит ни
 * подчинённые должности (они становятся корнями и попадаются на глаза), ни
 * карточки сотрудников.
 *
 * От циклов база не страхует — ацикличность в SQL не выражается ограничением.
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

    // Каждому сотруднику с должностью — своё место. Пустая строка должности —
    // то же, что её отсутствие: такому человеку места не заводим, иначе в
    // дереве появилась бы должность без названия.
    //
    // Номера мест берутся из последовательности заранее, чтобы одним
    // выражением и завести строки, и прикрепить к ним карточки; связь и
    // уникальность добавляются после — на уже заполненных данных.
    await queryRunner.query(`
      WITH "placed" AS (
        SELECT a."id" AS "accountId",
               btrim(a."position") AS "title",
               a."pssiName",
               nextval(pg_get_serial_sequence('org_position', 'id')) AS "seatId"
        FROM "account" a
        WHERE a."position" IS NOT NULL AND btrim(a."position") <> ''
      ),
      "seats" AS (
        INSERT INTO "org_position" ("id", "title", "pssiName")
        SELECT "seatId", "title", "pssiName" FROM "placed"
      )
      UPDATE "account" a
      SET "positionId" = "placed"."seatId"
      FROM "placed"
      WHERE a."id" = "placed"."accountId"
    `);

    await queryRunner.query(`
      ALTER TABLE "account"
      ADD CONSTRAINT "FK_account_position"
      FOREIGN KEY ("positionId") REFERENCES "org_position"("id") ON DELETE SET NULL
    `);
    // Одно место — один человек. Уникальный индекс служит и поиском держателя
    // по должности (запрос на каждый узел дерева), отдельный не нужен.
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_account_position_holder"
      ON "account" ("positionId")
      WHERE "positionId" IS NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "UQ_account_position_holder"`);
    await queryRunner.query(
      `ALTER TABLE "account" DROP CONSTRAINT "FK_account_position"`,
    );
    await queryRunner.query(`ALTER TABLE "account" DROP COLUMN "positionId"`);
    await queryRunner.query(`DROP INDEX "IDX_org_position_parent"`);
    await queryRunner.query(`DROP TABLE "org_position"`);
  }
}
