import { DataSource, In } from 'typeorm';
import { PG_UNIQUE_VIOLATION } from '../common/db.constants';
import { dataSourceOptions } from '../config/typeorm.config';
import { Account } from '../accounts/entities/account.entity';
import { Role } from '../roles/entities/role.entity';
import { Task } from '../tasks/task.entity';
import { User } from '../users/entities/user.entity';
import { OrgPosition } from './entities/org-position.entity';
import {
  ALL_NODES_SQL,
  ANCESTORS_SQL,
  CHILDREN_SQL,
  LOCK_NUDGE_PAIR_SQL,
  LOCK_ORG_TREE_SQL,
  LOCK_POSITION_SQL,
  SUBTREE_TASK_METRICS_SQL,
  TASK_STATUS_ACCEPTED,
  UNPLACED_SQL,
  VACANT_POSITION_SQL,
} from './org.sql';
import { ONE_HOLDER_PER_POSITION } from './position-resolver';

/**
 * Рекурсивные запросы оргструктуры против настоящего PostgreSQL.
 *
 * Моком здесь ничего не докажешь: проверяется поведение самой базы — что
 * `WITH RECURSIVE ... CYCLE` останавливается на петле вместо того чтобы
 * подвесить соединение, что `FILTER` вынимает собственные числа корня из той же
 * суммы, и что булев параметр доезжает до `CASE WHEN $2` драйвером, а не
 * превращается в строку. Ровно по этой причине рядом живёт
 * `accounts/lib/secondment.sql.spec.ts`.
 *
 * База: `control_like_test` (или TEST_DB_DATABASE).
 */
jest.setTimeout(120_000);

const TEST_DATABASE = process.env.TEST_DB_DATABASE ?? 'control_like_test';
const TODAY = '2026-09-15';
const MONTH_START = new Date('2026-09-01T00:00:00Z');
const MONTH_END = new Date('2026-10-01T00:00:00Z');

/** Подразделение фикстуры: своё, чтобы не пересечься с живыми должностями. */
const UNIT = 'SQL-спека';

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

interface Person {
  login: string;
  name: string;
  /** Название должности в подразделении фикстуры; `null` — без должности. */
  post: string | null;
  /** Статусы задач, выданных этому человеку. */
  tasks: string[];
  hasLogin?: boolean;
  isActive?: boolean;
}

/**
 * Должности: директор → зам → менеджер, плюс никому не подчинённая (занята
 * выключенным), плюс вакантная под замом. По одному человеку на место — и не
 * больше, это держит индекс.
 *
 * Вакансия нужна не для симметрии: у неё нет держателя, а значит нет и задач,
 * — и метрики обязаны отдать ей нули, а не пропустить строку. Пропуск клиент
 * не отличил бы от «метрики не приехали».
 */
const POSTS: { title: string; chief: string | null }[] = [
  { title: 'Директор', chief: null },
  { title: 'Зам', chief: 'Директор' },
  { title: 'Менеджер', chief: 'Зам' },
  { title: 'Сам по себе', chief: null },
  { title: 'Вакансия', chief: 'Зам' },
];

const PEOPLE: Person[] = [
  { login: 'sqlspec-dir', name: 'Директор', post: 'Директор', tasks: [] },
  {
    login: 'sqlspec-zam',
    name: 'Зам',
    post: 'Зам',
    tasks: [TASK_STATUS_ACCEPTED, 'В работе'],
  },
  {
    login: 'sqlspec-mgr',
    name: 'Менеджер',
    post: 'Менеджер',
    tasks: [TASK_STATUS_ACCEPTED, 'Новое', 'Выполнено'],
  },
  {
    login: 'sqlspec-orphan',
    name: 'Сам по себе',
    post: 'Сам по себе',
    tasks: [],
    hasLogin: false,
    isActive: false,
  },
  {
    login: 'sqlspec-unplaced',
    name: 'Без должности',
    post: null,
    tasks: [],
    hasLogin: false,
  },
];

interface MetricsRow {
  positionId: number;
  subtreeTotal: number;
  subtreeDone: number;
  ownTotal: number;
  ownDone: number;
}

