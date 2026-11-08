import { DataSource, type QueryRunner } from 'typeorm';
import { dataSourceOptions } from '../config/typeorm.config';
import { Account } from '../accounts/entities/account.entity';
import { User } from '../users/entities/user.entity';
import { Task } from '../tasks/task.entity';
import { OrgPosition } from './entities/org-position.entity';
import type { OrgSecondment } from './dto/org-node.dto';
import { ORG_SECONDMENTS_SQL } from './org-secondments.sql';
import {
  SECONDMENT_TASK_METRICS_SQL,
  SUBTREE_TASK_METRICS_SQL,
} from './org.sql';

jest.setTimeout(120_000);
const FIRST = '2026-09-01';
const LAST = '2026-09-30';
const START = new Date('2026-08-31T18:00:00Z');
const END = new Date('2026-09-30T18:00:00Z');
const SOURCE = 'secondment-spec-source';
const TARGET = 'secondment-spec-target';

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
interface MetricsRow {
  positionId: number;
  subtreeTotal: number;
  subtreeDone: number;
  ownTotal: number;
}

describe('Secondments in the real org hierarchy', () => {
  let db: DataSource;
  let runner: QueryRunner;
  let root: OrgPosition;
  let home: OrgPosition;
  let host: OrgPosition;
  let leaf: OrgPosition;
  let person: Account;
  let login: User;

  beforeAll(async () => {
    db = new DataSource({
      ...dataSourceOptions,
      database: process.env.TEST_DB_DATABASE ?? 'control_like_test',
    } as typeof dataSourceOptions);
    await db.initialize();
    await db.runMigrations();
  });
  afterAll(async () => {
    if (db?.isInitialized) await db.destroy();
  });
  beforeEach(async () => {
    runner = db.createQueryRunner();
    await runner.startTransaction();
    const positions = runner.manager.getRepository(OrgPosition);
    root = await positions.save(
      positions.create({
        title: 'Root',
        pssiName: 'secondment-spec-all',
        subdivisionId: await subdivisionIdOf(
          runner.manager,
          'secondment-spec-all',
        ),
        parentId: null,
      }),
    );
    home = await positions.save(
      positions.create({
        title: 'Home',
        pssiName: SOURCE,
        subdivisionId: await subdivisionIdOf(runner.manager, SOURCE),
        parentId: root.id,
      }),
    );
    host = await positions.save(
      positions.create({
        title: 'Host',
        pssiName: TARGET,
        subdivisionId: await subdivisionIdOf(runner.manager, TARGET),
        parentId: root.id,
      }),
    );
    leaf = await positions.save(
      positions.create({
        title: 'Leaf',
        pssiName: TARGET,
        subdivisionId: await subdivisionIdOf(runner.manager, TARGET),
        parentId: host.id,
      }),
    );
    const accounts = runner.manager.getRepository(Account);
    person = await accounts.save(
      accounts.create({
        username: 'secondment-spec-person',
        telegramUsername: 'secondment-spec-login',
        phone: '+996777991122',
        fullName: 'Secondment',
        position: 'Home',
        positionId: home.id,
        pssiName: SOURCE,
        subdivisionId: await subdivisionIdOf(runner.manager, SOURCE),
        secondedTo: TARGET,
        secondedFrom: '2026-09-10',
        secondedUntil: '2026-09-20',
        isActive: true,
        showsInstagram: false,
      }),
    );
    const users = runner.manager.getRepository(User);
    login = await users.save(
      users.create({
        username: 'secondment-spec-login',
        passwordHash: 'x',
        role: 'user',
      }),
    );
    const tasks = runner.manager.getRepository(Task);
    for (const status of ['Принято', 'Выполнено'] as const) {
      await tasks.save(
        tasks.create({
          title: 'Secondment test',
          assigneeId: login.id,
          createdById: login.id,
          assignedById: login.id,
          status,
          createdAt: new Date('2026-09-12T05:00:00Z'),
        }),
      );
    }
  });
  afterEach(async () => {
    await runner.rollbackTransaction();
    await runner.release();
  });
  const guests = (first = FIRST, last = LAST, metrics = false, role = false) =>
    runner.manager.query<OrgSecondment[]>(ORG_SECONDMENTS_SQL, [
      first,
      last,
      role,
      START,
      END,
      metrics,
      'Принято',
    ]);
  const totals = (include = true) =>
    runner.manager.query<MetricsRow[]>(
      include ? SECONDMENT_TASK_METRICS_SQL : SUBTREE_TASK_METRICS_SQL,
      include
        ? [
            [root.id, home.id, host.id, leaf.id],
            START,
            END,
            'Принято',
            FIRST,
            LAST,
          ]
        : [[root.id, home.id, host.id, leaf.id], START, END, 'Принято'],
    );

  it('counts the same tasks in both districts, once in their common ancestor, never in a host leaf', async () => {
    const rows = await totals();
    const row = (id: number) => rows.find((r) => r.positionId === id);
    expect(row(root.id)).toMatchObject({ subtreeTotal: 2, subtreeDone: 1 });
    expect(row(home.id)).toMatchObject({ subtreeTotal: 2, ownTotal: 2 });
    expect(row(host.id)).toMatchObject({ subtreeTotal: 2, ownTotal: 0 });
    expect(row(leaf.id)).toMatchObject({ subtreeTotal: 0, ownTotal: 0 });
    expect(
      (
        await runner.manager
          .getRepository(Account)
          .findOneByOrFail({ id: person.id })
      ).positionId,
    ).toBe(home.id);
    expect(
      (await totals(false)).find((r) => r.positionId === host.id)?.subtreeTotal,
    ).toBe(0);
  });
  it('returns only public fields and keeps private roles and task counts out of the ordinary tree', async () => {
    const [row] = await guests();
    expect(row.targetPositionId).toBe(host.id);
    expect(row.metrics).toBeNull();
    expect(row.holder.username).toBeNull();
    expect(row.holder.roleName).toBeNull();
    expect(Object.keys(row.holder).sort()).toEqual(
      [
        'id',
        'fullName',
        'username',
        'pssiName',
        'isActive',
        'hasAvatar',
        'updatedAt',
        'roleName',
      ].sort(),
    );
    const [withMetrics] = await guests(FIRST, LAST, true, true);
    expect(withMetrics.metrics).toEqual({ total: 2, done: 1 });
    expect(typeof withMetrics.holder.roleName).toBe('string');
  });
  it('uses inclusive dates and period overlap, excludes future/ended/malformed commands', async () => {
    expect(await guests('2026-09-09', '2026-09-09')).toEqual([]);
    expect(await guests('2026-09-10', '2026-09-10')).toHaveLength(1);
    expect(await guests('2026-09-20', '2026-09-20')).toHaveLength(1);
    expect(await guests('2026-09-21', '2026-09-21')).toEqual([]);
    expect(await guests('2026-10-01', '2026-09-30')).toEqual([]);
    await runner.manager
      .getRepository(Account)
      .update(person.id, { secondedUntil: null });
    expect(await guests('2026-10-10', '2026-10-10')).toHaveLength(1);
    await runner.manager
      .getRepository(Account)
      .update(person.id, { secondedUntil: '2026-09-01' });
    expect(await guests()).toEqual([]);
    await runner.manager
      .getRepository(Account)
      .update(person.id, { secondedUntil: null, isActive: false });
    expect((await guests(FIRST, LAST, true))[0]).toMatchObject({
      holder: { isActive: false },
      metrics: { total: 2, done: 1 },
    });
    expect(
      (await totals()).find((r) => r.positionId === host.id)?.subtreeTotal,
    ).toBe(2);
  });
  it('handles a person without a position, ambiguous host entries, and an absent host', async () => {
    await runner.manager
      .getRepository(Account)
      .update(person.id, { positionId: null });
    expect((await guests(FIRST, LAST, true))[0]).toMatchObject({
      sourcePositionId: null,
      metrics: { total: 2, done: 1 },
    });
    expect(
      (await totals()).find((r) => r.positionId === host.id)?.subtreeTotal,
    ).toBe(2);
    const positions = runner.manager.getRepository(OrgPosition);
    await positions.save(
      positions.create({
        title: 'Another host root',
        pssiName: TARGET,
        subdivisionId: await subdivisionIdOf(runner.manager, TARGET),
        parentId: null,
      }),
    );
    expect((await guests())[0].targetPositionId).toBeNull();
    await runner.manager
      .getRepository(Account)
      .update(person.id, { secondedTo: 'No such unit' });
    expect((await guests())[0].targetPositionId).toBeNull();
  });
  it('deduplicates login aliases and terminates a cycle in the physical tree', async () => {
    const accounts = runner.manager.getRepository(Account);
    await accounts.save(
      accounts.create({
        username: 'secondment-spec-alias',
        telegramUsername: login.username,
        phone: '+996777991123',
        pssiName: TARGET,
        subdivisionId: await subdivisionIdOf(runner.manager, TARGET),
        positionId: leaf.id,
      }),
    );
    await runner.manager
      .getRepository(OrgPosition)
      .update(root.id, { parentId: leaf.id });
    expect(
      (await totals()).find((r) => r.positionId === root.id)?.subtreeTotal,
    ).toBe(2);
  });
});
