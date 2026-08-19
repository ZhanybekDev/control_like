import { MigrationInterface, QueryRunner } from 'typeorm';

// Одноразовая ссылка «привязать Telegram» для уже авторизованного сотрудника.
//
// До неё бот, получив /start без токена, не знал, кто пришёл, и выяснял это
// вопросами — номером, а раньше ещё и логином Instagram. Человек при этом уже
// вошёл в систему под своим аккаунтом: спрашивать его же, кто он, незачем.
// Токен кладётся в ссылку на бота и отвечает на этот вопрос сам.
//
// Срок жизни хранится рядом: ссылка, действующая вечно, — это постоянный ключ к
// чужому профилю в истории переписки.
export class AddAccountTelegramLinkToken1785200000000 implements MigrationInterface {
  name = 'AddAccountTelegramLinkToken1785200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account" ADD COLUMN "telegramLinkToken" VARCHAR`,
    );
    await queryRunner.query(
      `ALTER TABLE "account" ADD COLUMN "telegramLinkTokenExpiresAt" TIMESTAMP`,
    );
    // Токен ищется ботом по точному совпадению и обязан указывать на одного.
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_account_telegram_link_token" ON "account" ("telegramLinkToken")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "UQ_account_telegram_link_token"`);
    await queryRunner.query(
      `ALTER TABLE "account" DROP COLUMN "telegramLinkTokenExpiresAt"`,
    );
    await queryRunner.query(
      `ALTER TABLE "account" DROP COLUMN "telegramLinkToken"`,
    );
  }
}
