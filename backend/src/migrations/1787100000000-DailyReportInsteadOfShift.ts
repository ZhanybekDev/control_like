import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Учёт рабочего дня заменяется ежедневным КПД.
 *
 * Отметок прихода и ухода больше нет: ни кадра с камеры, ни геопозиции, ни
 * времени. Остаётся одно — текст за календарный день. Поэтому от таблицы смен
 * остаются только сотрудник, день и отчёт, а сама она называется тем, чем стала.
 *
 * ВНИМАНИЕ: миграция необратимо удаляет времена прихода и ухода, координаты, IP
 * и пути к кадрам. `down` восстанавливает структуру, но не данные — вернуть их
 * можно только из дампа, снятого до выката. Так честнее, чем создавать
 * видимость отката.
 *
 * Файлы кадров с диска эта миграция не трогает: база о них знает только путь, а
 * удаление файлов — работа развёртывания.
 */
export class DailyReportInsteadOfShift1787100000000 implements MigrationInterface {
  name = 'DailyReportInsteadOfShift1787100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Смена без отчёта означала «человек отметился, но КПД не написал». Без
    // времён от неё остаётся пустая строка, а «КПД нет» теперь выражается
    // отсутствием записи — второе представление того же состояния только
    // сбивало бы счётчики.
    await queryRunner.query(
      `DELETE FROM "shift" WHERE "report" IS NULL OR btrim("report") = ''`,
    );

    // Индексы, державшие открытую смену и поиск по времени прихода.
    await queryRunner.query(`DROP INDEX IF EXISTS "one_open_shift"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "shift_checkinAt_idx"`);

