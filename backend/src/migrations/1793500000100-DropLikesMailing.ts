import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Рассылка «Напоминание поставить лайк» (`mail.likes`) убрана вместе с
 * проверкой лайков: подписки ролей на неё и переписанный администратором текст.
 *
 * Без удаления подписок сохранение прав роли падало бы на «Неизвестные права»:
 * `mail.likes` больше нет в каталоге, а строки, выданные
 * `SeedMailingSubscriptions1786100000000`, остались бы у каждой роли.
 * `mailing_schedule` не трогается: `mail.likes` никогда не была рассылкой по
 * расписанию, строки для неё там быть не может.
 *
 * `down` снова выдаёт подписку всем ролям — иначе откат кода оставил бы
 * напоминание без получателей. Свой текст шаблона, если администратор его
 * переписывал, не восстанавливается: вернётся встроенный, свой — только из
 * дампа.
 */
export class DropLikesMailing1793500000100 implements MigrationInterface {
  name = 'DropLikesMailing1793500000100';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "role_permission" WHERE "permission" = 'mail.likes'`,
    );
    await queryRunner.query(
      `DELETE FROM "mailing_template" WHERE "code" = 'mail.likes'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `INSERT INTO "role_permission" ("roleId", "permission")
       SELECT r."id", 'mail.likes' FROM "role" r
       ON CONFLICT DO NOTHING`,
    );
  }
}
