import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Признак «люди этой роли сдают КПД».
 *
 * До сих пор отчёт ждали от каждого, кто отметил день, — потому что других
 * вариантов система не знала. Но должности бывают разные: водитель или охранник
 * приходит и уходит так же, а рассказывать в конце дня ему нечего. Их молчание
 * попадало в «Без отчёта» наравне с теми, кто действительно не написал, и
 * утренний вопрос уходил им каждый раз.
 *
 * Значение по умолчанию — `true`, и это важнее, чем кажется: выкат не должен
 * менять поведение ни для одной существующей роли. Кто не сдаёт КПД, решает
 * администратор, снимая галочку осознанно.
 */
export class AddRoleWritesKpd1786600000000 implements MigrationInterface {
  name = 'AddRoleWritesKpd1786600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "role" ADD "writesKpd" boolean NOT NULL DEFAULT true`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "role" DROP COLUMN "writesKpd"`);
  }
}
