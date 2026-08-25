import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { ContractNotificationsService } from './contract-notifications.service';
import { ContractsController } from './contracts.controller';
import { ContractsService } from './contracts.service';

type Handler = (...args: never[]) => unknown;

// Метод берётся по имени, а не ссылкой `Controller.prototype.method`: гварду
// нужна только идентичность функции для поиска метаданных, а прямая ссылка на
// несвязанный метод — это то, что запрещает @typescript-eslint/unbound-method.
const handlerOf = (controller: { prototype: object }, name: string): Handler =>
  (controller.prototype as Record<string, Handler>)[name];

// Права кадровика ровно те, что засеяны миграцией CreateRoles: реестр — да,
// веерная рассылка — нет.
const HR_PERMISSIONS = ['contracts.view', 'contracts.manage'];

// Гвард спрашивают ровно так же, как это делает Nest: метаданные берутся с
// метода и с класса контроллера. Проверять права «мысленно» здесь нельзя — вся
// суть находки в том, что классовое правило наследуется методом.
const contextFor = (
  controller: object,
  handler: Handler,
  permissions: readonly string[],
  isSuperuser = false,
): ExecutionContext =>
  ({
    getHandler: () => handler,
    getClass: () => controller,
    switchToHttp: () => ({
      getRequest: () => ({
        user: {
          id: 1,
          username: 'kadry',
          role: 'hr',
          roleName: 'Кадровик',
          permissions,
          isSuperuser,
          mustChangePassword: false,
        },
      }),
    }),
  }) as unknown as ExecutionContext;

describe('Права доступа к контрактам', () => {
  let guard: PermissionsGuard;
  let contracts: ContractsController;

  // Мок держим в переменной этого блока, а не достаём из контроллера обратно:
  // ссылка на метод настоящего класса — это ровно то, что запрещает
  // @typescript-eslint/unbound-method, а здесь нужны просто jest-функции.
  const service = {
    findAll: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    terminate: jest.fn(),
    remove: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ContractsController],
      providers: [
        PermissionsGuard,
        Reflector,
        { provide: ContractsService, useValue: service },
        {
          provide: ContractNotificationsService,
          useValue: { notifyForToday: jest.fn() },
        },
      ],
    }).compile();

    guard = module.get(PermissionsGuard);
    contracts = module.get(ContractsController);
  });

  const registryHandlers = (): Handler[] =>
    ['findAll', 'create', 'update', 'terminate', 'remove'].map((name) =>
      handlerOf(ContractsController, name),
    );

  it('should_let_hr_and_superuser_into_every_registry_route', () => {
    for (const handler of registryHandlers()) {
      expect(
        guard.canActivate(
          contextFor(ContractsController, handler, HR_PERMISSIONS),
        ),
      ).toBe(true);
      expect(
        guard.canActivate(contextFor(ContractsController, handler, [], true)),
      ).toBe(true);
    }
  });

  it('should_refuse_a_role_without_contract_permissions_on_every_registry_route', () => {
    for (const handler of registryHandlers()) {
      expect(() =>
        guard.canActivate(contextFor(ContractsController, handler, [])),
      ).toThrow(ForbiddenException);
    }
  });

  it('should_refuse_editing_to_a_role_that_may_only_view', () => {
    for (const name of ['create', 'update', 'terminate', 'remove']) {
      expect(() =>
        guard.canActivate(
          contextFor(
            ContractsController,
            handlerOf(ContractsController, name),
            ['contracts.view'],
          ),
        ),
      ).toThrow(ForbiddenException);
    }
  });

  it('should_keep_the_manual_broadcast_out_of_contracts_manage', () => {
    const handler = handlerOf(ContractsController, 'notify');

    expect(
      guard.canActivate(
        contextFor(ContractsController, handler, ['contracts.notify']),
      ),
    ).toBe(true);
    // Кадровик ведёт реестр, но веерная рассылка по организации — не его кнопка,
    // и `contracts.manage` её не открывает.
    expect(() =>
      guard.canActivate(
        contextFor(ContractsController, handler, HR_PERMISSIONS),
      ),
    ).toThrow(ForbiddenException);
  });

  it('should_pass_the_author_id_from_the_token_when_creating', async () => {
    const dto = {
      accountId: 1,
      startDate: '2026-09-01',
      endDate: '2026-11-30',
    };

    await contracts.create(
      {
        id: 42,
        username: 'kadry',
        role: 'hr',
        roleName: 'Кадровик',
        permissions: HR_PERMISSIONS,
        isSuperuser: false,
        mustChangePassword: false,
      },
      dto,
    );

    expect(service.create).toHaveBeenCalledWith(dto, 42);
  });
});
