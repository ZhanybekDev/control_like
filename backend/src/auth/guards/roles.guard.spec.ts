import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';

function contextWithUser(user: unknown): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
    getHandler: () => undefined,
    getClass: () => undefined,
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  let reflector: { getAllAndOverride: jest.Mock };
  let guard: RolesGuard;

  beforeEach(() => {
    reflector = { getAllAndOverride: jest.fn() };
    guard = new RolesGuard(reflector as unknown as Reflector);
  });

  it('should_allow_when_no_roles_are_required', () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    expect(guard.canActivate(contextWithUser({ role: 'user' }))).toBe(true);
  });

  it('should_allow_when_user_has_a_required_role', () => {
    reflector.getAllAndOverride.mockReturnValue(['admin']);
    expect(
      guard.canActivate(
        contextWithUser({ id: 1, username: 'a', role: 'admin' }),
      ),
    ).toBe(true);
  });

  it('should_forbid_when_user_lacks_the_required_role', () => {
    reflector.getAllAndOverride.mockReturnValue(['admin']);
    expect(() =>
      guard.canActivate(
        contextWithUser({ id: 2, username: 'b', role: 'user' }),
      ),
    ).toThrow(ForbiddenException);
  });
});
