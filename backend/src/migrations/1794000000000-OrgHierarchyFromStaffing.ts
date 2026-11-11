import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Подчинение должностей по схеме структуры Службы судебных исполнителей
 * (приложение 2 к проекту приказа, «Штат и структура», 16.10.26):
 *
 *   Директор
 *   ├─ Зам (Аманов) — «Заместитель директора – судебный исполнитель»
 *   │  └─ Начальник главного управления принудительного исполнения (вакансия)
 *   │     ├─ Управление по контролю за деятельностью ПССИ
 *   │     │  └─ все районные/городские ПССИ (их начальник — «Улук сот аткаруучу»)
 *   │     ├─ Управление по контролю за исполнением алиментных обязательств (вакансия)
 *   │     └─ Управление централизованной обработки временно ограниченных лиц
 *   ├─ Отдел кадров и профессионального развития
 *   ├─ Отдел бухгалтерского учёта, планирования и отчётности
 *   ├─ прочие сотрудники ЦА вне отделов схемы (Башкы адис, IT, пресс-секретарь, завхоз)
 *   └─ Зам (Токтогонов) — «Заместитель директора»
 *      ├─ Отдел приёма граждан и документооборота
 *      └─ Отдел международно-правового сотрудничества
 *
 * Названия в базе киргизские; отдел узнаётся по началу названия должности
 * («Персоналды башкаруу бөлүмүнүн …»), начальник — «…башчысы». Областные
 * отделы контроля ПССИ в новой схеме не значатся и по решению владельца
 * остаются как есть.
 *
 * Миграция НЕ падает на расхождении данных: на проде кого-то может не
 * оказаться (зама, начальника отдела, старшего в ПССИ) — тогда это звено
 * пропускается, а не роняет выкатку. Подчиняется только должность, которая
 * сейчас никому не подчинена (`parentId IS NULL`): подчинение, настроенное
 * руками, не трогается. Петлю исключает проверка, что новый родитель не
 * лежит в ветке подчиняемого.
 *
 * `down` снимает ровно те связи, которые ставит `up` (тот же расчёт: ребёнок
 * по правилу и родитель по правилу), и удаляет две заведённые вакансии, если
 * на них никто не сел.
 */

const CENTRAL = 'Центральный аппарат';
const DIRECTOR = 'Директор';
const DEPUTY = 'Директордун орун басары';
const ENFORCEMENT_DEPUTY = 'Аманов %';
const OFFICE_DEPUTY = 'Токтогонов %';

const ENFORCEMENT_HEAD =
  'Начальник главного управления принудительного исполнения';
const ALIMONY_HEAD =
  'Начальник управления по контролю за исполнением алиментных обязательств';
const NEW_TITLES = [ENFORCEMENT_HEAD, ALIMONY_HEAD] as const;

/** Отдел ЦА: начало названий его должностей и прочие должности в нём. */
interface Unit {
  prefix: string;
  extra: readonly string[];
  under: 'director' | 'enforcement' | 'enforcement-deputy' | 'office-deputy';
}

const CONTROL: Unit = {
  prefix: 'САКБнын иш аракетин көзөмөлдөө бөлүмүнүн ',
  extra: [],
  under: 'enforcement',
};
const UNITS: readonly Unit[] = [
  CONTROL,
  {
    prefix:
      'КР убактылуу чектелген адамдарды борборлоштурулган кайра иштетүү бөлүмүнүн ',
    extra: [],
    under: 'enforcement',
  },
  { prefix: 'Персоналды башкаруу бөлүмүнүн ', extra: [], under: 'director' },
  {
    prefix: 'Бухгалтердик эсеп жана отчеттук секторунун ',
    extra: ['Бухгалтерия'],
    under: 'director',
  },
  {
    prefix: 'Иш кагаздарын жүргүзүү жана көзөмөлдөө секторунун ',
    extra: ['Иш-кагаздарын жүргүзүүчүсү', 'Архивариус', 'Чабарман'],
    under: 'office-deputy',
  },
  {
    prefix: 'Эл-аралык кызматташтык жана активдерди кайтаруу бөлүмүнүн ',
    extra: [],
    under: 'office-deputy',
  },
];

/** Сотрудники ЦА вне отделов схемы — под директора. */
const DIRECTOR_STAFF = [
  'Башкы адис',
  'IT програмист',
  'Пресс-секретарь',
  'Чарба башчы',
];

