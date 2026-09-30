import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Request } from 'express';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { RolesService } from '../../roles/roles.service';
import { UsersService } from '../../users/users.service';
import { ACCESS_TOKEN_COOKIE } from '../auth.constants';
import {
  AuthenticatedUser,
  JwtPayload,
  MINIAPP_TOKEN_SCOPE,
} from '../auth.types';

// Reads the JWT from the httpOnly cookie set on login.
const cookieExtractor = (req: Request): string | null => {
  const cookies = req.cookies as Record<string, string> | undefined;
  return cookies?.[ACCESS_TOKEN_COOKIE] ?? null;
};

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly users: UsersService,
    private readonly roles: RolesService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([cookieExtractor]),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_SECRET'),
    });
  }

  // Confirms the login still exists AND is active before granting access. Both
  // halves matter: deleting an employee disables their login rather than
  // removing it (tasks reference it), and without the `disabledAt` check their
  // already-issued cookie would keep working until it expired.
  //
  // Права роли подтягиваются здесь же, из кэша в памяти процесса: администратор
  // снял галочку — следующий запрос сотрудника уже получает 403, а не ждёт
  // истечения куки.
  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    // Подпись наша, но scope незнакомый (переименованный, из другой версии):
    // отбросить его значило бы превратить токен Mini App в токен сайта, который
    // TokenScopeGuard пускает куда угодно.
    const scope: unknown = payload.scope;
    if (scope !== undefined && scope !== MINIAPP_TOKEN_SCOPE) {
      throw new UnauthorizedException();
    }
    const user = await this.users.findById(payload.sub);
    if (!user || user.disabledAt !== null) {
      throw new UnauthorizedException();
    }
    const access = await this.roles.accessFor(user.role);
    return {
      id: user.id,
      username: user.username,
      role: user.role,
      roleName: access.name,
      permissions: [...access.permissions],
      isSuperuser: access.isSuperuser,
      mustChangePassword: user.mustChangePassword,
      ...(scope === MINIAPP_TOKEN_SCOPE ? { scope: MINIAPP_TOKEN_SCOPE } : {}),
    };
  }
}
