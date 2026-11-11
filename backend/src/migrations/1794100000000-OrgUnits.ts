import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Оргструктура из блоков-подразделений (решение владельца, 2026-11-11):
 * таблица `org_unit`, начальная структура по схеме приказа «Штат и структура
 * 16.10.26» (приложения 2 и 3).
 *
 * Блок — это должности (`org_unit.positions`, значения справочника
 * «Конфигурация → Должность»): сотрудник ЦА с такой должностью в карточке
 * стоит в блоке сам, сменил должность — переехал сам. Должности блока берутся
 * из справочника по началу названия («Персоналды башкаруу бөлүмүнүн …» — все
 * должности отдела кадров).
 *
 * `account.orgUnitId` — ручное закрепление, только для исключений: одна и та
 * же должность у двух блоков. Так сейчас у замов — у обоих «Директордун орун
 * басары», и кто в каком блоке, закрепляется по имени. Не нашёлся зам по имени
 * — закрепления нет, человек «без блока», миграция не падает.
 *
 * Права раздела `org` (`org.view`, `org.manage`, `org.notify`) сняты с ролей:
 * раздела больше нет в каталоге — схему правит `configuration.manage`, людей
 * в блоки ставит `accounts.manage`.
 *
 * `down` удаляет поле и таблицу.
 */

const CENTRAL = 'Центральный аппарат';

interface Seed {
  key: string;
  name: string;
  kind: 'leadership' | 'unit' | 'territorial';
  parent: string | null;
  quota: number | null;
  /** Должности блока: точные и по началу названия; ФИО — для закрепления. */
  prefixes?: string[];
  titles?: string[];
  fullName?: string;
}

const SEEDS: Seed[] = [
  {
    key: 'director',
    name: 'Директор',
    kind: 'leadership',
    parent: null,
    quota: 1,
    titles: ['Директор'],
  },
  {
    key: 'deputy-enforcement',
    name: 'Заместитель директора – судебный исполнитель',
    kind: 'leadership',
    parent: 'director',
    quota: 1,
    titles: ['Директордун орун басары'],
    fullName: 'Аманов %',
  },
  {
    key: 'hr',
    name: 'Отдел кадров и профессионального развития',
    kind: 'unit',
    parent: 'director',
    quota: 5,
    prefixes: ['Персоналды башкаруу бөлүмүнүн '],
  },
  {
    key: 'accounting',
    name: 'Отдел бухгалтерского учета, планирования и отчетности',
    kind: 'unit',
    parent: 'director',
    quota: 6,
    prefixes: ['Бухгалтердик эсеп жана отчеттук секторунун '],
    titles: ['Бухгалтерия'],
  },
  {
    key: 'deputy',
    name: 'Заместитель директора',
    kind: 'leadership',
    parent: 'director',
    quota: 1,
    titles: ['Директордун орун басары'],
    fullName: 'Токтогонов %',
  },
  {
    key: 'enforcement',
    name: 'Главное управление принудительного исполнения',
    kind: 'unit',
    parent: 'deputy-enforcement',
    quota: 1,
    titles: ['Начальник главного управления принудительного исполнения'],
  },
  {
    key: 'control',
    name: 'Управление по контролю за деятельностью ПССИ',
    kind: 'unit',
    parent: 'enforcement',
    quota: 8,
    prefixes: ['САКБнын иш аракетин көзөмөлдөө бөлүмүнүн '],
  },
  {
    key: 'alimony',
    name: 'Управление по контролю за исполнением алиментных обязательств',
    kind: 'unit',
    parent: 'enforcement',
    quota: 10,
    titles: [
      'Начальник управления по контролю за исполнением алиментных обязательств',
    ],
  },
  {
    key: 'processing',
    name: 'Управление централизованной обработки временно ограниченных лиц из Кыргызской Республики и мониторинга',
    kind: 'unit',
    parent: 'enforcement',
    quota: 9,
    prefixes: [
      'КР убактылуу чектелген адамдарды борборлоштурулган кайра иштетүү бөлүмүнүн ',
    ],
  },
  {
    key: 'territorial',
    name: 'Территориальные подразделения (ПССИ)',
    kind: 'territorial',
    parent: 'control',
    quota: 392,
  },
  {
    key: 'reception',
    name: 'Отдел приема граждан и документооборота',
    kind: 'unit',
    parent: 'deputy',
    quota: 4,
    prefixes: ['Иш кагаздарын жүргүзүү жана көзөмөлдөө секторунун '],
    titles: ['Иш-кагаздарын жүргүзүүчүсү', 'Архивариус', 'Чабарман'],
  },
  {
    key: 'international',
    name: 'Отдел международно-правового сотрудничества',
    kind: 'unit',
    parent: 'deputy',
    quota: 5,
    prefixes: ['Эл-аралык кызматташтык жана активдерди кайтаруу бөлүмүнүн '],
  },
];