interface Holder {
  id: number;
  fullName: string | null;
  roleName: string | null;
  isActive: boolean;
}

interface NodeRow {
  id: number;
  parentId: number | null;
  title: string;
  pssiName: string;
  childCount: number;
  holder: Holder | null;
}

/**
 * Убирает за собой — и перед собой тоже: прогон, упавший на середине, не должен
 * ронять следующий уникальным логином.
 *
 * Порядок обязателен. Логин удаляется первым: задачи висят на нём с
 * `ON DELETE CASCADE` и уезжают вместе с ним. Карточки после, должности
 * последними — ссылки на них база сама обнулит (`ON DELETE SET NULL`), но
 * удалять их до карточек незачем.
 */
async function cleanup(dataSource: DataSource): Promise<void> {
  const logins = [...PEOPLE.map((person) => person.login), 'sqlspec-twin'];
  await dataSource.getRepository(User).delete({ username: In(logins) });
  await dataSource.getRepository(Account).delete({ username: In(logins) });
  await dataSource.getRepository(OrgPosition).delete({ pssiName: UNIT });
}

describe('SQL оргструктуры против настоящего PostgreSQL', () => {
  let dataSource: DataSource;
  /** Идентификаторы должностей по названию и карточек по логину. */
  const postOf = new Map<string, number>();
  const idOf = new Map<string, number>();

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

    const accounts = dataSource.getRepository(Account);
    const positions = dataSource.getRepository(OrgPosition);
    const users = dataSource.getRepository(User);
    const tasks = dataSource.getRepository(Task);
    const roles = dataSource.getRepository(Role);

    await cleanup(dataSource);

    if (!(await roles.findOne({ where: { code: 'user' } }))) {
      await roles.save(roles.create({ code: 'user', name: 'Сотрудник' }));
    }

    for (const post of POSTS) {
      const saved = await positions.save(
        positions.create({
          title: post.title,
          pssiName: UNIT,
          subdivisionId: await subdivisionIdOf(dataSource, UNIT),
          parentId: post.chief === null ? null : postOf.get(post.chief),
        }),
      );
      postOf.set(post.title, saved.id);
    }

    for (const [index, person] of PEOPLE.entries()) {
      const saved = await accounts.save(
        accounts.create({
          username: person.login,
          fullName: person.name,
          phone: `+99677700${String(index).padStart(4, '0')}`,
          position: person.post,
          pssiName: UNIT,
          subdivisionId: await subdivisionIdOf(dataSource, UNIT),
          positionId: person.post === null ? null : postOf.get(person.post),
          isActive: person.isActive ?? true,
        }),
      );
      idOf.set(person.login, saved.id);
    }

    for (const person of PEOPLE) {
      if (person.hasLogin === false) continue;
      const user = await users.save(
        users.create({
          username: person.login,
          passwordHash: 'x',
          role: 'user',
        }),
      );
      for (const status of person.tasks) {
        await tasks.save(
          tasks.create({
            title: `${person.login} ${status}`,
            description: '',
            status: status as Task['status'],
            assigneeId: user.id,
            createdById: user.id,
            assignedById: user.id,
            createdAt: new Date('2026-09-05T10:00:00Z'),
          }),
        );
      }
    }
  });

  afterAll(async () => {
    if (!dataSource?.isInitialized) return;
    await cleanup(dataSource);
    await dataSource.destroy();
  });

  const metrics = (posts: string[]): Promise<MetricsRow[]> =>
    dataSource.query<MetricsRow[]>(SUBTREE_TASK_METRICS_SQL, [
      posts.map((title) => postOf.get(title)),
      MONTH_START,
      MONTH_END,
      TASK_STATUS_ACCEPTED,
    ]);

  it('should_count_the_whole_subtree_and_the_holder_apart', async () => {
    const rows = await metrics(['Директор', 'Зам', 'Менеджер']);
    const byPost = (title: string): MetricsRow =>
      rows.find((row) => Number(row.positionId) === postOf.get(title))!;

    // У директора своих задач нет вовсе, но отдел за него отчитывается: 2 из 5.
    expect(byPost('Директор')).toMatchObject({
      subtreeTotal: 5,
      subtreeDone: 2,
      ownTotal: 0,
      ownDone: 0,
    });
    // У зама свои 1 из 2, а вместе с менеджером — те же 2 из 5.
    expect(byPost('Зам')).toMatchObject({
      subtreeTotal: 5,
      subtreeDone: 2,
      ownTotal: 2,
      ownDone: 1,
    });
    // Лист: поддерево равно самому себе.
    expect(byPost('Менеджер')).toMatchObject({
      subtreeTotal: 3,
      subtreeDone: 1,
      ownTotal: 3,
      ownDone: 1,
    });
  });

  // Выключенный держатель без логина — строка с нулями, а не пропуск: его
  // задачи остались бы работой отдела, а «нет строки» клиент прочёл бы как
  // «цифры не приехали».
  it('should_give_zeroes_to_a_holder_without_a_login', async () => {
    const [row] = await metrics(['Сам по себе']);
    expect(row).toMatchObject({ ownTotal: 0, ownDone: 0 });
  });

  it('should_count_only_accepted_tasks_as_done', async () => {
    // У менеджера три задачи: «Принято», «Новое» и «Выполнено». Закрытой
    // считается одна: «Выполнено» ставит себе сам исполнитель.
    const [row] = await metrics(['Менеджер']);
    expect(row.subtreeDone).toBe(1);
    expect(row.subtreeTotal).toBe(3);
  });

  it('should_return_zeroes_for_a_vacant_position', async () => {
    const [row] = await metrics(['Вакансия']);
    expect(row).toMatchObject({
      subtreeTotal: 0,
      subtreeDone: 0,
      ownTotal: 0,
      ownDone: 0,
    });
  });

  it('should_ignore_tasks_outside_the_month', async () => {
    const rows = await dataSource.query<MetricsRow[]>(
      SUBTREE_TASK_METRICS_SQL,
      [
        [postOf.get('Директор')],
        new Date('2026-10-01T00:00:00Z'),
        new Date('2026-11-01T00:00:00Z'),
        TASK_STATUS_ACCEPTED,
      ],
    );
    expect(rows[0]).toMatchObject({ subtreeTotal: 0, subtreeDone: 0 });
  });

  it('should_walk_up_to_every_ancestor_including_the_node_itself', async () => {
    const rows = await dataSource.query<{ id: number }[]>(ANCESTORS_SQL, [
      postOf.get('Менеджер'),
    ]);
    expect(rows.map((row) => Number(row.id)).sort()).toEqual(
      [
        postOf.get('Менеджер')!,
        postOf.get('Зам')!,
        postOf.get('Директор')!,
      ].sort(),
    );
  });

  it('should_list_active_employees_without_a_position', async () => {
    const rows = await dataSource.query<{ id: number }[]>(UNPLACED_SQL);
    const ours = rows.filter(
      (row) => Number(row.id) === idOf.get('sqlspec-unplaced'),
    );
    expect(ours).toHaveLength(1);
    // Люди на должностях сюда не попадают.
    expect(rows.some((row) => Number(row.id) === idOf.get('sqlspec-dir'))).toBe(
      false,
    );
  });

  // Петлю нельзя завести через приложение — её ставит проверка в OrgService.
  // Но прямой UPDATE в базе мимо приложения возможен, и тогда рекурсия без
  // `CYCLE` не вернула бы ошибку, а держала бы соединение вечно.
  describe('когда в данных уже есть петля', () => {
    beforeAll(async () => {
      await dataSource
        .getRepository(OrgPosition)
        .update(
          { id: postOf.get('Директор') },
          { parentId: postOf.get('Менеджер') },
        );
    });

    afterAll(async () => {
      await dataSource
        .getRepository(OrgPosition)
        .update({ id: postOf.get('Директор') }, { parentId: null });
    });

    it('should_stop_instead_of_hanging_when_walking_up_a_loop', async () => {
      const rows = await dataSource.query<{ id: number }[]>(ANCESTORS_SQL, [
        postOf.get('Менеджер'),
      ]);
      // Каждый узел ровно один раз: строку, замкнувшую круг, запрос отсекает.
      const ids = rows.map((row) => Number(row.id));
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toHaveLength(3);
    });

    it('should_stop_instead_of_hanging_when_aggregating_a_loop', async () => {
      const [row] = await metrics(['Директор']);
      // Пять задач, а не бесконечность: каждый узел учтён однажды.
      expect(row.subtreeTotal).toBe(5);
      expect(row.subtreeDone).toBe(2);
    });
  });

  describe('колонки узла', () => {
    const nodes = (withRole: boolean): Promise<NodeRow[]> =>
      dataSource.query<NodeRow[]>(ALL_NODES_SQL, [TODAY, withRole]);
    const find = (rows: NodeRow[], title: string): NodeRow =>
      rows.find((row) => Number(row.id) === postOf.get(title))!;

    it('should_count_subordinate_positions_including_vacant_ones', async () => {
      const rows = await nodes(false);

      expect(find(rows, 'Директор').childCount).toBe(1);
      // Под замом менеджер и вакансия: вакансия — тоже место в структуре.
      expect(find(rows, 'Зам').childCount).toBe(2);
      // Лист: кнопки раскрытия у него не будет.
      expect(find(rows, 'Менеджер').childCount).toBe(0);
      expect(find(rows, 'Вакансия').childCount).toBe(0);
    });

    it('should_give_the_holder_and_leave_a_vacancy_null', async () => {
      const rows = await nodes(false);

      expect(find(rows, 'Зам').holder?.fullName).toBe('Зам');
      expect(find(rows, 'Вакансия').holder).toBeNull();
    });

    // Выключенный сотрудник место не освобождает, и в дереве он есть — с
    // признаком, что выключен. Спрятать его значило бы показать место
    // вакантным, каким оно не является: занять его никто не сможет.
    it('should_show_an_inactive_holder_flagged_as_inactive', async () => {
      const rows = await nodes(false);

      expect(find(rows, 'Сам по себе').holder).toMatchObject({
        fullName: 'Сам по себе',
        isActive: false,
      });
    });

    it('should_hide_the_login_role_from_whoever_may_not_see_it', async () => {
      const hidden = await nodes(false);
      const shown = await nodes(true);

      expect(find(hidden, 'Зам').holder?.roleName).toBeNull();
      expect(find(shown, 'Зам').holder?.roleName).toBe('Сотрудник');
    });

    it('should_return_the_roots_when_no_parent_is_given', async () => {
      const rows = await dataSource.query<NodeRow[]>(CHILDREN_SQL, [
        TODAY,
        false,
        null,
      ]);
      const ours = rows.filter((row) =>
        [postOf.get('Директор'), postOf.get('Сам по себе')].includes(
          Number(row.id),
        ),
      );
      expect(ours).toHaveLength(2);
      expect(ours.every((row) => row.parentId === null)).toBe(true);
    });

    it('should_return_subordinate_positions_of_the_given_parent', async () => {
      const rows = await dataSource.query<NodeRow[]>(CHILDREN_SQL, [
        TODAY,
        false,
        postOf.get('Директор'),
      ]);
      expect(rows.map((row) => Number(row.id))).toEqual([postOf.get('Зам')]);
    });
  });

  describe('свободное место', () => {
    const vacant = (title: string): Promise<{ id: number }[]> =>
      dataSource.query<{ id: number }[]>(VACANT_POSITION_SQL, [UNIT, title]);

    it('should_find_the_position_nobody_holds', async () => {
      const rows = await vacant('Вакансия');
      expect(rows.map((row) => Number(row.id))).toEqual([
        postOf.get('Вакансия'),
      ]);
    });

    it('should_not_offer_a_position_held_by_somebody', async () => {
      await expect(vacant('Зам')).resolves.toEqual([]);
    });

    // Выключенный с места не снят: отдать его место другому значило бы
    // посадить двоих на одно.
    it('should_not_offer_a_position_held_by_an_inactive_employee', async () => {
      await expect(vacant('Сам по себе')).resolves.toEqual([]);
    });

    it('should_prefer_the_oldest_of_several_vacant_positions', async () => {
      const positions = dataSource.getRepository(OrgPosition);
      const later = await positions.save(
        positions.create({
          title: 'Вакансия',
          pssiName: UNIT,
          subdivisionId: await subdivisionIdOf(dataSource, UNIT),
        }),
      );
      try {
        const rows = await vacant('Вакансия');
        expect(rows.map((row) => Number(row.id))).toEqual([
          postOf.get('Вакансия'),
        ]);
      } finally {
        await positions.delete({ id: later.id });
      }
    });
  });

  // Две карточки на один логин — состояние, которое `AccountsService` умеет
  // находить и откладывает на ручной разбор. Пока оно не разобрано, задачи
  // этого логина видны с обеих должностей, и сумма по отделу обязана считать
  // их один раз, а не по разу за карточку.
  it('should_count_a_shared_login_once_in_the_subtree', async () => {
    const accounts = dataSource.getRepository(Account);
    const [before] = await metrics(['Зам']);
    const twin = accounts.create({
      // Логин у карточки свой, но в Telegram указан логин менеджера — а
      // связывает карточку с задачами именно `COALESCE(telegramUsername,
      // username)`. Так на один логин и смотрят две карточки.
      username: 'sqlspec-twin',
      telegramUsername: 'sqlspec-mgr',
      fullName: 'Менеджер, вторая карточка',
      phone: '+996777008888',
      position: 'Вакансия',
      pssiName: UNIT,
      subdivisionId: await subdivisionIdOf(dataSource, UNIT),
      positionId: postOf.get('Вакансия'),
    });
    try {
      await accounts.save(twin);
      const [after] = await metrics(['Зам']);

      expect(after.subtreeTotal).toBe(before.subtreeTotal);
      expect(after.subtreeDone).toBe(before.subtreeDone);
    } finally {
      await accounts.delete({ id: twin.id });
    }
  });

  // Замки держат то, чего база сама не держит: ацикличность дерева, паузу
  // между оповещениями и место, пока его удаляют. Проверяются они здесь —
  // мок о синтаксисе PostgreSQL ничего не знает.
  describe('замки', () => {
    it('should_take_the_tree_lock_and_the_nudge_pair_lock', async () => {
      await dataSource.transaction(async (manager) => {
        await expect(manager.query(LOCK_ORG_TREE_SQL)).resolves.toBeDefined();
        await expect(
          manager.query(LOCK_NUDGE_PAIR_SQL, [1, 2]),
        ).resolves.toBeDefined();
      });
    });

    it('should_return_the_locked_position_and_nothing_for_a_missing_one', async () => {
      await dataSource.transaction(async (manager) => {
        const rows = await manager.query<
          { id: number; title: string; pssiName: string }[]
        >(LOCK_POSITION_SQL, [postOf.get('Вакансия')]);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ title: 'Вакансия', pssiName: UNIT });

        expect(await manager.query(LOCK_POSITION_SQL, [0])).toHaveLength(0);
      });
    });
  });

  // Одно место — один человек: это правило базы, а не кода, и проверяется
  // оно там, где живёт. Второй на занятое место — отказ индексом, и именно
  // тем, по имени которого `AccountsService` отличает гонку за место от
  // всех остальных нарушений уникальности.
  it('should_refuse_a_second_holder_on_the_same_position', async () => {
    const accounts = dataSource.getRepository(Account);
    const intruder = accounts.create({
      username: 'sqlspec-intruder',
      fullName: 'Второй на месте зама',
      phone: '+996777009999',
      position: 'Зам',
      pssiName: UNIT,
      subdivisionId: await subdivisionIdOf(dataSource, UNIT),
      positionId: postOf.get('Зам'),
    });
    try {
      await expect(accounts.save(intruder)).rejects.toMatchObject({
        driverError: {
          code: PG_UNIQUE_VIOLATION,
          constraint: ONE_HOLDER_PER_POSITION,
        },
      });
    } finally {
      await accounts.delete({ username: 'sqlspec-intruder' });
    }
  });
});
