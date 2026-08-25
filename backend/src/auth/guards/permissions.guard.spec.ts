import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthenticatedUser } from '../auth.types';
import { PERMISSIONS_KEY } from '../auth.constants';
import { PermissionsGuard } from './permissions.guard';

const userWith = (
  permissions: string[],
  isSuperuser = false,
): AuthenticatedUser => ({
  id: 1,
  username: 'ivan',
  role: isSuperuser ? 'admin' : 'user',
  roleName: isSuperuser ? 'Администратор' : 'Сотрудник',
  permissions,
  isSuperuser,
  mustChangePassword: false,
});

const contextWith = (user: AuthenticatedUser | undefined): ExecutionContext =>
  ({
    getHandler: () => () => undefined,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  }) as unknown as ExecutionContext;

describe('PermissionsGuard', () => {
  const reflector = { getAllAndOverride: jest.fn() };
  const guard = new PermissionsGuard(reflector as unknown as Reflector);

  beforeEach(() => jest.clearAllMocks());

  const requires = (...permissions: string[]): void => {
    reflector.getAllAndOverride.mockReturnValue(permissions);
  };

  it('should_let_anyone_authenticated_through_a_route_without_the_decorator', () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);

    expect(guard.canActivate(contextWith(userWith([])))).toBe(true);
  });

  it('should_treat_an_empty_permission_list_as_no_restriction', () => {
    requires();

    expect(guard.canActivate(contextWith(userWith([])))).toBe(true);
  });

  it('should_allow_a_user_holding_the_required_permission', () => {
    requires('contracts.view');

    expect(guard.canActivate(contextWith(userWith(['contracts.view'])))).toBe(
      true,
    );
  });

  it('should_refuse_a_user_without_the_required_permission', () => {
    requires('contracts.view');

    expect(() =>
      guard.canActivate(contextWith(userWith(['fund.view']))),
    ).toThrow(ForbiddenException);
  });

  // Несколько прав в одном декораторе соединяются по «или»: маршрут открыт
  // любому, у кого есть хоть одно.
  it('should_accept_any_one_of_several_listed_permissions', () => {
    requires('accounts.view', 'accounts.manage');

    expect(guard.canActivate(contextWith(userWith(['accounts.manage'])))).toBe(
      true,
    );
  });

  // Без этого флага добавление нового права в каталог молча отрезало бы
  // администратора от новой страницы — включая саму страницу управления ролями.
  it('should_let_a_superuser_through_a_permission_it_was_never_granted', () => {
    requires('roles.manage');

    expect(guard.canActivate(contextWith(userWith([], true)))).toBe(true);
  });

  // Гвард стоит после JwtAuthGuard, но полагаться на порядок молча нельзя:
  // запрос без пользователя обязан упереться, а не пройти.
  it('should_refuse_a_request_that_carries_no_user', () => {
    requires('roles.manage');

    expect(() => guard.canActivate(contextWith(undefined))).toThrow(
      ForbiddenException,
    );
  });

  it('should_read_metadata_from_both_the_handler_and_the_controller', () => {
    requires('fund.view');
    guard.canActivate(contextWith(userWith(['fund.view'])));

    expect(reflector.getAllAndOverride).toHaveBeenCalledWith(
      PERMISSIONS_KEY,
      expect.arrayContaining([expect.anything(), expect.anything()]),
    );
  });
});
