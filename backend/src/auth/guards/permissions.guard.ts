import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { AuthenticatedUser } from '../auth.types';
import { PERMISSIONS_KEY } from '../auth.constants';

// Сверяет права пользователя с тем, что требует @RequirePermission. Маршрут без
// декоратора открыт любому авторизованному — так же, как было с @Roles.
//
// Регистрируется глобально (APP_GUARD) следом за JwtAuthGuard, который кладёт
// request.user. Прежний RolesGuard подключался вручную в каждом контроллере, и
// забытая строка @UseGuards молча оставляла маршрут без защиты; здесь такой
// ошибки не сделать.
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[] | undefined>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required || required.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const user = request.user as AuthenticatedUser | undefined;
    if (!user) {
      throw new ForbiddenException('Недостаточно прав');
    }
    if (user.isSuperuser) {
      return true;
    }
    const granted = new Set(user.permissions);
    if (!required.some((permission) => granted.has(permission))) {
      throw new ForbiddenException('Недостаточно прав');
    }
    return true;
  }
}