    // «Правил администратор» — единственный флаг про сам КПД, а не про учёт
    // времени, и он переживает отмену учёта: руководитель по-прежнему должен
    // отличать свою правку от авторского текста. Переезжает из массива флагов
    // в отдельную колонку, пока массив ещё на месте.
    await queryRunner.query(
      `ALTER TABLE "shift" ADD "editedByAdmin" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `UPDATE "shift" SET "editedByAdmin" = true WHERE 'edited' = ANY("flags")`,
    );

    for (const column of [
      'checkinAt',
      'checkinPhoto',
      'checkinLat',
      'checkinLon',
      'checkinAcc',
      'checkinIp',
      'checkoutAt',
      'checkoutLat',
      'checkoutLon',
      'checkoutIp',
      'flags',
    ]) {
      await queryRunner.query(`ALTER TABLE "shift" DROP COLUMN "${column}"`);
    }

    // Запись существует только вместе с текстом — теперь это можно потребовать.
    await queryRunner.query(
      `ALTER TABLE "shift" ALTER COLUMN "report" SET NOT NULL`,
    );

    await queryRunner.query(`ALTER TABLE "shift" RENAME TO "daily_report"`);
    await queryRunner.query(
      `ALTER INDEX "one_shift_per_day" RENAME TO "one_report_per_day"`,
    );
    // Первичный ключ переименование таблицы не задевает, а имя `shift_pkey`
    // пережило бы саму сущность и всплывало бы в каждой ошибке уникальности.
    await queryRunner.query(
      `ALTER INDEX "shift_pkey" RENAME TO "daily_report_pkey"`,
    );

    // Графики подразделений задавали время напоминаний и границу опоздания.
    // Опозданий больше нет, а напоминание одно и его время лежит в расписании
    // рассылок — второму месту для того же числа взяться неоткуда.
    await queryRunner.query(`DROP TABLE "shift_schedule"`);

    // Рассылки «отметься» и «заверши день» вместе с подписками на них.
    await queryRunner.query(
      `DELETE FROM "role_permission" WHERE "permission" IN ('mail.checkin', 'mail.workday_end')`,
    );
    await queryRunner.query(
      `DELETE FROM "mailing_template" WHERE "code" IN ('mail.checkin', 'mail.workday_end')`,
    );
    await queryRunner.query(
      `DELETE FROM "mailing_schedule" WHERE "mailing" IN ('mail.checkin', 'mail.workday_end')`,
    );

    // Раздел прав переименован вслед за модулем: «Активность» с учётом смен
    // стала «КПД». Права выданы ролям строками, поэтому их правит UPDATE, а не
    // перевыдача — иначе роли молча потеряли бы доступ к разделу.
    await queryRunner.query(
      `UPDATE "role_permission" SET "permission" = 'kpd.view' WHERE "permission" = 'attendance.view'`,
    );
    await queryRunner.query(
      `UPDATE "role_permission" SET "permission" = 'kpd.manage' WHERE "permission" = 'attendance.manage'`,
    );

    // Напоминание про КПД переезжает с утра на конец рабочего дня: спрашивать
    // надо, пока человек ещё на работе и помнит день. Правится в интерфейсе,
    // здесь только новое умолчание для тех, кто время не менял.
    await queryRunner.query(
      `UPDATE "mailing_schedule" SET "sendAt" = '17:30' WHERE "mailing" = 'mail.kpd' AND "sendAt" = '09:00'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER INDEX "daily_report_pkey" RENAME TO "shift_pkey"`,
    );
    await queryRunner.query(
      `ALTER INDEX "one_report_per_day" RENAME TO "one_shift_per_day"`,
    );
    await queryRunner.query(`ALTER TABLE "daily_report" RENAME TO "shift"`);
    await queryRunner.query(
      `ALTER TABLE "shift" ALTER COLUMN "report" DROP NOT NULL`,
    );

    // Время прихода было NOT NULL. Восстановить его нечем, поэтому колонка
    // возвращается с умолчанием `now()`: у старых строк там будет момент
    // отката, а не настоящий приход. Настоящие значения — только из дампа.
    await queryRunner.query(
      `ALTER TABLE "shift" ADD "checkinAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`,
    );
    await queryRunner.query(`ALTER TABLE "shift" ADD "checkinPhoto" text`);
    await queryRunner.query(
      `ALTER TABLE "shift" ADD "checkinLat" double precision`,
    );
    await queryRunner.query(
      `ALTER TABLE "shift" ADD "checkinLon" double precision`,
    );
    await queryRunner.query(`ALTER TABLE "shift" ADD "checkinAcc" real`);
    await queryRunner.query(`ALTER TABLE "shift" ADD "checkinIp" inet`);
    await queryRunner.query(
      `ALTER TABLE "shift" ADD "checkoutAt" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "shift" ADD "checkoutLat" double precision`,
    );
    await queryRunner.query(
      `ALTER TABLE "shift" ADD "checkoutLon" double precision`,
    );
    await queryRunner.query(`ALTER TABLE "shift" ADD "checkoutIp" inet`);
    await queryRunner.query(
      `ALTER TABLE "shift" ADD "flags" text array NOT NULL DEFAULT '{}'`,
    );
    await queryRunner.query(
      `UPDATE "shift" SET "flags" = ARRAY['edited'] WHERE "editedByAdmin" = true`,
    );
    await queryRunner.query(`ALTER TABLE "shift" DROP COLUMN "editedByAdmin"`);
    await queryRunner.query(
      `CREATE INDEX "shift_checkinAt_idx" ON "shift" ("checkinAt")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "one_open_shift" ON "shift" ("accountId") WHERE "checkoutAt" IS NULL`,
    );

    await queryRunner.query(`CREATE TABLE "shift_schedule" (
      "id" SERIAL NOT NULL,
      "subdivision" character varying NOT NULL,
      "workdayStart" character varying NOT NULL,
      "workdayEnd" character varying NOT NULL,
      "autoCloseHours" integer NOT NULL,
      "officeLat" double precision,
      "officeLon" double precision,
      "officeRadiusM" integer,
      "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
      "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
      CONSTRAINT "shift_schedule_pkey" PRIMARY KEY ("id"),
      CONSTRAINT "shift_schedule_subdivision_key" UNIQUE ("subdivision")
    )`);

    await queryRunner.query(
      `UPDATE "mailing_schedule" SET "sendAt" = '09:00' WHERE "mailing" = 'mail.kpd' AND "sendAt" = '17:30'`,
    );
    await queryRunner.query(
      `UPDATE "role_permission" SET "permission" = 'attendance.view' WHERE "permission" = 'kpd.view'`,
    );
    await queryRunner.query(
      `UPDATE "role_permission" SET "permission" = 'attendance.manage' WHERE "permission" = 'kpd.manage'`,
    );
  }
}
