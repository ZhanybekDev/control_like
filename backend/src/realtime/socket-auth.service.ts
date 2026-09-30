import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Socket } from 'socket.io';
import { ACCESS_TOKEN_COOKIE } from '../auth/auth.constants';
import type { JwtPayload } from '../auth/auth.types';
import { UsersService } from '../users/users.service';

type Handshake = Socket['handshake'];

export interface SocketIdentity {
  userId: number;
  /** Когда истекает токен — соединение закрывается в этот момент. */
  expiresAt: Date;
}

export class SocketAuthError extends Error {}

function cookieValue(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

/**
 * Кто открыл соединение.
 *
 * Тот же JWT и те же проверки, что у HTTP (`JwtStrategy`): сайт приносит его
 * в httpOnly-куке, Mini App — в `auth.token` рукопожатия (кук в WebView
 * Telegram у него нет). Отключённый логин не проходит: удалённый сотрудник не
 * должен досидеть в чате до истечения токена.
 */
@Injectable()
export class SocketAuthService {
  constructor(
    private readonly jwt: JwtService,
    private readonly users: UsersService,
  ) {}

  async authenticate(handshake: Handshake): Promise<SocketIdentity> {
    const auth = handshake.auth as { token?: unknown } | undefined;
    const token =
      typeof auth?.token === 'string'
        ? auth.token
        : cookieValue(handshake.headers.cookie, ACCESS_TOKEN_COOKIE);
    if (!token) throw new SocketAuthError('нет токена');

    let payload: JwtPayload & { exp?: number };
    try {
      payload = await this.jwt.verifyAsync<JwtPayload & { exp?: number }>(
        token,
      );
    } catch {
      throw new SocketAuthError('токен не прошёл проверку');
    }
    if (payload.exp === undefined) {
      throw new SocketAuthError('у токена нет срока');
    }

    const user = await this.users.findById(payload.sub);
    if (!user || user.disabledAt !== null) {
      throw new SocketAuthError('логин отключён или удалён');
    }
    return { userId: user.id, expiresAt: new Date(payload.exp * 1000) };
  }
}
