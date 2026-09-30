import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedUser } from '../auth.types';
import { MiniAppScope } from '../decorators/miniapp-scope.decorator';
import { TokenScopeGuard } from './token-scope.guard';

class OpenToMiniApp {
  @MiniAppScope()
  handler(this: void): void {}
}

@MiniAppScope()
class WholeControllerOpen {
  handler(this: void): void {}
}

class SiteOnly {
  handler(this: void): void {}
}

function contextFor(
  target: { prototype: { handler(this: void): void } },
  user: Partial<AuthenticatedUser> | undefined,
): ExecutionContext {
  return {
    getType: () => 'http',
    getHandler: () => target.prototype.handler,
    getClass: () => target,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

describe('TokenScopeGuard', () => {
  const guard = new TokenScopeGuard(new Reflector());

  it('should_let_the_site_session_anywhere', () => {
    expect(guard.canActivate(contextFor(SiteOnly, { id: 5 }))).toBe(true);
  });

  it('should_let_a_public_request_through_to_its_own_checks', () => {
    expect(guard.canActivate(contextFor(SiteOnly, undefined))).toBe(true);
  });

  it('should_let_the_miniapp_token_onto_a_marked_route', () => {
    expect(
      guard.canActivate(contextFor(OpenToMiniApp, { id: 5, scope: 'miniapp' })),
    ).toBe(true);
  });

  it('should_let_the_miniapp_token_into_a_marked_controller', () => {
    expect(
      guard.canActivate(
        contextFor(WholeControllerOpen, { id: 5, scope: 'miniapp' }),
      ),
    ).toBe(true);
  });

  // Утёкший токен Mini App не должен открывать карточки, договоры, роли.
  it('should_stop_the_miniapp_token_outside_the_miniapp', () => {
    expect(() =>
      guard.canActivate(contextFor(SiteOnly, { id: 5, scope: 'miniapp' })),
    ).toThrow(ForbiddenException);
  });
});
