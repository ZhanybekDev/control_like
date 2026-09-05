import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { User } from '../users/entities/user.entity';
import {
  ALL_PERMISSIONS,
  DEFAULT_MAILINGS,
  isMailing,
} from '../auth/permissions';
import { RolePermission } from './entities/role-permission.entity';
import { Role } from './entities/role.entity';
import { RolesService } from './roles.service';

type RoleRow = Partial<Role> & { permissions?: { permission: string }[] };

const role = (over: RoleRow = {}): RoleRow => ({
  id: 1,
  code: 'hr',
  name: 'Кадровик',
  isSystem: false,
  isSuperuser: false,
  isDefault: false,
  writesKpd: true,
  permissions: [],
  ...over,
});

describe('RolesService', () => {
  let service: RolesService;

  // Менеджер транзакции — то же, что репозитории, но внутри одной записи:
  // `save` возвращает сохранённую сущность с идентификатором, `insert` пишет
  // строки прав и подписок.
  const insert = jest.fn();
  const transaction = jest.fn(
    async (run: (manager: unknown) => Promise<unknown>) =>
      run({
        delete: jest.fn(),
        insert,
        save: jest.fn((_entity: unknown, data: RoleRow) =>
          Promise.resolve({ id: 1, ...data }),
        ),
      }),
  );
  const roles = {
    find: jest.fn(),
    findOne: jest.fn(),
    exists: jest.fn(),
    create: jest.fn((data: RoleRow) => data),
    save: jest.fn((data: RoleRow) => Promise.resolve({ id: 1, ...data })),
    delete: jest.fn(),
    manager: { transaction },
  };
  const rolePermissions = {
    delete: jest.fn(),
    insert: jest.fn(),
    create: jest.fn((data: { roleId: number; permission: string }) => data),
  };
  const memberQuery = {
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    groupBy: jest.fn().mockReturnThis(),
    getRawMany: jest.fn().mockResolvedValue([]),
    getCount: jest.fn().mockResolvedValue(1),
  };
  const users = {
    count: jest.fn().mockResolvedValue(0),
    createQueryBuilder: jest.fn(() => memberQuery),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    memberQuery.getRawMany.mockResolvedValue([]);
    memberQuery.getCount.mockResolvedValue(1);
    users.count.mockResolvedValue(0);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RolesService,
        { provide: getRepositoryToken(Role), useValue: roles },
        {
          provide: getRepositoryToken(RolePermission),
          useValue: rolePermissions,
        },
        { provide: getRepositoryToken(User), useValue: users },
      ],
    }).compile();
    service = module.get(RolesService);
  });

  describe('findAll', () => {
    it('should_report_how_many_people_sit_on_each_role', async () => {
      roles.find.mockResolvedValue([role({ code: 'hr' })]);
      memberQuery.getRawMany.mockResolvedValue([{ role: 'hr', count: '3' }]);

      const [view] = await service.findAll();

      expect(view.memberCount).toBe(3);
    });

    // Полный доступ — это не пустой список галочек, а все права разом: матрица
    // должна показывать роль такой, какая она есть.
    it('should_show_a_superuser_role_as_holding_every_permission', async () => {
      roles.find.mockResolvedValue([
        role({ code: 'admin', isSuperuser: true, permissions: [] }),
      ]);

      const [view] = await service.findAll();

      expect(view.permissions).toEqual([...ALL_PERMISSIONS].sort());
    });

    /**
     * Полный доступ синтезирует ПРАВА, но не подписки.
     *
     * Права — про возможности, и на любую роль с полным доступом ответ «да».
     * Подписка — выбор администратора, получать письмо или нет. Показать её
     * отмеченной без строки в базе значило бы соврать: галочка стоит, писем
     * нет.
     */
    it('should_not_pretend_a_superuser_is_subscribed_to_every_mailing', async () => {
      roles.find.mockResolvedValue([
        role({ code: 'admin', isSuperuser: true, permissions: [] }),
      ]);

      const [view] = await service.findAll();

      expect(view.permissions.some((code) => code.startsWith('mail.'))).toBe(
        false,
      );
    });

    it('should_show_the_subscriptions_a_superuser_actually_has', async () => {
      roles.find.mockResolvedValue([
        role({
          code: 'admin',
          isSuperuser: true,
          permissions: [{ permission: 'mail.birthdays' }],
        }),
      ]);

      const [view] = await service.findAll();

      expect(view.permissions).toContain('mail.birthdays');
      expect(view.permissions).not.toContain('mail.contracts');
    });
  });

  describe('create', () => {
    it('should_reject_a_code_that_is_not_a_machine_name', async () => {
      await expect(
        service.create({ code: 'Главный Бухгалтер', name: 'Бухгалтер' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(roles.save).not.toHaveBeenCalled();
    });

    it('should_reject_a_duplicate_code', async () => {
      roles.exists.mockResolvedValueOnce(true);

      await expect(
        service.create({ code: 'hr', name: 'Кадровик 2' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('should_reject_a_duplicate_name', async () => {
      roles.exists.mockResolvedValueOnce(false).mockResolvedValueOnce(true);

      await expect(
        service.create({ code: 'hr2', name: 'Кадровик' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('should_create_a_plain_role_with_no_privileges_of_its_own', async () => {
      roles.exists.mockResolvedValue(false);

      const created = await service.create({
        code: 'buhgalter',
        name: 'Бухгалтер',
      });

      expect(created).toMatchObject({
        code: 'buhgalter',
        name: 'Бухгалтер',
        isSystem: false,
        isSuperuser: false,
        isDefault: false,
      });
      expect(created.permissions.filter((code) => !isMailing(code))).toEqual(
        [],
      );
    });

    // КПД сдают почти все, и роль, заведённая без раздумий, обязана вести себя
    // как прежние: иначе выкат признака молча снял бы отчёты со всех новых
    // ролей разом.
    it('should_expect_kpd_by_default', async () => {
      roles.exists.mockResolvedValue(false);

      const created = await service.create({
        code: 'buhgalter',
        name: 'Бухгалтер',
      });

      expect(created.writesKpd).toBe(true);
    });

    it('should_create_a_role_exempt_from_kpd_when_asked', async () => {
      roles.exists.mockResolvedValue(false);

      const created = await service.create({
        code: 'voditel',
        name: 'Водитель',
        writesKpd: false,
      });

      expect(created.writesKpd).toBe(false);
    });

    /**
     * Роль без подписок молча перестаёт получать письма.
     *
     * Отличить «роль не подписана» от «сегодня не было повода» невозможно:
     * рассылки ежедневные. Поэтому новая роль ведёт себя как все остальные —
     * ровно так же, как их настроила миграция SeedMailingSubscriptions, — а
     * лишнее администратор снимает галочкой.
     */
    it('should_subscribe_a_new_role_to_the_default_mailings', async () => {
      roles.exists.mockResolvedValue(false);

      const created = await service.create({
        code: 'buhgalter',
        name: 'Бухгалтер',
      });

      expect([...created.permissions].sort()).toEqual(
        [...DEFAULT_MAILINGS].sort(),
      );
      // Роль и подписки пишутся одной транзакцией: наполовину созданной роли
      // (то есть роли без писем) остаться не должно.
      expect(transaction).toHaveBeenCalled();
      const [, written] = insert.mock.calls[0] as [
        unknown,
        { roleId: number; permission: string }[],
      ];
      expect(written.map((row) => row.permission).sort()).toEqual(
        [...DEFAULT_MAILINGS].sort(),
      );
    });

    /**
     * Упавшая запись подписок не оставляет роль без писем.
     *
     * Роль есть, писем нет — ровно тот отказ, ради которого подписки и выдаются
     * при создании. Администратор при повторе упёрся бы в «роль с таким кодом
     * уже есть» и решил, что всё в порядке.
     */
    it('should_not_leave_a_role_behind_when_the_subscriptions_fail', async () => {
      roles.exists.mockResolvedValue(false);
      insert.mockRejectedValueOnce(new Error('соединение с базой потеряно'));

      await expect(
        service.create({ code: 'buhgalter', name: 'Бухгалтер' }),
      ).rejects.toThrow('соединение с базой потеряно');
      // Роль писалась тем же менеджером транзакции — откат унесёт и её.
      expect(roles.save).not.toHaveBeenCalled();
    });

    // Сводка о договорах адресована тем, кто их ведёт, и всегда выдавалась
    // поимённо — новой роли она не достаётся.
    it('should_not_subscribe_a_new_role_to_the_contracts_digest', async () => {
      roles.exists.mockResolvedValue(false);

      const created = await service.create({ code: 'kassir', name: 'Кассир' });

      expect(created.permissions).not.toContain('mail.contracts');
    });
  });

  describe('remove', () => {
    it('should_refuse_to_delete_a_system_role', async () => {
      roles.findOne.mockResolvedValue(role({ isSystem: true }));

      await expect(service.remove(1)).rejects.toBeInstanceOf(ConflictException);
      expect(roles.delete).not.toHaveBeenCalled();
    });

    it('should_refuse_to_delete_a_role_that_still_has_people_on_it', async () => {
      roles.findOne.mockResolvedValue(role());
      users.count.mockResolvedValue(2);

      await expect(service.remove(1)).rejects.toBeInstanceOf(ConflictException);
      expect(roles.delete).not.toHaveBeenCalled();
    });

    it('should_delete_an_empty_non_system_role', async () => {
      roles.findOne.mockResolvedValue(role());

      await service.remove(1);

      expect(roles.delete).toHaveBeenCalledWith(1);
    });
  });

  describe('setPermissions', () => {
    it('should_reject_a_permission_that_is_not_in_the_catalog', async () => {
      roles.findOne.mockResolvedValue(role());

      await expect(
        service.setPermissions(1, { permissions: ['contracts.destroy'] }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(transaction).not.toHaveBeenCalled();
    });

    // Сервер не дописывает `view` молча — он отказывает. Галочку ставит форма.
    it('should_reject_manage_without_view_instead_of_adding_view_itself', async () => {
      roles.findOne.mockResolvedValue(role());

      await expect(
        service.setPermissions(1, { permissions: ['contracts.manage'] }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(transaction).not.toHaveBeenCalled();
    });

    // Третий путь к self-lockout: роль теряет право раздавать доступы. Смена
    // роли сотрудника уже прикрыта — этот путь долгое время не был.
    it('should_block_dropping_roles_manage_from_the_last_capable_role', async () => {
      const lastManager = role({
        code: 'director',
        permissions: [{ permission: 'roles.manage' }],
      });
      roles.findOne.mockResolvedValue(lastManager);
      // Других способных ролей в системе нет.
      roles.find.mockResolvedValue([lastManager]);

      await expect(
        service.setPermissions(1, { permissions: [] }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(transaction).not.toHaveBeenCalled();
    });

    it('should_block_dropping_roles_manage_when_the_other_capable_role_has_nobody_alive', async () => {
      const lastManager = role({
        code: 'director',
        permissions: [{ permission: 'roles.manage' }],
      });
      roles.findOne.mockResolvedValue(lastManager);
      // Роль администратора существует, но живых носителей у неё нет.
      roles.find.mockResolvedValue([
        lastManager,
        role({ id: 9, code: 'admin', isSuperuser: true }),
      ]);
      users.count.mockResolvedValue(0);

      await expect(
        service.setPermissions(1, { permissions: [] }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(transaction).not.toHaveBeenCalled();
    });

    it('should_allow_dropping_roles_manage_while_somebody_else_still_has_it', async () => {
      const oneOfTwo = role({
        code: 'director',
        permissions: [{ permission: 'roles.manage' }],
      });
      roles.findOne.mockResolvedValue(oneOfTwo);
      roles.find.mockResolvedValue([
        oneOfTwo,
        role({ id: 9, code: 'admin', isSuperuser: true }),
      ]);
      users.count.mockResolvedValue(2);

      await service.setPermissions(1, { permissions: [] });

      expect(transaction).toHaveBeenCalledTimes(1);
    });

    // Роль без этого права не может его потерять — лишней проверки быть не должно.
    it('should_not_run_the_lockout_check_for_a_role_that_never_had_roles_manage', async () => {
      roles.findOne.mockResolvedValue(role({ permissions: [] }));

      await service.setPermissions(1, { permissions: ['fund.view'] });

      expect(transaction).toHaveBeenCalledTimes(1);
    });

    it('should_refuse_to_edit_the_permissions_of_a_superuser_role', async () => {
      roles.findOne.mockResolvedValue(role({ isSuperuser: true }));

      await expect(
        service.setPermissions(1, { permissions: ['contracts.view'] }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    /**
     * Подписки у роли с полным доступом настраиваются как у всех.
     *
     * Запрет касается возможностей: отдельные права ей не нужны, она и так
     * может всё. Но письма — не возможность. Не разреши мы этого,
     * администратор не смог бы подписать себя ни на что, а дни рождения и сбор
     * на подарок он получает сейчас — отнять их молча нельзя.
     */
    it('should_let_a_superuser_role_manage_its_mailing_subscriptions', async () => {
      roles.findOne.mockResolvedValue(role({ isSuperuser: true }));

      await expect(
        service.setPermissions(1, {
          permissions: ['mail.birthdays', 'mail.fund'],
        }),
      ).resolves.not.toThrow();
    });

    it('should_still_refuse_a_mix_of_rights_and_subscriptions_for_a_superuser', async () => {
      roles.findOne.mockResolvedValue(role({ isSuperuser: true }));

      await expect(
        service.setPermissions(1, {
          permissions: ['mail.birthdays', 'contracts.view'],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('should_replace_the_whole_set_in_one_transaction', async () => {
      roles.findOne.mockResolvedValue(role());

      await service.setPermissions(1, {
        permissions: ['contracts.view', 'contracts.manage'],
      });

      expect(transaction).toHaveBeenCalledTimes(1);
    });
  });

  describe('accessFor', () => {
    it('should_expose_the_permissions_and_the_superuser_flag_of_a_role', async () => {
      roles.find.mockResolvedValue([
        role({ permissions: [{ permission: 'contracts.view' }] }),
      ]);

      const access = await service.accessFor('hr');

      expect(access.isSuperuser).toBe(false);
      expect(access.permissions.has('contracts.view')).toBe(true);
    });

    // Внешний ключ user.role → role.code делает это невозможным. Если всё же
    // случилось — это порча данных, и молчаливый 403 её бы спрятал.
    it('should_fail_loudly_when_a_user_points_at_a_role_that_is_gone', async () => {
      roles.find.mockResolvedValue([]);

      await expect(service.accessFor('ghost')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('should_serve_repeat_lookups_from_cache_without_touching_the_database', async () => {
      roles.find.mockResolvedValue([role()]);

      await service.accessFor('hr');
      await service.accessFor('hr');

      expect(roles.find).toHaveBeenCalledTimes(1);
    });

    it('should_refresh_the_cache_after_permissions_change', async () => {
      roles.find.mockResolvedValue([role()]);
      await service.accessFor('hr');
      roles.findOne.mockResolvedValue(role());

      await service.setPermissions(1, { permissions: ['fund.view'] });
      await service.accessFor('hr');

      // Второе чтение из базы и есть доказательство сброса: без него повторный
      // accessFor обслужился бы кэшем и find остался бы вызванным один раз.
      expect(roles.find).toHaveBeenCalledTimes(2);
    });
  });

  describe('defaultRoleCode', () => {
    it('should_return_the_role_new_logins_get', async () => {
      roles.findOne.mockResolvedValue(role({ code: 'user', isDefault: true }));

      await expect(service.defaultRoleCode()).resolves.toBe('user');
    });

    it('should_fail_loudly_when_no_default_role_is_configured', async () => {
      roles.findOne.mockResolvedValue(null);

      await expect(service.defaultRoleCode()).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('assertNotLastRoleManager', () => {
    it('should_pass_while_somebody_else_can_still_manage_roles', async () => {
      roles.find.mockResolvedValue([role({ isSuperuser: true })]);
      memberQuery.getCount.mockResolvedValue(2);

      await expect(
        service.assertNotLastRoleManager(5),
      ).resolves.toBeUndefined();
    });

    it('should_block_removing_the_last_person_who_can_manage_roles', async () => {
      roles.find.mockResolvedValue([role({ isSuperuser: true })]);
      memberQuery.getCount.mockResolvedValue(0);

      await expect(service.assertNotLastRoleManager(5)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('should_block_when_no_role_can_manage_roles_at_all', async () => {
      roles.find.mockResolvedValue([role({ permissions: [] })]);

      await expect(
        service.assertNotLastRoleManager(null),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });
});
