import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Текстовые снимки названия остаются для старых интеграций, но источником
 * истины служит ссылка на config_option. После прежних ручных переименований
 * снимки могли разойтись с ней.
 */
export class SyncSubdivisionNames1793221000000
  implements MigrationInterface
{
  name = 'SyncSubdivisionNames1793221000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      UPDATE account a
      SET "pssiName" = c.value
      FROM config_option c
      WHERE c.id = a."subdivisionId"
        AND c.category = 'subdivision'
        AND a."pssiName" IS DISTINCT FROM c.value
    `);
    await q.query(`
      UPDATE org_position p
      SET "pssiName" = c.value
      FROM config_option c
      WHERE c.id = p."subdivisionId"
        AND c.category = 'subdivision'
        AND p."pssiName" IS DISTINCT FROM c.value
    `);
  }

  async down(): Promise<void> {
    // Каноническое название нельзя безопасно превратить обратно в неизвестный
    // устаревший снимок, поэтому откат намеренно не меняет данные.
  }
}
