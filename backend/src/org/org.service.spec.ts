import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Account } from '../accounts/entities/account.entity';
import type { AuthenticatedUser } from '../auth/auth.types';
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

  const accounts = {
    findOne: jest.fn(),
    update: jest.fn(),
    query: jest.fn(),
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrgService,
        { provide: getRepositoryToken(Account), useValue: accounts },
      ],
    }).compile();
    service = module.get(OrgService);
  });

  /** Ответ `ANCESTORS_SQL`: цепочка вверх от узла, считая его самого. */
  const ancestors = (...ids: number[]): void => {
    accounts.query.mockResolvedValueOnce(ids.map((id) => ({ id })));
  };

  /** Ответ на перечитывание узла после записи. */
  const nodeRow = (id: number): void => {
    accounts.query.mockResolvedValueOnce([{ id, managerId: null }]);
  };

  describe('setManager', () => {
    it('should_reject_when_the_employee_does_not_exist', async () => {
      accounts.findOne.mockResolvedValueOnce(null);

      await expect(service.setManager(7, 3, actor())).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(accounts.update).not.toHaveBeenCalled();
    });

    it('should_reject_when_the_manager_does_not_exist', async () => {
      accounts.findOne
        .mockResolvedValueOnce({
          id: 7,
          fullName: 'Сотрудник',
          managerId: null,
        })
        .mockResolvedValueOnce(null);

      await expect(service.setManager(7, 3, actor())).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(accounts.update).not.toHaveBeenCalled();
    });

    // Отдельная ошибка, а не «цикл»: человек, назначивший начальником себя,
    // ошибся иначе, чем тот, кто замкнул цепочку через три уровня.
    it('should_reject_making_somebody_their_own_manager', async () => {
      accounts.findOne.mockResolvedValueOnce({
        id: 7,
        fullName: 'Сотрудник',
        managerId: null,
      });

      await expect(service.setManager(7, 7, actor())).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(accounts.update).not.toHaveBeenCalled();
    });

    it('should_reject_when_the_new_manager_is_a_subordinate', async () => {
      accounts.findOne
        .mockResolvedValueOnce({ id: 1, fullName: 'Директор', managerId: null })
        .mockResolvedValueOnce({ id: 3, fullName: 'Менеджер' });
      // Вверх от менеджера: менеджер → зам → директор. Директор в цепочке,
      // значит связь замкнула бы кольцо.
      ancestors(3, 2, 1);

      await expect(service.setManager(1, 3, actor())).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(accounts.update).not.toHaveBeenCalled();
    });

    it('should_save_when_the_new_manager_is_outside_the_subtree', async () => {
      accounts.findOne
        .mockResolvedValueOnce({
          id: 5,
          fullName: 'Сотрудник',
          managerId: null,
        })
        .mockResolvedValueOnce({ id: 2, fullName: 'Зам' });
      ancestors(2, 1);
      accounts.update.mockResolvedValueOnce({ affected: 1 });
      nodeRow(5);

      await service.setManager(5, 2, actor());

      expect(accounts.update).toHaveBeenCalledWith({ id: 5 }, { managerId: 2 });
    });

    // `null` — команда «сделать корнем», а не пропуск поля: проверять цепочку
    // не у чего, и лишний запрос к базе здесь был бы ошибкой.
    it('should_clear_the_manager_without_walking_the_hierarchy', async () => {
      accounts.findOne.mockResolvedValueOnce({
        id: 5,
        fullName: 'Сотрудник',
        managerId: 2,
      });
      accounts.update.mockResolvedValueOnce({ affected: 1 });
      nodeRow(5);

      await service.setManager(5, null, actor());

      expect(accounts.update).toHaveBeenCalledWith(
        { id: 5 },
        { managerId: null },
      );
      // Единственный query — перечитывание узла для ответа.
      expect(accounts.query).toHaveBeenCalledTimes(1);
    });
  });

  describe('isAncestor', () => {
    it('should_confirm_an_ancestor_several_levels_up', async () => {
      ancestors(3, 2, 1);
      await expect(service.isAncestor(1, 3)).resolves.toBe(true);
    });

    it('should_reject_somebody_from_another_branch', async () => {
      ancestors(3, 2, 1);
      await expect(service.isAncestor(9, 3)).resolves.toBe(false);
    });

    // Иначе «оповестить» превратилось бы в «написать самому себе».
    it('should_not_treat_a_node_as_its_own_ancestor', async () => {
      await expect(service.isAncestor(3, 3)).resolves.toBe(false);
      expect(accounts.query).not.toHaveBeenCalled();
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