export class OrgUnits1794100000000 implements MigrationInterface {
  name = 'OrgUnits1794100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "org_unit" (
        "id" SERIAL NOT NULL,
        "name" character varying NOT NULL,
        "kind" character varying NOT NULL DEFAULT 'unit',
        "positions" character varying[] NOT NULL DEFAULT '{}',
        "parentId" integer,
        "sortOrder" integer NOT NULL DEFAULT 0,
        "staffQuota" integer,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_org_unit" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_org_unit_kind"
          CHECK ("kind" IN ('leadership', 'unit', 'territorial')),
        CONSTRAINT "FK_org_unit_parent" FOREIGN KEY ("parentId")
          REFERENCES "org_unit"("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_org_unit_parent" ON "org_unit" ("parentId")`,
    );
    await queryRunner.query(`ALTER TABLE "account" ADD "orgUnitId" integer`);
    await queryRunner.query(
      `ALTER TABLE "account" ADD CONSTRAINT "FK_account_org_unit"
       FOREIGN KEY ("orgUnitId") REFERENCES "org_unit"("id") ON DELETE SET NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_account_org_unit" ON "account" ("orgUnitId")`,
    );

    const ids = new Map<string, number>();
    const order = new Map<string | null, number>();
    for (const seed of SEEDS) {
      const parentId = seed.parent === null ? null : ids.get(seed.parent)!;
      const sortOrder = order.get(seed.parent) ?? 0;
      order.set(seed.parent, sortOrder + 1);
      // Должности блока — из справочника: точные названия и все, что
      // начинаются с названия отдела. Чего в справочнике нет — не берётся.
      const prefixes = (seed.prefixes ?? []).map((prefix) => `${prefix}%`);
      const [row] = (await queryRunner.query(
        `INSERT INTO "org_unit" ("name", "kind", "parentId", "sortOrder", "staffQuota", "positions")
         VALUES ($1, $2, $3, $4, $5, COALESCE((
           SELECT array_agg(o."value" ORDER BY o."value") FROM "config_option" o
           WHERE o."category" = 'position'
             AND (o."value" = ANY($6::varchar[]) OR o."value" LIKE ANY($7::varchar[]))
         ), '{}'))
         RETURNING "id"`,
        [
          seed.name,
          seed.kind,
          parentId,
          sortOrder,
          seed.quota,
          seed.titles ?? [],
          prefixes,
        ],
      )) as { id: number }[];
      ids.set(seed.key, Number(row.id));
    }

    // Закрепление — только там, где должность у блоков общая (замы): по имени.
    for (const seed of SEEDS) {
      if (seed.fullName === undefined) continue;
      await queryRunner.query(
        `UPDATE "account" a SET "orgUnitId" = $1
         WHERE a."isActive" AND a."pssiName" = $2
           AND a."position" = ANY($3::varchar[]) AND a."fullName" LIKE $4`,
        [ids.get(seed.key), CENTRAL, seed.titles ?? [], seed.fullName],
      );
    }

    await queryRunner.query(
      `DELETE FROM "role_permission" WHERE "permission" LIKE 'org.%'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_account_org_unit"`);
    await queryRunner.query(
      `ALTER TABLE "account" DROP CONSTRAINT "FK_account_org_unit"`,
    );
    await queryRunner.query(`ALTER TABLE "account" DROP COLUMN "orgUnitId"`);
    await queryRunner.query(`DROP TABLE "org_unit"`);
  }
}
