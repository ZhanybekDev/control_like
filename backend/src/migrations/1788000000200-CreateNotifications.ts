import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Центр уведомлений — колокольчик в шапке.
 *
 * Одна таблица на все контуры (чат и задачи сейчас, договоры и КПД потом):
 * колокольчик один, и считать его бейдж из пяти разных мест значило бы пять
 * способов ошибиться.
 *
 * `groupKey` склеивает поток однотипных событий в одну строку: десять
 * сообщений треда — одно уведомление «каб. 3 · 10 новых», а не десять.
 * Склейка держится уникальным частичным индексом по НЕПРОЧИТАННЫМ строкам:
 * прочитал — следующее сообщение открывает новую строку, а старая остаётся в
 * истории. Без `groupKey` событие не склеивается (назначенная задача).
 *
 * Заголовок и текст пишутся готовыми, на языке получателя в момент события:
 * те же строки уходят в Web Push и в Telegram, собирать их трижды незачем.
 *
 * `tgDigestDueAt` / `tgDigestSentAt` — отложенный дубль в Telegram тому, кого
 * не было в сети. Срок в строке, а не таймер в памяти: деплой не должен
 * терять обещанные напоминания.
 */
export class CreateNotifications1788000000200 implements MigrationInterface {
  name = 'CreateNotifications1788000000200';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "notification" (
        "id" SERIAL NOT NULL,
        "userId" integer NOT NULL,
        "kind" character varying(32) NOT NULL,
        "groupKey" character varying(64),
        "title" character varying(200) NOT NULL,
        "body" text NOT NULL DEFAULT '',
        "link" character varying(300) NOT NULL,
        "count" integer NOT NULL DEFAULT 1,
        "readAt" TIMESTAMP WITH TIME ZONE,
        "tgDigestDueAt" TIMESTAMP WITH TIME ZONE,
        "tgDigestSentAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_notification" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_notification_count" CHECK ("count" > 0),
        CONSTRAINT "FK_notification_user" FOREIGN KEY ("userId")
          REFERENCES "user"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_notification_open_group" ON "notification" ("userId", "groupKey")
      WHERE "readAt" IS NULL AND "groupKey" IS NOT NULL
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_notification_user_updated" ON "notification" ("userId", "updatedAt" DESC)`,
    );
    await queryRunner.query(`
      CREATE INDEX "IDX_notification_digest_due" ON "notification" ("tgDigestDueAt")
      WHERE "tgDigestDueAt" IS NOT NULL AND "tgDigestSentAt" IS NULL AND "readAt" IS NULL
    `);

    await queryRunner.query(`
      CREATE TABLE "push_subscription" (
        "id" SERIAL NOT NULL,
        "userId" integer NOT NULL,
        "endpoint" character varying(1000) NOT NULL,
        "p256dh" character varying(200) NOT NULL,
        "auth" character varying(100) NOT NULL,
        "userAgent" character varying(300),
        "lastSuccessAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_push_subscription" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_push_subscription_endpoint" UNIQUE ("endpoint"),
        CONSTRAINT "FK_push_subscription_user" FOREIGN KEY ("userId")
          REFERENCES "user"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_push_subscription_user" ON "push_subscription" ("userId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "push_subscription"`);
    await queryRunner.query(`DROP TABLE "notification"`);
  }
}
