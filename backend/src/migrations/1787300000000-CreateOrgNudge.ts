import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Журнал оповещений руководителя — он же основание для паузы между повторами.
 *
 * Кнопка «Оповестить» шлёт человеку личное сообщение в Telegram. Без паузы
 * директор, нажавший её трижды подряд, присылает подчинённому три одинаковых
 * сообщения, и следующее такое же он уже не прочитает.
 *
 * Таблица, а не Map в памяти процесса. Причины две. Память умирает при каждом
 * `docker compose up --build` — а деплой здесь именно пересборка контейнеров,
 * то есть пауза сбрасывалась бы ровно в тот день, когда ей пользуются. И второе:
 * «кто кого и когда дёргал» — это то, что спрашивают постфактум, а из Map
 * этого не спросить.
 *
 * Строка пишется ТОЛЬКО после успешной отправки: неудача паузы не создаёт,
 * иначе молчащий бот заодно запретил бы повторить попытку.
 *
 * `ON DELETE CASCADE` с обеих сторон: журнал оповещений уволенного сотрудника
 * никому не нужен, а `SET NULL` оставил бы строки, по которым не понять, кто
 * кого дёргал.
 */
export class CreateOrgNudge1787300000000 implements MigrationInterface {
  name = 'CreateOrgNudge1787300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "org_nudge" (
        "id" SERIAL NOT NULL,
        "senderAccountId" integer NOT NULL,
        "recipientAccountId" integer NOT NULL,
        "sentAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_org_nudge" PRIMARY KEY ("id"),
        CONSTRAINT "FK_org_nudge_sender" FOREIGN KEY ("senderAccountId")
          REFERENCES "account"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_org_nudge_recipient" FOREIGN KEY ("recipientAccountId")
          REFERENCES "account"("id") ON DELETE CASCADE
      )
    `);
    // Единственный запрос к таблице — «когда эта пара общалась в последний раз».
    // Порядок колонок повторяет его: пара в равенстве, время в сортировке.
    await queryRunner.query(`
      CREATE INDEX "IDX_org_nudge_pair_sent_at"
      ON "org_nudge" ("senderAccountId", "recipientAccountId", "sentAt" DESC)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "org_nudge"`);
  }
}
