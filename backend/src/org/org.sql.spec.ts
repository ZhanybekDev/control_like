import { DataSource, In } from 'typeorm';
import { dataSourceOptions } from '../config/typeorm.config';
import { Account } from '../accounts/entities/account.entity';
import { Role } from '../roles/entities/role.entity';
import { Task } from '../tasks/task.entity';
import { User } from '../users/entities/user.entity';
import {
  ALL_NODES_SQL,
  ANCESTORS_SQL,
  CHILDREN_SQL,
  SUBTREE_TASK_METRICS_SQL,
  TASK_STATUS_ACCEPTED,
} from './org.sql';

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

interface Person {
  login: string;
  name: string;
  /** Логин руководителя; `null` — корень. */
  chief: string | null;
  /** Статусы задач, выданных этому человеку. */
  tasks: string[];
  hasLogin?: boolean;
  isActive?: boolean;
}

/**
 * Дерево на четверых: директор → зам → менеджер, плюс никому не подчинённый.
 *
 * Сирота нужен не для симметрии: у него нет логина, а значит нет и задач, —
 * и метрики обязаны отдать ему нули, а не пропустить строку. Пропуск клиент
 * не отличил бы от «метрики не приехали».
 */
const PEOPLE: Person[] = [
  { login: 'sqlspec-dir', name: 'Директор', chief: null, tasks: [] },
  {
    login: 'sqlspec-zam',
    name: 'Зам',
    chief: 'sqlspec-dir',
    tasks: [TASK_STATUS_ACCEPTED, 'В работе'],
  },
  {
    login: 'sqlspec-mgr',
    name: 'Менеджер',
    chief: 'sqlspec-zam',
    tasks: [TASK_STATUS_ACCEPTED, 'Новое', 'Выполнено'],
  },
  {
    login: 'sqlspec-orphan',
    name: 'Сам по себе',
    chief: null,
    tasks: [],
    hasLogin: false,
  },
];

interface MetricsRow {
  accountId: number;
  ownTotal: number;
  ownDone: number;
  subtreeTotal: number;
  subtreeDone: number;
}

interface NodeRow {
  id: number;
  managerId: number | null;
  fullName: string | null;
  position: string | null;
  childCount: number;
  roleName: string | null;
  isActive: boolean;
}

/**
 * Убирает за собой — и перед собой тоже: прогон, упавший на середине, не должен
 * ронять следующий уникальным логином.
 *
 * Порядок обязателен. Логин удаляется первым: задачи висят на нём с
 * `ON DELETE CASCADE` и уезжают вместе с ним. Карточки после — ссылку
 * `managerId` база сама обнулит (`ON DELETE SET NULL`), поэтому развязывать
 * дерево руками не нужно.
 */
async function cleanup(dataSource: DataSource): Promise<void> {
  const logins = PEOPLE.map((person) => person.login);
  await dataSource.getRepository(User).delete({ username: In(logins) });
  await dataSource.getRepository(Account).delete({ username: In(logins) });
}

