import { MigrationInterface, QueryRunner } from 'typeorm';

// Учёт прихода и ухода: сотрудник отмечается живым селфи из меню бота, вечером
// закрывает день отчётом.
//
// Времена — timestamptz, в отличие от остальной схемы на наивном timestamp: по ним
// считают рабочие часы, а устройство сотрудника может стоять в любом поясе.
//
// Частичный уникальный индекс `one_open_shift` — главное в этой миграции. Он на
// уровне базы не даёт открыть вторую смену, пока первая не закрыта, поэтому двойной
// тап и два параллельных запроса не плодят дубли без блокировок в коде.
export class CreateShift1784800000000 implements MigrationInterface {
  name = 'CreateShift1784800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "shift" (
        "id"            SERIAL PRIMARY KEY,
        "accountId"     INTEGER NOT NULL REFERENCES "account"("id") ON DELETE CASCADE,
        "checkinAt"     TIMESTAMPTZ NOT NULL DEFAULT now(),
        "checkinLat"    DOUBLE PRECISION,
        "checkinLon"    DOUBLE PRECISION,
        "checkinAcc"    REAL,
        "checkinPhoto"  TEXT NOT NULL,
        "checkinIp"     INET,
        "checkoutAt"    TIMESTAMPTZ,
        "checkoutLat"   DOUBLE PRECISION,
        "checkoutLon"   DOUBLE PRECISION,
        "checkoutIp"    INET,
        "report"        TEXT,
        "flags"         TEXT[] NOT NULL DEFAULT '{}',
        "createdAt"     TIMESTAMP NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "one_open_shift"
        ON "shift" ("accountId") WHERE "checkoutAt" IS NULL
    `);

    // Выборки панели всегда идут по дню прихода.
    await queryRunner.query(
      `CREATE INDEX "shift_checkinAt_idx" ON "shift" ("checkinAt" DESC)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "shift"`);
  }
}