/** Старший в ПССИ: по порядку предпочтения. */
const PSSI_HEADS = ['Улук сот аткаруучу', 'Улук сот аткаруучу (м.а.)'];
/** Подразделения, которые не ПССИ: ЦА и областные отделы контроля. */
const NOT_PSSI_SQL = `"pssiName" <> '${CENTRAL}' AND "pssiName" NOT LIKE '%көзөмөлдөө бөлүмү'`;

/** Связь «должности по условию → родитель». */
interface Link {
  where: string;
  params: unknown[];
  parent: number;
}

type Rows<T> = T[];

async function ids(
  queryRunner: QueryRunner,
  sql: string,
  params: unknown[],
): Promise<number[]> {
  const rows = (await queryRunner.query(sql, params)) as Rows<{ id: number }>;
  return rows.map((row) => Number(row.id));
}

/** Одна должность: занятая предпочтительнее, затем самая давняя. */
async function seat(
  queryRunner: QueryRunner,
  where: string,
  params: unknown[],
): Promise<number | null> {
  const [found] = await ids(
    queryRunner,
    `SELECT p."id" FROM "org_position" p
     WHERE ${where}
     ORDER BY EXISTS (SELECT 1 FROM "account" a WHERE a."positionId" = p."id") DESC,
              p."id" ASC
     LIMIT 1`,
    params,
  );
  return found ?? null;
}

async function deputy(
  queryRunner: QueryRunner,
  holder: string,
): Promise<number | null> {
  return seat(
    queryRunner,
    `p."title" = $1 AND p."pssiName" = $2 AND EXISTS (
       SELECT 1 FROM "account" a WHERE a."positionId" = p."id" AND a."fullName" LIKE $3)`,
    [DEPUTY, CENTRAL, holder],
  );
}

async function centralSeat(
  queryRunner: QueryRunner,
  title: string,
): Promise<number | null> {
  return seat(queryRunner, `p."title" = $1 AND p."pssiName" = $2`, [
    title,
    CENTRAL,
  ]);
}

/**
 * Вакансия в ЦА с этим названием: существующая или новая. На проде у
 * `org_position` обязательная ссылка на справочник `subdivisionId`, в свежей
 * базе CI её нет — колонка проверяется (см. `CreateDirectorPosition`).
 */
