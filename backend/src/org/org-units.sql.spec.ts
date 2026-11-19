import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes, randomInt } from 'node:crypto';
import { DataSource, In } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import type { AuthenticatedUser } from '../auth/auth.types';
import { todayIsoInAppZone } from '../common/time.constants';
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
    overrides: Partial<
      Pick<
        Account,
        | 'pssiName'
        | 'isActive'
        | 'username'
        | 'showsInstagram'
        | 'birthDate'
        | 'secondedTo'
        | 'secondedFrom'
        | 'secondedUntil'
      >
    > = {},
  ): Promise<number> => {
    const { identifiers } = await db.getRepository(Account).insert({
      username: `ou_${randomBytes(4).toString('hex')}`,
      fullName,
      position,
      phone: `+996${randomInt(100000000, 999999999)}`,
      pssiName: CENTRAL_OFFICE,
      isActive: true,
      ...overrides,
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
  const testSubdivisions = [pssi('osh'), pssi('card')];

  // Даты командировок — от сегодняшнего дня приложения, а не литералами:
  // иначе тест протух бы в тот день, когда литерал станет прошлым.
  const daysFromToday = (days: number): string => {
    const date = new Date(`${todayIsoInAppZone()}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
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
    for (const base of ['head', 'spec', 'deputy', 'card']) {
      titles.push(title(base));
      await db.query(
        `INSERT INTO "config_option" ("category", "value") VALUES ('position', $1)`,
        [title(base)],
      );
    }
    for (const subdivision of testSubdivisions) {
      await db.query(
        `INSERT INTO "config_option" ("category", "value") VALUES ('subdivision', $1)`,
        [subdivision],
      );
    }
  });

  afterAll(async () => {
    await db.getRepository(Account).delete({ id: In(accounts) });
    for (const id of [...created].reverse()) {
      await db.getRepository(OrgUnit).delete({ id });
    }
    await db.query(
      `DELETE FROM "config_option" WHERE ("category" = 'position' AND "value" = ANY($1)) OR ("category" = 'subdivision' AND "value" = ANY($2))`,
      [titles, testSubdivisions],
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

  describe('personCard', () => {
    // Ключи сравниваются списком целиком, а не «нет ли телефона»: новое поле
    // не должно уйти коллегам молча.
    it('should_hand_out_exactly_the_public_fields', async () => {
      const id = await person('Карточкин Публичный', title('card'), {
        birthDate: '1990-06-15',
      });

      const card = await units.personCard(id);

      expect(Object.keys(card).sort()).toEqual([
        'birthDate',
        'fullName',
        'hasAvatar',
        'id',
        'position',
        'pssiName',
        'secondedTo',
        'units',
        'updatedAt',
        'username',
      ]);
      expect(card).toMatchObject({
        id,
        fullName: 'Карточкин Публичный',
        position: title('card'),
        pssiName: CENTRAL_OFFICE,
        birthDate: '1990-06-15',
        hasAvatar: false,
      });
      expect(card.updatedAt).toBeInstanceOf(Date);
    });

    // По должности, по подразделению и поимённо — каждый блок один раз, даже
    // если человек стоит в нём по двум причинам сразу.
    it('should_list_every_block_of_the_person_once', async () => {
      const top = await create('card_top', null);
      const byPosition = await create('card_pos', top, [title('card')]);
      const bySubdivision = await create('card_sub', top, [], 'unit', [
        pssi('card'),
      ]);
      const byName = await create('card_name', top);
      await units.update(byPosition, { labelKy: 'Кызмат блогу' }, ACTOR);
      const id = await person('Карточкин Блочный', title('card'), {
        pssiName: pssi('card'),
      });
      await units.addMembers(byName, { accountIds: [id] }, ACTOR);
      await units.addMembers(byPosition, { accountIds: [id] }, ACTOR);

      const card = await units.personCard(id);

      expect(card.units).toEqual([
        {
          id: byPosition,
          name: name('card_pos'),
          labelRu: null,
          labelKy: 'Кызмат блогу',
        },
        {
          id: bySubdivision,
          name: name('card_sub'),
          labelRu: null,
          labelKy: null,
        },
        { id: byName, name: name('card_name'), labelRu: null, labelKy: null },
      ]);
    });

    // Человек ПССИ стоит в «Территориальных подразделениях» по подразделению,
    // а в `unit_members` его нет — блоков у него ноль.
    it('should_give_an_empty_list_of_blocks_to_a_pssi_person', async () => {
      const id = await person('Районный Карточкин', `ou_nobody_${suffix}`, {
        pssiName: pssi('naryn'),
      });

      expect((await units.personCard(id)).units).toEqual([]);
    });

    it('should_hand_out_null_instead_of_a_hidden_instagram_login', async () => {
      const shown = await person('Открытый', `ou_nobody_${suffix}`, {
        username: `ou_shown_${suffix}`,
        showsInstagram: true,
      });
      const hidden = await person('Скрытный', `ou_nobody_${suffix}`, {
        username: `ou_hidden_${suffix}`,
        showsInstagram: false,
      });

      expect((await units.personCard(shown)).username).toBe(
        `ou_shown_${suffix}`,
      );
      expect((await units.personCard(hidden)).username).toBeNull();
    });

    // Коллеге — только место на сегодня; сроки не уходят никогда.
    it('should_show_only_the_place_of_a_secondment_in_force_today', async () => {
      const place = 'ПССИ Ош';
      const seconded = (from: number, until: number | null) =>
        person('Командированный', `ou_nobody_${suffix}`, {
          secondedTo: place,
          secondedFrom: daysFromToday(from),
          secondedUntil: until === null ? null : daysFromToday(until),
        });
      const current = await seconded(-1, 1);
      const openEnded = await seconded(-1, null);
      const future = await seconded(2, 5);
      const expired = await seconded(-5, -1);

      expect((await units.personCard(current)).secondedTo).toBe(place);
      expect((await units.personCard(openEnded)).secondedTo).toBe(place);
      expect((await units.personCard(future)).secondedTo).toBeNull();
      expect((await units.personCard(expired)).secondedTo).toBeNull();
      expect(await units.personCard(current)).not.toHaveProperty(
        'secondedUntil',
      );
    });

    it('should_refuse_a_dismissed_or_unknown_person', async () => {
      const dismissed = await person('Уволенный Карточкин', title('card'), {
        isActive: false,
      });

      await expect(units.personCard(dismissed)).rejects.toThrow(
        new NotFoundException('Сотрудник не найден или уволен'),
      );
      await expect(units.personCard(2_147_483_000)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
