import { MigrationInterface, QueryRunner } from 'typeorm';

interface LegacyPinRow {
  id: number;
  pin: string;
}

// Таблицы, у которых был ПИН сотрудника и есть своя колонка даты рождения.
const TABLES_WITH_PIN = ['account', 'account_submission'] as const;

const EARLIEST_BIRTH_YEAR = 1900;

/**
 * ПИН сотрудника удаляется: вход теперь по номеру телефона, дата рождения —
 * отдельное поле.
 *
 * Перед удалением колонки дата рождения, зашифрованная в настоящем ПИНе, переносится
 * в `birthDate` — но только там, где та пуста: заполненную дату правили руками, и
 * она главнее. Временные ПИНы (`00` + номер телефона) даты не несут и не трогаются.
 *
 * Вместо уникальности ПИНа появляется частичный индекс по телефону действующих
 * карточек — вход ищет именно так. Уникальным он не сделан намеренно: дубли
 * номеров уже есть в данных, и миграция, падающая на них, уронила бы выкатку.
 *
 * `down` возвращает колонки и ограничение пустыми: значения ПИНов не
 * восстанавливаются — их больше негде взять.
 */
export class RemoveEmployeePin1793400000000 implements MigrationInterface {
  name = 'RemoveEmployeePin1793400000000';

  /**
   * Дата рождения из настоящего ПИНа: первая цифра 1 или 2, цифры 2–9 — дата в
   * виде ДДММГГГГ. Реальная дата не раньше 1900 года и не в будущем, иначе `null`.
   *
   * Копия правила из удалённого модуля ПИНа, а не импорт: миграция обязана
   * работать и после того, как модуля не стало. Статический метод, а не
   * отдельная экспортируемая функция: TypeORM считает миграцией каждый экспорт
   * файла из папки миграций и упал бы на функции.
   */
  static birthDateOfLegacyPin(pin: string, today: Date): string | null {
    if (!/^[12]\d{13}$/.test(pin)) return null;

    const dayPart = pin.slice(1, 3);
    const monthPart = pin.slice(3, 5);
    const yearPart = pin.slice(5, 9);
    const [day, month, year] = [dayPart, monthPart, yearPart].map(Number);

    const date = new Date(Date.UTC(year, month - 1, day));
    const isRealDate =
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day;
    if (
      !isRealDate ||
      year < EARLIEST_BIRTH_YEAR ||
      date.getTime() > today.getTime()
    ) {
      return null;
    }
    return `${yearPart}-${monthPart}-${dayPart}`;
  }

  async up(q: QueryRunner): Promise<void> {
    const today = new Date();
    for (const table of TABLES_WITH_PIN) {
      const rows = (await q.query(
        `SELECT "id", "pin" FROM "${table}"
         WHERE "birthDate" IS NULL AND "pin" ~ '^[12][0-9]{13}$'`,
      )) as LegacyPinRow[];
      for (const row of rows) {
        const birthDate = RemoveEmployeePin1793400000000.birthDateOfLegacyPin(
          row.pin,
          today,
        );
        if (birthDate === null) continue;
        await q.query(
          `UPDATE "${table}" SET "birthDate" = $1
           WHERE "id" = $2 AND "birthDate" IS NULL`,
          [birthDate, row.id],
        );
      }
    }

    await q.query(`ALTER TABLE "account" DROP CONSTRAINT "UQ_account_pin"`);
    await q.query(`ALTER TABLE "account" DROP COLUMN "pin"`);
    await q.query(`ALTER TABLE "account_submission" DROP COLUMN "pin"`);
    await q.query(
      `CREATE INDEX "IDX_account_phone_active" ON "account" ("phone") WHERE "isActive"`,
    );
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP INDEX "IDX_account_phone_active"`);
    await q.query(
      `ALTER TABLE "account_submission" ADD COLUMN "pin" character varying NULL`,
    );
    await q.query(
      `ALTER TABLE "account" ADD COLUMN "pin" character varying NULL`,
    );
    await q.query(
      `ALTER TABLE "account" ADD CONSTRAINT "UQ_account_pin" UNIQUE ("pin")`,
    );
  }
}