async function vacancy(
  queryRunner: QueryRunner,
  title: string,
): Promise<number | null> {
  const existing = await centralSeat(queryRunner, title);
  if (existing !== null) return existing;

  const [linked] = (await queryRunner.query(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = current_schema()
         AND table_name = 'org_position' AND column_name = 'subdivisionId'
     ) AS "linked"`,
  )) as Rows<{ linked: boolean }>;
  if (!linked.linked) {
    const [created] = await ids(
      queryRunner,
      `INSERT INTO "org_position" ("title", "pssiName") VALUES ($1, $2) RETURNING "id"`,
      [title, CENTRAL],
    );
    return created;
  }
  const [unit] = await ids(
    queryRunner,
    `SELECT "id" FROM "config_option" WHERE "category" = 'subdivision' AND "value" = $1`,
    [CENTRAL],
  );
  if (unit === undefined) return null;
  const [created] = await ids(
    queryRunner,
    `INSERT INTO "org_position" ("title", "pssiName", "subdivisionId")
     VALUES ($1, $2, $3) RETURNING "id"`,
    [title, CENTRAL, unit],
  );
  return created;
}

/**
 * Все связи схемы. `create` — заводить ли недостающие вакансии (в `up`);
 * в `down` их только ищут.
 */
async function plan(
  queryRunner: QueryRunner,
  create: boolean,
): Promise<Link[]> {
  const links: Link[] = [];
  const link = (parent: number | null, where: string, params: unknown[]) => {
    if (parent !== null) links.push({ where, params, parent });
  };
  const find = (title: string) =>
    create ? vacancy(queryRunner, title) : centralSeat(queryRunner, title);

  const director = await seat(queryRunner, `p."title" = $1`, [DIRECTOR]);
  const enforcementDeputy = await deputy(queryRunner, ENFORCEMENT_DEPUTY);
  const officeDeputy = await deputy(queryRunner, OFFICE_DEPUTY);

  const enforcement = await find(ENFORCEMENT_HEAD);
  link(enforcementDeputy ?? director, `"id" = $1`, [enforcement]);
  const alimony = await find(ALIMONY_HEAD);
  link(enforcement, `"id" = $1`, [alimony]);

  const above = {
    director,
    enforcement,
    'enforcement-deputy': enforcementDeputy,
    'office-deputy': officeDeputy ?? director,
  } as const;

  let control: number | null = null;
  for (const unit of UNITS) {
    const head = await centralSeat(queryRunner, `${unit.prefix}башчысы`);
    if (unit === CONTROL) control = head;
    if (head === null) continue;
    link(above[unit.under], `"id" = $1`, [head]);
    link(
      head,
      `"pssiName" = $1 AND "id" <> $2 AND ("title" LIKE $3 OR "title" = ANY($4))`,
      [CENTRAL, head, `${unit.prefix}%`, unit.extra],
    );
  }

  link(director, `"pssiName" = $1 AND "title" = ANY($2)`, [
    CENTRAL,
    DIRECTOR_STAFF,
  ]);

  const units = (await queryRunner.query(
    `SELECT DISTINCT "pssiName" FROM "org_position" WHERE ${NOT_PSSI_SQL}`,
  )) as Rows<{ pssiName: string }>;
  for (const { pssiName } of units) {
    let head: number | null = null;
    for (const title of PSSI_HEADS) {
      head = await seat(
        queryRunner,
        `p."pssiName" = $1 AND p."title" = $2 AND EXISTS (
           SELECT 1 FROM "account" a WHERE a."positionId" = p."id")`,
        [pssiName, title],
      );
      if (head !== null) break;
    }
    // Нет старшего — ПССИ остаётся россыпью: угадывать начальника нельзя.
    if (head === null) continue;
    link(control, `"id" = $1`, [head]);
    link(head, `"pssiName" = $1 AND "id" <> $2`, [pssiName, head]);
  }
  return links;
}

export class OrgHierarchyFromStaffing1794000000000 implements MigrationInterface {
  name = 'OrgHierarchyFromStaffing1794000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const title of NEW_TITLES) {
      await queryRunner.query(
        `INSERT INTO "config_option" ("category", "value")
         VALUES ('position', $1)
         ON CONFLICT ("category", "value") DO NOTHING`,
        [title],
      );
    }

    // Связи ставятся снизу вверх по порядку плана: сначала начальник
    // подчиняется, потом под него встают его люди — порядок не важен для
    // результата, но проверка петли видит уже поставленные связи.
    for (const { where, params, parent } of await plan(queryRunner, true)) {
      const at = params.length + 1;
      await queryRunner.query(
        `UPDATE "org_position" c SET "parentId" = $${at}
         WHERE ${where.replace(/"(id|title|pssiName)"/g, 'c."$1"')}
           AND c."parentId" IS NULL AND c."id" <> $${at}
           AND NOT EXISTS (
             WITH RECURSIVE chain AS (
               SELECT p."id", p."parentId" FROM "org_position" p WHERE p."id" = $${at}
               UNION ALL
               SELECT p."id", p."parentId" FROM "org_position" p
               JOIN chain ON p."id" = chain."parentId"
             ) CYCLE "id" SET looped USING trail
             SELECT 1 FROM chain WHERE chain."id" = c."id"
           )`,
        [...params, parent],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const { where, params, parent } of await plan(queryRunner, false)) {
      const at = params.length + 1;
      await queryRunner.query(
        `UPDATE "org_position" c SET "parentId" = NULL
         WHERE ${where.replace(/"(id|title|pssiName)"/g, 'c."$1"')}
           AND c."parentId" = $${at}`,
        [...params, parent],
      );
    }
    await queryRunner.query(
      `DELETE FROM "org_position" p
       WHERE p."pssiName" = $1 AND p."title" = ANY($2)
         AND NOT EXISTS (SELECT 1 FROM "account" a WHERE a."positionId" = p."id")`,
      [CENTRAL, NEW_TITLES],
    );
    await queryRunner.query(
      `DELETE FROM "config_option" o
       WHERE o."category" = 'position' AND o."value" = ANY($1)
         AND NOT EXISTS (SELECT 1 FROM "account" a WHERE a."position" = o."value")`,
      [NEW_TITLES],
    );
  }
}
