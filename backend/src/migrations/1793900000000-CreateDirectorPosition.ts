import { MigrationInterface, QueryRunner } from 'typeorm';

const DIRECTOR = 'Директор';
const CENTRAL = 'Центральный аппарат';
const DEPUTY = 'Директордун орун басары';

/**
 * Вершина оргструктуры — должность «Директор», одна на организацию.
 *
 * - «Директор» появляется в справочнике должностей «Конфигурации»: карточка
 *   сотрудника выбирает должность оттуда, и человек, которому её проставят,
 *   сядет на это место (`org/position-resolver.ts`).
 * - Место заводится вакантным в «Центральном аппарате», корнем.
 * - Частичный уникальный индекс `UQ_org_position_director` не даёт завести
 *   второе место с этим названием — ни из карточки, ни кнопкой «Добавить
 *   должность», ни гонкой двух запросов. Вместе с «одно место — один человек»
 *   это и есть «директор только один».
 * - Места замов («Директордун орун басары» в «Центральном аппарате»)
 *   подчиняются директору — только те, что ещё стоят корнями: подчинение,
 *   которое кто-то уже настроил руками, не трогается.
 *
 * `down` возвращает замов в корни, снимает индекс и удаляет место директора,
 * если на нём никто не сидит, и вариант справочника, если его не носит ни одна
 * карточка: человека, которого уже назначили директором, откат с места не
 * снимает.
 */
export class CreateDirectorPosition1793900000000 implements MigrationInterface {
  name = 'CreateDirectorPosition1793900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const existing = (await queryRunner.query(
      `SELECT count(*)::int AS "count" FROM "org_position" WHERE "title" = $1`,
      [DIRECTOR],
    )) as { count: number }[];
    if (existing[0].count > 1) {
      // Индекс на таких данных не построится; какое из мест оставить, решает
      // человек, а не миграция.
      throw new Error(
        `Мест «${DIRECTOR}» уже ${existing[0].count} — оставьте одно и повторите`,
      );
    }

    await queryRunner.query(
      `INSERT INTO "config_option" ("category", "value")
       VALUES ('position', $1)
       ON CONFLICT ("category", "value") DO NOTHING`,
      [DIRECTOR],
    );
    // На проде у `org_position` есть обязательная ссылка на подразделение
    // справочника `subdivisionId` (миграции ветки подразделений прогнаны там
    // раньше, чем код влит в main). Её нет в свежей базе CI — поэтому колонка
    // проверяется, а не предполагается. Подразделения в справочнике нет —
    // отказ с понятным текстом, а не NOT NULL посреди выкатки.
    const [linked] = (await queryRunner.query(
      `SELECT EXISTS (
         SELECT 1 FROM information_schema.columns
         WHERE table_schema = current_schema()
           AND table_name = 'org_position' AND column_name = 'subdivisionId'
       ) AS "linked"`,
    )) as { linked: boolean }[];
    if (linked.linked) {
      const [unit] = (await queryRunner.query(
        `SELECT "id" FROM "config_option"
         WHERE "category" = 'subdivision' AND "value" = $1`,
        [CENTRAL],
      )) as { id: number }[];
      if (unit === undefined) {
        throw new Error(
          `В справочнике подразделений нет «${CENTRAL}» — место директора не к чему привязать`,
        );
      }
      await queryRunner.query(
        `INSERT INTO "org_position" ("title", "pssiName", "parentId", "subdivisionId")
         SELECT $1::varchar, $2::varchar, NULL, $3::int
         WHERE NOT EXISTS (SELECT 1 FROM "org_position" WHERE "title" = $1::varchar)`,
        [DIRECTOR, CENTRAL, unit.id],
      );
    } else {
      await queryRunner.query(
        `INSERT INTO "org_position" ("title", "pssiName", "parentId")
         SELECT $1::varchar, $2::varchar, NULL
         WHERE NOT EXISTS (SELECT 1 FROM "org_position" WHERE "title" = $1::varchar)`,
        [DIRECTOR, CENTRAL],
      );
    }
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_org_position_director"
      ON "org_position" ("title")
      WHERE "title" = '${DIRECTOR}'
    `);
    await queryRunner.query(
      `UPDATE "org_position" p
       SET "parentId" = d."id"
       FROM "org_position" d
       WHERE d."title" = $1
         AND p."title" = $2 AND p."pssiName" = $3
         AND p."parentId" IS NULL`,
      [DIRECTOR, DEPUTY, CENTRAL],
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "org_position" p
       SET "parentId" = NULL
       FROM "org_position" d
       WHERE d."title" = $1 AND p."parentId" = d."id"
         AND p."title" = $2 AND p."pssiName" = $3`,
      [DIRECTOR, DEPUTY, CENTRAL],
    );
    await queryRunner.query(`DROP INDEX "UQ_org_position_director"`);
    await queryRunner.query(
      `DELETE FROM "org_position" p
       WHERE p."title" = $1
         AND NOT EXISTS (SELECT 1 FROM "account" a WHERE a."positionId" = p."id")`,
      [DIRECTOR],
    );
    await queryRunner.query(
      `DELETE FROM "config_option" o
       WHERE o."category" = 'position' AND o."value" = $1
         AND NOT EXISTS (SELECT 1 FROM "account" a WHERE a."position" = $1)`,
      [DIRECTOR],
    );
  }
}