describe('SQL оргструктуры против настоящего PostgreSQL', () => {
  let dataSource: DataSource;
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
    const users = dataSource.getRepository(User);
    const tasks = dataSource.getRepository(Task);
    const roles = dataSource.getRepository(Role);

    await cleanup(dataSource);

    if (!(await roles.findOne({ where: { code: 'user' } }))) {
      await roles.save(roles.create({ code: 'user', name: 'Сотрудник' }));
    }

    for (const [index, person] of PEOPLE.entries()) {
      const saved = await accounts.save(
        accounts.create({
          username: person.login,
          fullName: person.name,
          phone: `+99677700${String(index).padStart(4, '0')}`,
          position: 'Специалист',
          pssiName: 'Центральный аппарат',
          isActive: person.isActive ?? true,
        }),
      );
      idOf.set(person.login, saved.id);
    }

    for (const person of PEOPLE) {
      if (person.chief === null) continue;
      await accounts.update(
        { id: idOf.get(person.login) },
        { managerId: idOf.get(person.chief) },
      );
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

  const metrics = (nodes: string[]): Promise<MetricsRow[]> =>
    dataSource.query<MetricsRow[]>(SUBTREE_TASK_METRICS_SQL, [
      nodes.map((login) => idOf.get(login)),
      MONTH_START,
      MONTH_END,
      TASK_STATUS_ACCEPTED,
    ]);

  it('should_count_the_whole_subtree_and_the_node_own_tasks_apart', async () => {
    const rows = await metrics(['sqlspec-dir', 'sqlspec-zam', 'sqlspec-mgr']);
    const byLogin = (login: string): MetricsRow =>
      rows.find((row) => Number(row.accountId) === idOf.get(login))!;

    // У директора своих задач нет вовсе, но отдел за него отчитывается: 2 из 5.
    expect(byLogin('sqlspec-dir')).toMatchObject({
      ownTotal: 0,
      ownDone: 0,
      subtreeTotal: 5,
      subtreeDone: 2,
    });
    // У зама свои 1 из 2, а вместе с менеджером — те же 2 из 5.
    expect(byLogin('sqlspec-zam')).toMatchObject({
      ownTotal: 2,
      ownDone: 1,
      subtreeTotal: 5,
      subtreeDone: 2,
    });
    // Лист: поддерево равно самому себе.
    expect(byLogin('sqlspec-mgr')).toMatchObject({
      ownTotal: 3,
      ownDone: 1,
      subtreeTotal: 3,
      subtreeDone: 1,
    });
  });

  it('should_count_only_accepted_tasks_as_done', async () => {
    // У менеджера три задачи: «Принято», «Новое» и «Выполнено». Закрытой
    // считается одна: «Выполнено» ставит себе сам исполнитель.
    const [row] = await metrics(['sqlspec-mgr']);
    expect(row.subtreeDone).toBe(1);
    expect(row.subtreeTotal).toBe(3);
  });

  it('should_return_zeroes_for_a_node_without_a_login', async () => {
    const [row] = await metrics(['sqlspec-orphan']);
    expect(row).toMatchObject({
      ownTotal: 0,
      ownDone: 0,
      subtreeTotal: 0,
      subtreeDone: 0,
    });
  });

  it('should_ignore_tasks_outside_the_month', async () => {
    const rows = await dataSource.query<MetricsRow[]>(
      SUBTREE_TASK_METRICS_SQL,
      [
        [idOf.get('sqlspec-dir')],
        new Date('2026-10-01T00:00:00Z'),
        new Date('2026-11-01T00:00:00Z'),
        TASK_STATUS_ACCEPTED,
      ],
    );
    expect(rows[0]).toMatchObject({ subtreeTotal: 0, subtreeDone: 0 });
  });

  it('should_walk_up_to_every_ancestor_including_the_node_itself', async () => {
    const rows = await dataSource.query<{ id: number }[]>(ANCESTORS_SQL, [
      idOf.get('sqlspec-mgr'),
    ]);
    expect(rows.map((row) => Number(row.id)).sort()).toEqual(
      [
        idOf.get('sqlspec-mgr')!,
        idOf.get('sqlspec-zam')!,
        idOf.get('sqlspec-dir')!,
      ].sort(),
    );
  });

  // Петлю нельзя завести через приложение — её ставит проверка в OrgService.
  // Но прямой UPDATE в базе мимо приложения возможен, и тогда рекурсия без
  // `CYCLE` не вернула бы ошибку, а держала бы соединение вечно.
  describe('когда в данных уже есть петля', () => {
    beforeAll(async () => {
      await dataSource
        .getRepository(Account)
        .update(
          { id: idOf.get('sqlspec-dir') },
          { managerId: idOf.get('sqlspec-mgr') },
        );
    });

    afterAll(async () => {
      await dataSource
        .getRepository(Account)
        .update({ id: idOf.get('sqlspec-dir') }, { managerId: null });
    });

    it('should_stop_instead_of_hanging_when_walking_up_a_loop', async () => {
      const rows = await dataSource.query<{ id: number }[]>(ANCESTORS_SQL, [
        idOf.get('sqlspec-mgr'),
      ]);
      // Каждый узел ровно один раз: строку, замкнувшую круг, запрос отсекает.
      const ids = rows.map((row) => Number(row.id));
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toHaveLength(3);
    });

    it('should_stop_instead_of_hanging_when_aggregating_a_loop', async () => {
      const [row] = await metrics(['sqlspec-dir']);
      // Пять задач, а не бесконечность: каждый узел учтён однажды.
      expect(row.subtreeTotal).toBe(5);
      expect(row.subtreeDone).toBe(2);
    });
  });

  describe('колонки узла', () => {
    const nodes = (
      withRole: boolean,
      includeInactive: boolean,
    ): Promise<NodeRow[]> =>
      dataSource.query<NodeRow[]>(ALL_NODES_SQL, [
        TODAY,
        withRole,
        includeInactive,
      ]);

    it('should_report_how_many_direct_reports_each_node_has', async () => {
      const rows = await nodes(false, false);
      const find = (login: string): NodeRow =>
        rows.find((row) => Number(row.id) === idOf.get(login))!;

      expect(find('sqlspec-dir').childCount).toBe(1);
      expect(find('sqlspec-zam').childCount).toBe(1);
      // Лист: кнопки раскрытия у него не будет.
      expect(find('sqlspec-mgr').childCount).toBe(0);
      expect(find('sqlspec-orphan').childCount).toBe(0);
    });

    it('should_hide_the_login_role_from_whoever_may_not_see_it', async () => {
      const hidden = await nodes(false, false);
      const shown = await nodes(true, false);
      const find = (rows: NodeRow[]): NodeRow =>
        rows.find((row) => Number(row.id) === idOf.get('sqlspec-zam'))!;

      expect(find(hidden).roleName).toBeNull();
      expect(find(shown).roleName).toBe('Сотрудник');
    });

    it('should_return_the_roots_when_no_parent_is_given', async () => {
      const rows = await dataSource.query<NodeRow[]>(CHILDREN_SQL, [
        TODAY,
        false,
        false,
        null,
      ]);
      const ours = rows.filter((row) =>
        [idOf.get('sqlspec-dir'), idOf.get('sqlspec-orphan')].includes(
          Number(row.id),
        ),
      );
      expect(ours).toHaveLength(2);
      expect(ours.every((row) => row.managerId === null)).toBe(true);
    });

    it('should_return_direct_reports_of_the_given_parent', async () => {
      const rows = await dataSource.query<NodeRow[]>(CHILDREN_SQL, [
        TODAY,
        false,
        false,
        idOf.get('sqlspec-dir'),
      ]);
      expect(rows.map((row) => Number(row.id))).toEqual([
        idOf.get('sqlspec-zam'),
      ]);
    });
  });
});
