import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Проверка лайков убрана: мониторинг показывает только посты аккаунта компании
 * и комментарии под ними (официальный API).
 *
 * Уходят снимок лайкнувших (`likers`, `likersFetched`, `totalLikes`), время
 * проверки лайков (`lastCheckedAt`), история лайков (`monitored_post_snapshot`)
 * и приватный pk публикации (`mediaId`) — его требовал только запрос
 * лайкнувших по cookie-сессии.
 *
 * ВНИМАНИЕ: миграция необратимо удаляет лайкнувших и историю лайков. `down`
 * восстанавливает структуру, но не данные: лайковые колонки возвращаются с
 * умолчаниями, история — пустой. Вычислимый `mediaId` пересчитывается из
 * `shortcode`. Вернуть сами лайки можно только из дампа, снятого до выката.
 */
export class DropMonitoredPostLikes1793500000000 implements MigrationInterface {
  name = 'DropMonitoredPostLikes1793500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "monitored_post_snapshot"`);
    for (const column of [
      'likers',
      'likersFetched',
      'totalLikes',
      'lastCheckedAt',
      'mediaId',
    ]) {
      await queryRunner.query(
        `ALTER TABLE "monitored_post" DROP COLUMN "${column}"`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "monitored_post" ADD "totalLikes" integer NOT NULL DEFAULT 0`,
    );
    await queryRunner.query(
      `ALTER TABLE "monitored_post" ADD "likersFetched" integer NOT NULL DEFAULT 0`,
    );
    await queryRunner.query(
      `ALTER TABLE "monitored_post" ADD "likers" jsonb NOT NULL DEFAULT '[]'`,
    );
    await queryRunner.query(
      `ALTER TABLE "monitored_post" ADD "lastCheckedAt" TIMESTAMP`,
    );

    // В прежней схеме `mediaId` — NOT NULL без умолчания: на непустой таблице
    // такую колонку сразу не добавить. Сначала nullable, затем значение из
    // `shortcode` по каждой строке, и только потом ограничение.
    await queryRunner.query(
      `ALTER TABLE "monitored_post" ADD "mediaId" character varying`,
    );
    const rows = (await queryRunner.query(
      `SELECT "id", "shortcode" FROM "monitored_post"`,
    )) as { id: number; shortcode: string }[];
    for (const row of rows) {
      await queryRunner.query(
        `UPDATE "monitored_post" SET "mediaId" = $1 WHERE "id" = $2`,
        [shortcodeToMediaId(row.shortcode), row.id],
      );
    }
    await queryRunner.query(
      `ALTER TABLE "monitored_post" ALTER COLUMN "mediaId" SET NOT NULL`,
    );

    await queryRunner.query(
      `CREATE TABLE "monitored_post_snapshot" (
        "id" SERIAL NOT NULL,
        "monitoredPostId" integer NOT NULL,
        "totalLikes" integer NOT NULL,
        "commentCount" integer NOT NULL,
        "capturedAt" TIMESTAMP NOT NULL,
        CONSTRAINT "PK_monitored_post_snapshot" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_monitored_post_snapshot_post" ON "monitored_post_snapshot" ("monitoredPostId")`,
    );
    await queryRunner.query(
      `ALTER TABLE "monitored_post_snapshot" ADD CONSTRAINT "FK_monitored_post_snapshot_post" FOREIGN KEY ("monitoredPostId") REFERENCES "monitored_post"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }
}

// Копия алгоритма из удалённого `instagram.util.shortcodeToMediaId`, а не
// импорт: миграция обязана работать и после того, как код приложения его
// лишился. Shortcode — URL-safe base64 приватного pk публикации.
const SHORTCODE_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const SHORTCODE_BASE = 64n;

function shortcodeToMediaId(shortcode: string): string {
  let id = 0n;
  for (const char of shortcode) {
    const value = SHORTCODE_ALPHABET.indexOf(char);
    if (value === -1) {
      throw new Error(
        `Недопустимый символ «${char}» в shortcode ${shortcode}: mediaId не вычислить`,
      );
    }
    id = id * SHORTCODE_BASE + BigInt(value);
  }
  return id.toString();
}
