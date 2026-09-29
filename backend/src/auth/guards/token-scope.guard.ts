import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CHAT_TOKEN_SCOPE, type AuthenticatedUser } from '../auth.types';
import { CHAT_SCOPE_KEY } from '../decorators/chat-scope.decorator';

/**
 * Глобальный: токен Mini App чата проходит только на маршруты с
 * @ChatScope(). Подключён глобально по той же причине, что и
 * PermissionsGuard: забытый на контроллере @UseGuards молча открыл бы маршрут.
 */
@Injectable()
export class TokenScopeGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const request = context
      .switchToHttp()
      .getRequest<{ user?: AuthenticatedUser }>();
    if (request.user?.scope !== CHAT_TOKEN_SCOPE) return true;
    const allowed = this.reflector.getAllAndOverride<boolean>(CHAT_SCOPE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!allowed) {
      throw new ForbiddenException(
        'Вход из Telegram открывает только чат — остальное доступно на сайте',
      );
    }
    return true;
  }
}
