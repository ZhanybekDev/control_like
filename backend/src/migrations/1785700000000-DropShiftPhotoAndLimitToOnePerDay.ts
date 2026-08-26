import { MigrationInterface, QueryRunner } from 'typeorm';
import { APP_TIME_ZONE } from '../common/time.constants';

interface DuplicateRow {
  accountId: number;
  workDate: string;
  count: string;
}

/**
 * Съёмку при приходе убрали, отметка стала одной за календарный день.
 *
 * `workDate` — хранимая колонка, а не выражение в индексе: уникальный индекс по
 * `(accountId, timezone('Asia/Bishkek', "checkinAt")::date)` не создать, потому
 * что `timezone(text, timestamptz)` в Postgres помечена STABLE, а не IMMUTABLE.
 * Хранимое значение заполняет сервер — он и так знает зону приложения.
 *
 * `checkinPhoto` удаляется вместе с файлами кадров: биометрию сотрудников не
 * хранят без надобности. Файлы миграция не трогает — она идёт в транзакции, а
 * удаление файла не откатывается; каталог чистится отдельной командой (см.
 * docs/ARCHITECTURE.md).
 */
export class DropShiftPhotoAndLimitToOnePerDay1785700000000 implements MigrationInterface {
  name = 'DropShiftPhotoAndLimitToOnePerDay1785700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "shift" ADD COLUMN "workDate" date`);
    await queryRunner.query(
      `UPDATE "shift" SET "workDate" = ("checkinAt" AT TIME ZONE $1)::date`,
      [APP_TIME_ZONE],
    );

    // До уникального индекса — проверка. Если у кого-то уже две смены за день,
    // индекс не встанет, и выбирать, какую из них удалить, миграция права не
    // имеет: это чей-то рабочий день.
    const duplicates = (await queryRunner.query(
      `SELECT "accountId", "workDate"::text AS "workDate", count(*)::text AS count
       FROM "shift" GROUP BY "accountId", "workDate" HAVING count(*) > 1
       ORDER BY "workDate"`,
    )) as DuplicateRow[];
    if (duplicates.length > 0) {
      const listed = duplicates
        .map((row) => `аккаунт ${row.accountId}, ${row.workDate}: ${row.count}`)
        .join('; ');
      throw new Error(
        `Нельзя ограничить учёт одной сменой в сутки: смены уже задвоены (${listed}). ` +
          'Разберите их вручную и повторите миграцию — удалять чужой рабочий день автоматически нельзя.',
      );
    }

    await queryRunner.query(
      `ALTER TABLE "shift" ALTER COLUMN "workDate" SET NOT NULL`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "one_shift_per_day" ON "shift" ("accountId", "workDate")`,
    );
    await queryRunner.query(`ALTER TABLE "shift" DROP COLUMN "checkinPhoto"`);
  }

  /**
   * Откат возвращает колонку, но НЕ кадры: файлы удалены, и делать вид, что
   * откат их вернёт, нельзя. Пустая строка — единственное честное значение для
   * NOT NULL колонки, которой нечем заполниться.
   */
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "shift" ADD COLUMN "checkinPhoto" text NOT NULL DEFAULT ''`,
    );
    await queryRunner.query(
      `ALTER TABLE "shift" ALTER COLUMN "checkinPhoto" DROP DEFAULT`,
    );
    await queryRunner.query(`DROP INDEX "one_shift_per_day"`);
    await queryRunner.query(`ALTER TABLE "shift" DROP COLUMN "workDate"`);
  }
}
