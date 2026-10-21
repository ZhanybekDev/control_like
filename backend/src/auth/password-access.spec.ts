import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SubmissionsController } from '../submissions/submissions.controller';
import { UsersController } from '../users/users.controller';
import { PermissionsGuard } from './guards/permissions.guard';

describe('password access', () => {
  const guard = new PermissionsGuard(new Reflector());

  for (const [controller, handler] of [
    [
      SubmissionsController,
      Object.getOwnPropertyDescriptor(
        SubmissionsController.prototype,
        'revealPassword',
      )?.value as () => unknown,
    ],
    [
      UsersController,
      Object.getOwnPropertyDescriptor(
        UsersController.prototype,
        'revealAccountPassword',
      )?.value as () => unknown,
    ],
  ] as const) {
    it(`restricts ${controller.name} passwords to account administrators`, () => {
      const context = (permissions: string[]): ExecutionContext =>
        ({
          getHandler: () => handler,
          getClass: () => controller,
          switchToHttp: () => ({
            getRequest: () => ({ user: { permissions, isSuperuser: false } }),
          }),
        }) as unknown as ExecutionContext;
      expect(() => guard.canActivate(context(['accounts.view']))).toThrow(
        ForbiddenException,
      );
      expect(guard.canActivate(context(['accounts.manage']))).toBe(true);
    });
  }
});
