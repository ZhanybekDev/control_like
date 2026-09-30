import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Кабинеты — справочник комнат, между которыми идёт переписка.
 *
 * Чат в системе не личный: пишет кабинет кабинету («каб. 3 ↔ каб. 10»), и
 * переписку пары видят все, кто в этих двух кабинетах сидит. Поэтому кабинет —
 * отдельная сущность, а не узел оргструктуры: подчинённость про должности, а
 * кабинет про то, в какую дверь нести бумагу.
 *
 * Номер уникален без учёта регистра («3а» и «3А» — одна дверь). Порядок в
 * списках — естественная сортировка номеров в коде, отдельной колонки нет.
 *
 * Человек сидит ровно в одном кабинете или ни в одном: `account.cabinetId`.
 * `ON DELETE SET NULL` здесь — страховка базы; удалить кабинет, где кто-то
 * сидит или есть переписка, не даёт `CabinetsService` с понятной причиной.
 */
export class CreateCabinets1788000000000 implements MigrationInterface {
  name = 'CreateCabinets1788000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "cabinet" (
        "id" SERIAL NOT NULL,
        "number" character varying(20) NOT NULL,
        "name" character varying(120) NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_cabinet" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_cabinet_number" ON "cabinet" (lower("number"))`,
    );

    await queryRunner.query(`ALTER TABLE "account" ADD "cabinetId" integer`);
    await queryRunner.query(`
      ALTER TABLE "account" ADD CONSTRAINT "FK_account_cabinet"
        FOREIGN KEY ("cabinetId") REFERENCES "cabinet"("id") ON DELETE SET NULL
    `);
    // «Кто сидит в кабинете» — запрос каждой отправки сообщения (получатели
    // уведомлений) и каждого открытия сведений о чате.
    await queryRunner.query(
      `CREATE INDEX "IDX_account_cabinet" ON "account" ("cabinetId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_account_cabinet"`);
    await queryRunner.query(
      `ALTER TABLE "account" DROP CONSTRAINT "FK_account_cabinet"`,
    );
    await queryRunner.query(`ALTER TABLE "account" DROP COLUMN "cabinetId"`);
    await queryRunner.query(`DROP TABLE "cabinet"`);
  }
}
