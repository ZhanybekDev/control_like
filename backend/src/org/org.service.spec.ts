import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Account } from '../accounts/entities/account.entity';
import type { AuthenticatedUser } from '../auth/auth.types';
import { OrgPosition } from './entities/org-position.entity';
import { OrgService, canSeeRole } from './org.service';

const actor = (over: Partial<AuthenticatedUser> = {}): AuthenticatedUser => ({
  id: 1,
  username: 'hr',
  role: 'hr',
  roleName: 'Кадровик',
  permissions: ['org.manage'],
  isSuperuser: false,
  mustChangePassword: false,
  ...over,
});

describe('OrgService', () => {
  let service: OrgService;

  const positions = {
    findOne: jest.fn(),
    exists: jest.fn(),
    update: jest.fn(),
    query: jest.fn(),
    count: jest.fn(),
    create: jest.fn((row: object) => row),
    save: jest.fn(),
    delete: jest.fn(),
    manager: { transaction: jest.fn() },
  };
  const accounts = {
    findOne: jest.fn(),
    count: jest.fn(),
    query: jest.fn(),
  };

  /**
   * Менеджер транзакции поверх тех же моков: правка иерархии идёт под замком
   * и одной транзакцией, но проверять в ней надо ровно те же вызовы. Замки —
   * не запросы к данным, и мокам их отдавать незачем.
   */
  const manager = {
    query: (sql: string, parameters?: unknown[]): Promise<unknown[]> =>
      sql.includes('pg_advisory_xact_lock')
        ? Promise.resolve([])
        : (positions.query(sql, parameters) as Promise<unknown[]>),
    findOne: (entity: unknown, options: unknown): Promise<unknown> =>
      (entity === Account
        ? accounts.findOne(options)
        : positions.findOne(options)) as Promise<unknown>,
    count: (entity: unknown, options: unknown): Promise<number> =>
      (entity === Account
        ? accounts.count(options)
        : positions.count(options)) as Promise<number>,
    update: (
      _entity: unknown,
      criteria: unknown,
      patch: unknown,
    ): Promise<unknown> =>
      positions.update(criteria, patch) as Promise<unknown>,
    delete: (_entity: unknown, criteria: unknown): Promise<unknown> =>
      positions.delete(criteria) as Promise<unknown>,
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    positions.create.mockImplementation((row: object) => row);
    positions.manager.transaction.mockImplementation(
      (run: (manager: unknown) => unknown) => run(manager),
    );
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrgService,
        { provide: getRepositoryToken(OrgPosition), useValue: positions },
        { provide: getRepositoryToken(Account), useValue: accounts },
      ],
    }).compile();
    service = module.get(OrgService);
  });

  /** Ответ `ANCESTORS_SQL`: цепочка вверх от должности, считая её саму. */
  const ancestors = (...ids: number[]): void => {
    positions.query.mockResolvedValueOnce(ids.map((id) => ({ id })));
  };

  /** Ответ на перечитывание узла после записи. */
  const nodeRow = (id: number): void => {
    positions.query.mockResolvedValueOnce([
      { id, parentId: null, holder: null },
    ]);
  };

  const position = (id: number, parentId: number | null = null) => ({
    id,
    title: 'Специалист',
    pssiName: 'ПССИ Нарын',
    parentId,
  });

  describe('setParent', () => {
    it('should_reject_when_the_position_does_not_exist', async () => {
      positions.findOne.mockResolvedValueOnce(null);

      await expect(service.setParent(7, 3, actor())).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(positions.update).not.toHaveBeenCalled();
    });

    it('should_reject_when_the_parent_does_not_exist', async () => {
      positions.findOne
        .mockResolvedValueOnce(position(7))
        .mockResolvedValueOnce(null);

      await expect(service.setParent(7, 3, actor())).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(positions.update).not.toHaveBeenCalled();
    });

    // Отдельная ошибка, а не «цикл»: тот, кто подчинил должность самой себе,
    // ошибся иначе, чем тот, кто замкнул цепочку через три уровня.
    it('should_reject_hanging_a_position_under_itself', async () => {
      positions.findOne.mockResolvedValueOnce(position(7));

      await expect(service.setParent(7, 7, actor())).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(positions.update).not.toHaveBeenCalled();
    });

    it('should_reject_when_the_new_parent_is_a_subordinate', async () => {
      positions.findOne
        .mockResolvedValueOnce(position(1))
        .mockResolvedValueOnce(position(3, 2));
      // Вверх от должности 3: 3 → 2 → 1. Единица в цепочке, значит связь
      // замкнула бы кольцо.
      ancestors(3, 2, 1);

      await expect(service.setParent(1, 3, actor())).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(positions.update).not.toHaveBeenCalled();
    });

    it('should_save_when_the_new_parent_is_outside_the_subtree', async () => {
      positions.findOne
        .mockResolvedValueOnce(position(5))
        .mockResolvedValueOnce(position(2, 1));
      ancestors(2, 1);
      positions.update.mockResolvedValueOnce({ affected: 1 });
      nodeRow(5);

      await service.setParent(5, 2, actor());

      expect(positions.update).toHaveBeenCalledWith({ id: 5 }, { parentId: 2 });
    });

    // `null` — команда «сделать корнем», а не пропуск поля: проверять цепочку
    // не у чего, и лишний запрос к базе здесь был бы ошибкой.
    it('should_detach_without_walking_the_hierarchy', async () => {
      positions.findOne.mockResolvedValueOnce(position(5, 2));
      positions.update.mockResolvedValueOnce({ affected: 1 });
      nodeRow(5);

      await service.setParent(5, null, actor());

      expect(positions.update).toHaveBeenCalledWith(
        { id: 5 },
        { parentId: null },
      );
      // Единственный query — перечитывание узла для ответа.
      expect(positions.query).toHaveBeenCalledTimes(1);
    });
  });

  describe('create', () => {
    it('should_store_the_trimmed_key_under_the_given_parent', async () => {
      positions.findOne.mockResolvedValueOnce(position(2));
      positions.save.mockResolvedValueOnce({ id: 9 });
      nodeRow(9);

      await service.create(
        { title: '  Начальник ПССИ ', pssiName: 'ПССИ Нарын', parentId: 2 },
        actor(),
      );

      expect(positions.save).toHaveBeenCalledWith({
        title: 'Начальник ПССИ',
        pssiName: 'ПССИ Нарын',
        parentId: 2,
      });
    });

    it('should_reject_a_parent_that_does_not_exist', async () => {
      positions.findOne.mockResolvedValueOnce(null);

      await expect(
        service.create(
          { title: 'Начальник', pssiName: 'ПССИ Нарын', parentId: 42 },
          actor(),
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(positions.save).not.toHaveBeenCalled();
    });

    // Место персональное: второй «Специалист» в том же ПССИ — это второе место
    // для второго человека, а не повтор. Никакой проверки «уже есть» нет.
    it('should_allow_a_second_position_with_the_same_title_in_the_same_unit', async () => {
      positions.save.mockResolvedValueOnce({ id: 10 });
      nodeRow(10);

      await service.create(
        { title: 'Специалист', pssiName: 'ПССИ Нарын' },
        actor(),
      );

      expect(positions.findOne).not.toHaveBeenCalled();
      expect(positions.save).toHaveBeenCalledWith({
        title: 'Специалист',
        pssiName: 'ПССИ Нарын',
        parentId: null,
      });
    });
  });

  describe('create — директор', () => {
    it('should_refuse_a_second_director_position', async () => {
      positions.exists.mockResolvedValueOnce(true);

      await expect(
        service.create(
          { title: 'Директор', pssiName: 'Центральный аппарат' },
          actor(),
        ),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(positions.save).not.toHaveBeenCalled();
    });

    // Гонка двух запросов: проверку прошли оба, второй упёрся в индекс.
    it('should_turn_the_director_index_violation_into_a_conflict', async () => {
      positions.exists.mockResolvedValueOnce(false);
      positions.save.mockRejectedValueOnce({ code: '23505' });

      await expect(
        service.create(
          { title: 'Директор', pssiName: 'Центральный аппарат' },
          actor(),
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('should_create_the_director_position_when_there_is_none', async () => {
      positions.exists.mockResolvedValueOnce(false);
      positions.save.mockResolvedValueOnce({ id: 11 });
      nodeRow(11);

      await service.create(
        { title: 'Директор', pssiName: 'Центральный аппарат' },
        actor(),
      );

      expect(positions.save).toHaveBeenCalledWith({
        title: 'Директор',
        pssiName: 'Центральный аппарат',
        parentId: null,
      });
    });
  });

  describe('remove', () => {
    // Должность берётся под замок и приходит строкой запроса, а не `findOne`:
    // проверки и удаление обязаны быть одной транзакцией.
    it('should_refuse_while_somebody_holds_the_position', async () => {
      positions.query.mockResolvedValueOnce([position(5)]);
      accounts.count.mockResolvedValueOnce(1);

      await expect(service.remove(5, actor())).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(positions.delete).not.toHaveBeenCalled();
    });

    it('should_refuse_while_the_position_has_subordinates', async () => {
      positions.query.mockResolvedValueOnce([position(5)]);
      accounts.count.mockResolvedValueOnce(0);
      positions.count.mockResolvedValueOnce(1);

      await expect(service.remove(5, actor())).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(positions.delete).not.toHaveBeenCalled();
    });

    it('should_delete_a_vacant_leaf', async () => {
      positions.query.mockResolvedValueOnce([position(5)]);
      accounts.count.mockResolvedValueOnce(0);
      positions.count.mockResolvedValueOnce(0);

      await service.remove(5, actor());

      expect(positions.delete).toHaveBeenCalledWith({ id: 5 });
    });
  });

  describe('isAncestor', () => {
    /** Должности сотрудников по порядку вопросов: кандидат, затем подчинённый. */
    const holding = (
      candidate: number | null,
      subject: number | null,
    ): void => {
      accounts.findOne
        .mockResolvedValueOnce({ id: 1, positionId: candidate })
        .mockResolvedValueOnce({ id: 3, positionId: subject });
    };

    it('should_confirm_an_ancestor_several_levels_up', async () => {
      holding(10, 30);
      ancestors(30, 20, 10);
      await expect(service.isAncestor(1, 3)).resolves.toBe(true);
    });

    it('should_reject_somebody_from_another_branch', async () => {
      holding(90, 30);
      ancestors(30, 20, 10);
      await expect(service.isAncestor(1, 3)).resolves.toBe(false);
    });

    // Одна и та же должность у обоих — данные испорчены мимо индекса, но и
    // тогда это не начальник: строго выше, а не «на том же месте».
    it('should_not_treat_the_same_position_as_an_ancestor', async () => {
      holding(30, 30);
      await expect(service.isAncestor(1, 3)).resolves.toBe(false);
      expect(positions.query).not.toHaveBeenCalled();
    });

    it('should_refuse_when_either_side_has_no_position', async () => {
      holding(null, 30);
      await expect(service.isAncestor(1, 3)).resolves.toBe(false);
      expect(positions.query).not.toHaveBeenCalled();
    });

    it('should_not_treat_a_person_as_their_own_ancestor', async () => {
      await expect(service.isAncestor(3, 3)).resolves.toBe(false);
      expect(accounts.findOne).not.toHaveBeenCalled();
    });
  });
});

describe('canSeeRole', () => {
  it('should_allow_whoever_holds_accounts_view', () => {
    expect(canSeeRole(actor({ permissions: ['accounts.view'] }))).toBe(true);
  });

  // У роли с полным доступом список прав ПУСТ — права ей поимённо не выдавали.
  // Проверка, смотрящая только в список, объявила бы администратора бесправным.
  it('should_allow_a_superuser_whose_permission_list_is_empty', () => {
    expect(canSeeRole(actor({ permissions: [], isSuperuser: true }))).toBe(
      true,
    );
  });

  it('should_refuse_an_ordinary_employee', () => {
    expect(canSeeRole(actor({ permissions: [] }))).toBe(false);
  });
});
