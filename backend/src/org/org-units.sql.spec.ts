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
 * Оргструктура из блоков против настоящего PostgreSQL. Состав блока — все с
 * его должностями, все из его подразделений и добавленные поимённо; человек
 * может стоять в нескольких блоках. Петли, удаление.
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
    subdivisions: string[] = [],
  ): Promise<number> => {
    const rows = await units.create(
      { name: name(base), kind, parentId, positions, subdivisions },
      ACTOR,
    );
    const id = unitNamed(rows, base).id;
    created.push(id);
    return id;
  };

  const pssi = (base: string): string => `ou_pssi_${base}_${suffix}`;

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
    await db.query(
      `INSERT INTO "config_option" ("category", "value") VALUES ('subdivision', $1)`,
      [pssi('osh')],
    );
  });

  afterAll(async () => {
    await db.getRepository(Account).delete({ id: In(accounts) });
    for (const id of [...created].reverse()) {
      await db.getRepository(OrgUnit).delete({ id });
    }
    await db.query(
      `DELETE FROM "config_option" WHERE ("category" = 'position' AND "value" = ANY($1)) OR ("category" = 'subdivision' AND "value" = $2)`,
      [titles, pssi('osh')],
    );
    await db.destroy();
  });

  // «Все с этой должностью» — из любого подразделения; уволенный не считается.
  it('should_place_everyone_with_a_position_of_the_block', async () => {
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
    expect(unitNamed(rows, 'dept').ownCount).toBe(2);
    const people = await units.people(dept);
    expect(people).toHaveLength(2);
    expect(people).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          fullName: 'Бекова Бермет',
          byPosition: true,
          bySubdivision: false,
          pinned: false,
        }),
        expect.objectContaining({ fullName: 'Районный', byPosition: true }),
      ]),
    );
  });

  // Подразделение целиком: все действующие люди с этим ПССИ в карточке.
  it('should_place_a_whole_subdivision', async () => {
    const top = unitNamed(await units.list(), 'top').id;
    await person('Ошский Первый', 'Сот аткаруучу', { pssiName: pssi('osh') });
    await person('Ошский Второй', 'Иш-кагаздарын', { pssiName: pssi('osh') });
    const osh = await create('osh', top, [], 'unit', [pssi('osh')]);

    expect(unitNamed(await units.list(), 'osh').ownCount).toBe(2);
    expect((await units.people(osh)).map((p) => p.bySubdivision)).toEqual([
      true,
      true,
    ]);
  });

  // Функциональные обязанности блока — свободный текст: пишут, правят,
  // пустой текст очищает.
  it('should_keep_and_clear_the_duties_of_a_block', async () => {
    const rows = await units.create(
      {
        name: name('duties'),
        kind: 'unit',
        parentId: null,
        duties: '  Учёт кадров\nПовышение квалификации  ',
      },
      ACTOR,
    );
    const id = unitNamed(rows, 'duties').id;
    created.push(id);
    expect(unitNamed(rows, 'duties').duties).toBe(
      'Учёт кадров\nПовышение квалификации',
    );

    await units.update(id, { duties: 'Бухгалтерский учёт' }, ACTOR);
    expect(unitNamed(await units.list(), 'duties').duties).toBe(
      'Бухгалтерский учёт',
    );

    await units.update(id, { duties: '   ' }, ACTOR);
    expect(unitNamed(await units.list(), 'duties').duties).toBeNull();
  });

  // Название блока на втором языке: пишут, правят, пустое — убирает перевод.
  it('should_keep_and_clear_the_translation_of_a_block_name', async () => {
    const rows = await units.create(
      {
        name: name('label'),
        kind: 'unit',
        parentId: null,
        labelKy: '  Кадрлар бөлүмү ',
      },
      ACTOR,
    );
    const id = unitNamed(rows, 'label').id;
    created.push(id);
    expect(unitNamed(rows, 'label')).toMatchObject({
      labelRu: null,
      labelKy: 'Кадрлар бөлүмү',
    });

    await units.update(id, { labelRu: 'Отдел кадров', labelKy: '' }, ACTOR);
    expect(unitNamed(await units.list(), 'label')).toMatchObject({
      labelRu: 'Отдел кадров',
      labelKy: null,
    });
  });

  it('should_refuse_an_unknown_position_or_subdivision', async () => {
    await expect(
      units.create(
        {
          name: name('typo'),
          kind: 'unit',
          parentId: null,
          positions: ['Нет такой'],
        },
        ACTOR,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      units.create(
        {
          name: name('typo2'),
          kind: 'unit',
          parentId: null,
          subdivisions: ['Нет такого ПССИ'],
        },
        ACTOR,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  // Конкретные люди — поимённо; человек может стоять в нескольких блоках.
  it('should_add_specific_people_and_allow_several_blocks', async () => {
    const top = unitNamed(await units.list(), 'top').id;
    const left = await create('left', top, [title('deputy')], 'leadership');
    const right = await create('right', top, [], 'leadership');
    const deputy = await person('Первый Зам', title('deputy'));

    await units.addMembers(right, { accountIds: [deputy] }, ACTOR);
    await units.addMembers(right, { accountIds: [deputy] }, ACTOR); // повтор — не ошибка

    const rows = await units.list();
    expect(unitNamed(rows, 'left').holderName).toBe('Первый Зам');
    expect(unitNamed(rows, 'right')).toMatchObject({
      ownCount: 1,
      holderName: 'Первый Зам',
    });
    expect(await units.people(right)).toEqual([
      expect.objectContaining({
        fullName: 'Первый Зам',
        pinned: true,
        byPosition: false,
      }),
    ]);
    const candidate = (await units.candidates()).find(
      (c) => c.accountId === deputy,
    )!;
    expect([...candidate.unitIds].sort()).toEqual([left, right].sort());

    await units.removeMember(right, deputy, ACTOR);
    expect(unitNamed(await units.list(), 'right').ownCount).toBe(0);
  });

  // Убрать поимённо можно только добавленного поимённо: стоящий по должности
  // или подразделению уходит вместе с должностью/подразделением блока.
  it('should_not_remove_someone_placed_by_position', async () => {
    const dept = unitNamed(await units.list(), 'dept').id;
    const [byPosition] = await units.people(dept);

    await expect(
      units.removeMember(dept, byPosition.accountId, ACTOR),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('should_list_a_central_office_person_outside_every_block_as_unplaced', async () => {
    const loner = await person('Без блока', 'ou_nobody');

    const candidate = (await units.candidates()).find(
      (c) => c.accountId === loner,
    )!;
    expect(candidate).toMatchObject({ unitIds: [], pssiName: CENTRAL_OFFICE });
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

  it('should_delete_a_block_together_with_its_people_added_by_name', async () => {
    const top = unitNamed(await units.list(), 'top').id;
    const solo = await create('solo', top);
    const pinned = await person('Поимённый', title('spec'));
    await units.addMembers(solo, { accountIds: [pinned] }, ACTOR);

    const after = await units.remove(solo, ACTOR);
    created.splice(created.indexOf(solo), 1);
    expect(after.some((row) => row.id === solo)).toBe(false);
    const [{ count }] = await db.query<{ count: number }[]>(
      `SELECT count(*)::int AS "count" FROM "org_unit_member" WHERE "unitId" = $1`,
      [solo],
    );
    expect(count).toBe(0);
  });
});
