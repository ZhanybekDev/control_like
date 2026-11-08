import { DataSource } from 'typeorm';
import { dataSourceOptions } from '../../config/typeorm.config';
import { Account } from '../entities/account.entity';
import { effectiveSubdivision, type SecondmentFields } from './secondment';
import { effectiveSubdivisionSql } from './secondment.sql';

/**
 * Сверка двух реализаций одного правила против настоящего PostgreSQL.
 *
 * Правило «где сотрудник работает в этот день» существует дважды: чистой
 * функцией для кода и SQL-выражением для запросов, которые фильтруют в базе
 * (ночное автозакрытие, подбор аудитории рассылки). Две реализации разойдутся
 * при первой же правке, если их не сверять, — а разойдясь, отправят напоминание
 * в один район, а отчёт в другой.
 *
 * Проверять это моком нельзя: сравнение строк с NULL, границы интервала и
 * приоритет `CASE` — поведение самой базы, а не наших ожиданий о ней.
 *
 * База: `control_like_test` (или TEST_DB_DATABASE).
 */
jest.setTimeout(120_000);

const TEST_DATABASE = process.env.TEST_DB_DATABASE ?? 'control_like_test';
const HOME = 'Центральный аппарат';
const HOST = 'ПССИ Нарын';

/**
 * Карточка и место ссылаются на подразделение из справочника, а у
 * подразделения обязательна область. Заводит его при первом обращении и
 * возвращает id.
 */
async function subdivisionIdOf(
  db: Pick<DataSource, 'query'>,
  name: string,
): Promise<number> {
  const [row] = await db.query<{ id: number }[]>(
    `INSERT INTO config_option (category, value, "regionId")
     VALUES ('subdivision', $1, (SELECT id FROM subdivision_region WHERE name = 'Бишкек'))
     ON CONFLICT (category, value) DO UPDATE SET value = EXCLUDED.value
     RETURNING id`,
    [name],
  );
  return row.id;
}

const CASES: { name: string; fields: Omit<SecondmentFields, 'pssiName'> }[] = [
  {
    name: 'без командировки',
    fields: { secondedTo: null, secondedFrom: null, secondedUntil: null },
  },
  {
    name: 'в середине срока',
    fields: {
      secondedTo: HOST,
      secondedFrom: '2026-09-10',
      secondedUntil: '2026-09-20',
    },
  },
  {
    name: 'день отъезда',
    fields: {
      secondedTo: HOST,
      secondedFrom: '2026-09-15',
      secondedUntil: '2026-09-20',
    },
  },
  {
    name: 'день возвращения',
    fields: {
      secondedTo: HOST,
      secondedFrom: '2026-09-01',
      secondedUntil: '2026-09-15',
    },
  },
  {
    name: 'срок уже вышел',
    fields: {
      secondedTo: HOST,
      secondedFrom: '2026-08-01',
      secondedUntil: '2026-09-14',
    },
  },
  {
    name: 'срок ещё не начался',
    fields: {
      secondedTo: HOST,
      secondedFrom: '2026-09-16',
      secondedUntil: '2026-09-30',
    },
  },
  {
    name: 'бессрочная командировка',
    fields: {
      secondedTo: HOST,
      secondedFrom: '2026-09-01',
      secondedUntil: null,
    },
  },
  {
    name: 'место без даты начала',
    fields: { secondedTo: HOST, secondedFrom: null, secondedUntil: null },
  },
];

describe('effectiveSubdivisionSql — согласие с чистой функцией', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = new DataSource({
      ...dataSourceOptions,
      database: TEST_DATABASE,
    } as typeof dataSourceOptions);
    try {
      await dataSource.initialize();
    } catch (cause) {
      throw new Error(
        `Нет доступа к тестовой базе "${TEST_DATABASE}".\n` +
          `Создайте её:  createdb -U postgres -h localhost ${TEST_DATABASE}\n` +
          `или укажите другую через TEST_DB_DATABASE.\nПричина: ${String(cause)}`,
      );
    }
    await dataSource.runMigrations();
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) await dataSource.destroy();
  });

  it('отдаёт то же подразделение, что и код, на каждом из случаев', async () => {
    const repository = dataSource.getRepository(Account);
    const onDate = '2026-09-15';

    for (const [index, testCase] of CASES.entries()) {
      const username = `secondment-case-${index}`;
      await repository.delete({ username });
      await repository.save(
        repository.create({
          username,
          phone: `+99650000${String(index).padStart(4, '0')}`,
          pssiName: HOME,
          subdivisionId: await subdivisionIdOf(dataSource, HOME),
          ...testCase.fields,
        }),
      );

      const [row] = await dataSource.query<{ subdivision: string }[]>(
        // Именованный параметр TypeORM в сыром запросе не работает: подставляем
        // позиционный, тем же значением на оба вхождения.
        `SELECT ${effectiveSubdivisionSql('account').replaceAll(':onDate', '$2')} AS "subdivision"
         FROM "account" account WHERE account."username" = $1`,
        [username, onDate],
      );

      const expected = effectiveSubdivision(
        { pssiName: HOME, ...testCase.fields },
        onDate,
      );
      expect({ case: testCase.name, subdivision: row.subdivision }).toEqual({
        case: testCase.name,
        subdivision: expected,
      });

      await repository.delete({ username });
    }
  });
});
