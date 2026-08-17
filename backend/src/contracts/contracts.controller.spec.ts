import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { UserRole } from '../users/entities/user.entity';
import { ContractNotificationsService } from './contract-notifications.service';
import { ContractsController } from './contracts.controller';
import { ContractsService } from './contracts.service';
import { MyContractController } from './my-contract.controller';

type Handler = (...args: never[]) => unknown;

// Метод берётся по имени, а не ссылкой `Controller.prototype.method`: гварду
// нужна только идентичность функции для поиска метаданных, а прямая ссылка на
// несвязанный метод — это то, что запрещает @typescript-eslint/unbound-method.
const handlerOf = (controller: { prototype: object }, name: string): Handler =>
  (controller.prototype as Record<string, Handler>)[name];

// Гвард спрашивают ровно так же, как это делает Nest: метаданные берутся с
// метода и с класса контроллера. Проверять права «мысленно» здесь нельзя — вся
// суть находки в том, что классовое правило наследуется методом.
const contextFor = (
  controller: object,
  handler: Handler,
  role: UserRole,
): ExecutionContext =>
  ({
    getHandler: () => handler,
    getClass: () => controller,
    switchToHttp: () => ({
      getRequest: () => ({ user: { id: 1, username: 'kadry', role } }),
    }),
  }) as unknown as ExecutionContext;

describe('Права доступа к контрактам', () => {
  let guard: RolesGuard;
  let contracts: ContractsController;
  let mine: MyContractController;

  // Мок держим в переменной этого блока, а не достаём из контроллера обратно:
  // ссылка на метод настоящего класса — это ровно то, что запрещает
  // @typescript-eslint/unbound-method, а здесь нужны просто jest-функции.
  const service = {
    findAll: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    terminate: jest.fn(),
    remove: jest.fn(),
    findMine: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ContractsController, MyContractController],
      providers: [
        RolesGuard,
        Reflector,
        { provide: ContractsService, useValue: service },
        {
          provide: ContractNotificationsService,
          useValue: { notifyForToday: jest.fn() },
        },
      ],
    }).compile();

    guard = module.get(RolesGuard);
    contracts = module.get(ContractsController);
    mine = module.get(MyContractController);
  });

  const registryHandlers = (): Handler[] =>
    ['findAll', 'create', 'update', 'terminate', 'remove'].map((name) =>
      handlerOf(ContractsController, name),
    );

  it('should_let_hr_and_admin_into_every_registry_route', () => {
    for (const handler of registryHandlers()) {
      for (const role of ['admin', 'hr'] as const) {
        expect(
          guard.canActivate(contextFor(ContractsController, handler, role)),
        ).toBe(true);
      }
    }
  });

  it('should_refuse_a_regular_user_on_every_registry_route', () => {
    for (const handler of registryHandlers()) {
      expect(() =>
        guard.canActivate(contextFor(ContractsController, handler, 'user')),
      ).toThrow(ForbiddenException);
    }
  });

  it('should_keep_the_manual_broadcast_admin_only', () => {
    const handler = handlerOf(ContractsController, 'notify');

    expect(
      guard.canActivate(contextFor(ContractsController, handler, 'admin')),
    ).toBe(true);
    // Кадровик ведёт реестр, но веерная рассылка по организации — не его кнопка.
    expect(() =>
      guard.canActivate(contextFor(ContractsController, handler, 'hr')),
    ).toThrow(ForbiddenException);
  });

  it('should_let_a_regular_user_read_their_own_contract', () => {
    // Ровно то, что ломалось бы, положи мы этот маршрут в реестр: у метода нет
    // своих @Roles, и классовое правило соседнего контроллера дало бы 403.
    expect(
      guard.canActivate(
        contextFor(
          MyContractController,
          handlerOf(MyContractController, 'findMine'),
          'user',
        ),
      ),
    ).toBe(true);
  });

  it('should_ask_the_service_for_the_login_from_the_token_not_from_a_parameter', async () => {
    await mine.findMine({
      id: 3,
      username: 'ivanov',
      role: 'user',
      mustChangePassword: false,
    });

    expect(service.findMine).toHaveBeenCalledWith('ivanov');
  });

  it('should_pass_the_author_id_from_the_token_when_creating', async () => {
    const dto = {
      accountId: 1,
      startDate: '2026-09-01',
      endDate: '2026-11-30',
    };

    await contracts.create(
      { id: 42, username: 'kadry', role: 'hr', mustChangePassword: false },
      dto,
    );

    expect(service.create).toHaveBeenCalledWith(dto, 42);
  });
});
