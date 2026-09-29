import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { MINIAPP_TOKEN_SCOPE, type AuthenticatedUser } from '../auth.types';
import { MINIAPP_SCOPE_KEY } from '../decorators/miniapp-scope.decorator';

/**
 * Глобальный: токен Mini App проходит только на маршруты с @MiniAppScope().
 * Подключён глобально по той же причине, что и PermissionsGuard: забытый на
 * контроллере @UseGuards молча открыл бы маршрут.
 */
@Injectable()
export class TokenScopeGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const request = context
      .switchToHttp()
      .getRequest<{ user?: AuthenticatedUser }>();
    if (request.user?.scope !== MINIAPP_TOKEN_SCOPE) return true;
    const allowed = this.reflector.getAllAndOverride<boolean>(
      MINIAPP_SCOPE_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!allowed) {
      throw new ForbiddenException(
        'Вход из Telegram открывает только КПД, задания и чаты — остальное доступно на сайте',
      );
    }
    return true;
  }
}
