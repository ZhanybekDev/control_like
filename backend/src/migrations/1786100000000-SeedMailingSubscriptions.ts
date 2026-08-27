import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Подписки на рассылки: выкатка НЕ меняет того, что получают люди.
 *
 * Это главный риск задачи. Если раздать подписки «по умолчанию никому», письма
 * тихо перестанут приходить, и никто не свяжет это с выкаткой: рассылки
 * ежедневные, отсутствие письма выглядит как «сегодня не было повода».
 *
 * Поэтому каждая подписка выдаётся ровно тем ролям, кто её содержимое получает
 * СЕГОДНЯ:
 *
 * - сводка о договорах уходила по `contracts.manage` — её получают роли с этим
 *   правом, и только они;
 * - остальные семь рассылок сегодня идут всем подряд, значит их получают ВСЕ
 *   роли, включая роли с полным доступом: администратор получает дни рождения и
 *   сбор на подарок прямо сейчас, и отнять их молча нельзя.
 *
 * Дальше администратор снимает лишнее руками — ради этого всё и делалось.
 */
export class SeedMailingSubscriptions1786100000000 implements MigrationInterface {
  name = 'SeedMailingSubscriptions1786100000000';

  private static readonly EVERYONE = [
    'mail.birthdays',
    'mail.fund',
    'mail.checkin',
    'mail.workday_end',
    'mail.kpd',
    'mail.likes',
    'mail.comments',
  ];

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Сводка — только тем, кто её получает сегодня.
    await queryRunner.query(`
      INSERT INTO "role_permission" ("roleId", "permission")
      SELECT DISTINCT rp."roleId", 'mail.contracts'
      FROM "role_permission" rp
      WHERE rp."permission" = 'contracts.manage'
      ON CONFLICT DO NOTHING
    `);

    // Остальные — всем ролям: сегодня эти письма получают все.
    for (const mailing of SeedMailingSubscriptions1786100000000.EVERYONE) {
      await queryRunner.query(
        `
        INSERT INTO "role_permission" ("roleId", "permission")
        SELECT r."id", $1 FROM "role" r
        ON CONFLICT DO NOTHING
        `,
        [mailing],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "role_permission" WHERE "permission" LIKE 'mail.%'`,
    );
  }
}
