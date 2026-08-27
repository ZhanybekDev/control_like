import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Съёмка при приходе возвращается: решение убрать её отменено.
 *
 * Колонка `nullable`, а не `NOT NULL`, каким она была до сноса. За сутки без
 * съёмки успели появиться смены без кадра, и `NOT NULL` на них просто не
 * встанет; заполнять их пустой строкой значило бы завести второе представление
 * состояния «кадра нет». Обязательность кадра для НОВЫХ отметок держит проверка
 * на входе — там ей и место, потому что это правило приёма, а не свойство
 * хранимых данных.
 *
 * Файлы кадров, снятых до сноса, не возвращаются: их физически нет. Каталог жил
 * внутри контейнера без тома, и они исчезли при первой же пересборке — тот
 * дефект чинится этой же задачей, томом `attendance_photos` в docker-compose.
 */
export class RestoreShiftPhoto1785900000000 implements MigrationInterface {
  name = 'RestoreShiftPhoto1785900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "shift" ADD "checkinPhoto" text`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "shift" DROP COLUMN "checkinPhoto"`);
  }
}
