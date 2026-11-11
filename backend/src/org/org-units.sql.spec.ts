import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes, randomInt } from 'node:crypto';
import { DataSource, In } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import type { AuthenticatedUser } from '../auth/auth.types';
import { dataSourceOptions } from '../config/typeorm.config';
import { OrgUnit } from './entities/org-unit.entity';
import { OrgUnitsService, type OrgUnitView } from './org-units.service';
import { CENTRAL_OFFICE } from './org-units.sql';

/**
 * Оргструктура из блоков против настоящего PostgreSQL: люди ЦА стоят в
 * блоке по должности, спорная должность (у двух блоков) — только по
 * закреплению, закрепление сильнее должности; петли, удаление.
 *
 * База: `control_like_test` (или TEST_DB_DATABASE).
 */
jest.setTimeout(120_000);

const TEST_DATABASE = process.env.TEST_DB_DATABASE ?? 'control_like_test';
const ACTOR = { id: 1, username: 'admin' } as AuthenticatedUser;

describe('OrgUnitsService (PostgreSQL)', () => {
  let db: DataSource;
  let units: OrgUnitsService;
  const suffix = randomBytes(4).toString('hex');
  const name = (base: string): string => `ou_${base}_${suffix}`;
  const created: number[] = [];
  const accounts: number[] = [];
  const titles: string[] = [];

  // Должности теста — в справочнике: блоку можно задать только их.
  const title = (base: string): string => `ou_${base}_${suffix}`;

  const unitNamed = (rows: OrgUnitView[], base: string): OrgUnitView =>
    rows.find((row) => row.name === name(base))!;

  const person = async (
    fullName: string,
    position: string,
    { pssiName = CENTRAL_OFFICE, isActive = true } = {},
  ): Promise<number> => {
    const { identifiers } = await db.getRepository(Account).insert({
      username: `ou_${randomBytes(4).toString('hex')}`,
      fullName,
      position,
      phone: `+996${randomInt(100000000, 999999999)}`,
      pssiName,
      isActive,
    });
    const id = Number(identifiers[0].id);
    accounts.push(id);
    return id;
  };

  const create = async (
    base: string,
    parentId: number | null,
    positions: string[] = [],
    kind: 'leadership' | 'unit' = 'unit',
  ): Promise<number> => {
    const rows = await units.create(
      { name: name(base), kind, parentId, positions },
      ACTOR,
    );
    const id = unitNamed(rows, base).id;
    created.push(id);
    return id;
  };

  beforeAll(async () => {
    if (!TEST_DATABASE.includes('test')) {
      throw new Error('Нужна тестовая база (имя содержит «test»)');
    }
    db = new DataSource({
      ...dataSourceOptions,
      database: TEST_DATABASE,
    } as typeof dataSourceOptions);
    await db.initialize();
    await db.runMigrations();
    units = new OrgUnitsService(db.getRepository(OrgUnit));
    for (const base of ['head', 'spec', 'deputy']) {
      titles.push(title(base));
      await db.query(
        `INSERT INTO "config_option" ("category", "value") VALUES ('position', $1)`,
        [title(base)],
      );
    }
  });

  afterAll(async () => {
    await db.getRepository(Account).delete({ id: In(accounts) });
    for (const id of [...created].reverse()) {
      await db.getRepository(OrgUnit).delete({ id });
    }
    await db.query(
      `DELETE FROM "config_option" WHERE "category" = 'position' AND "value" = ANY($1)`,
      [titles],
    );
    await db.destroy();
  });

  // Должность — это и есть место в блоке: ставить людей руками не нужно.
  it('should_place_people_by_their_position', async () => {
    const top = await create('top', null, [title('head')], 'leadership');
    const dept = await create('dept', top, [title('spec')]);
    await person('Асанов Асан', title('head'));
    await person('Бекова Бермет', title('spec'));
    await person('Уволенный', title('spec'), { isActive: false });
    await person('Районный', title('spec'), { pssiName: 'ПССИ Нарын' });

    const rows = await units.list();
    expect(unitNamed(rows, 'top')).toMatchObject({
      ownCount: 1,
      holderName: 'Асанов Асан',
    });
    // Выключенная карточка и сотрудник ПССИ в блоке ЦА не считаются.
    expect(unitNamed(rows, 'dept').ownCount).toBe(1);
    expect(await units.people(dept)).toEqual([
      expect.objectContaining({ fullName: 'Бекова Бермет', pinned: false }),
    ]);
  });

  it('should_refuse_a_position_outside_the_directory', async () => {
    await expect(
      units.create(
        {
          name: name('typo'),
          kind: 'unit',
          parentId: null,
          positions: ['Несуществующая должность'],
        },
        ACTOR,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  // Одна должность у двух блоков (два зама) — по ней никто не ставится, пока
  // не закрепят; закрепление ставит человека в нужный блок.
  it('should_place_a_shared_position_only_by_pinning', async () => {
    const top = unitNamed(await units.list(), 'top').id;
    const left = await create('left', top, [title('deputy')], 'leadership');
    const right = await create('right', top, [title('deputy')], 'leadership');
    const first = await person('Первый Зам', title('deputy'));

    let rows = await units.list();
    expect(unitNamed(rows, 'left').ownCount).toBe(0);
    expect(unitNamed(rows, 'right').ownCount).toBe(0);
    const before = (await units.candidates()).find(
      (row) => row.accountId === first,
    )!;
    expect(before).toMatchObject({ orgUnitId: null, titleUnits: 2 });

    await units.addMembers(right, { accountIds: [first] }, ACTOR);
    rows = await units.list();
    expect(unitNamed(rows, 'right')).toMatchObject({
      ownCount: 1,
      holderName: 'Первый Зам',
    });
    expect(unitNamed(rows, 'left').ownCount).toBe(0);
    expect(await units.people(right)).toEqual([
      expect.objectContaining({ fullName: 'Первый Зам', pinned: true }),
    ]);

    await units.removeMember(right, first, ACTOR);
    expect(unitNamed(await units.list(), 'right').ownCount).toBe(0);
    void left;
  });

  // Открепить можно только закреплённого: стоящий по должности уходит из
  // блока сменой должности, а не кнопкой.
  it('should_not_unpin_someone_placed_by_position', async () => {
    const rows = await units.list();
    const dept = unitNamed(rows, 'dept').id;
    const [byPosition] = await units.people(dept);

    await expect(
      units.removeMember(dept, byPosition.accountId, ACTOR),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('should_refuse_a_loop_and_a_delete_with_children', async () => {
    const rows = await units.list();
    const top = unitNamed(rows, 'top').id;
    const dept = unitNamed(rows, 'dept').id;

    await expect(
      units.update(top, { parentId: dept }, ACTOR),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(units.remove(top, ACTOR)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  // Удаление блока без подчинённых: люди уходят вместе с ним, закрепление
  // снимается само.
  it('should_delete_a_block_together_with_its_pins', async () => {
    const rows = await units.list();
    const top = unitNamed(rows, 'top').id;
    const solo = await create('solo', top);
    const pinned = await person('Закреплённый', title('spec'));
    await units.addMembers(solo, { accountIds: [pinned] }, ACTOR);

    const after = await units.remove(solo, ACTOR);
    created.splice(created.indexOf(solo), 1);
    expect(after.some((row) => row.id === solo)).toBe(false);
    const account = await db
      .getRepository(Account)
      .findOneByOrFail({ id: pinned });
    expect(account.orgUnitId).toBeNull();
  });
});
