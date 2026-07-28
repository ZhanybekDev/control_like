import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { AccountsService } from '../accounts/accounts.service';
import { PIN_REGEX } from '../common/pin.constants';
import { UsersService } from '../users/users.service';
import { AuthenticatedUser, JwtPayload } from './auth.types';

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly accounts: AccountsService,
    private readonly jwt: JwtService,
  ) {}

  // Verifies credentials. `identifier` is the employee's 14-digit PIN, resolved
  // to the login it belongs to (fail-closed). There is no username login —
  // authentication is by PIN only. Throws the SAME UnauthorizedException on
  // every failure — non-PIN input, unknown/ambiguous PIN, or wrong password —
  // so nothing leaks which part was wrong.
  async validateCredentials(
    identifier: string,
    password: string,
  ): Promise<AuthenticatedUser> {
    const login = await this.resolveLogin(identifier);
    if (login === null) {
      throw new UnauthorizedException('Invalid username or password');
    }

    const user = await this.users.findByUsernameWithPassword(login);
    if (!user) {
      throw new UnauthorizedException('Invalid username or password');
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatches) {
      throw new UnauthorizedException('Invalid username or password');
    }

    return {
      id: user.id,
      username: user.username,
      role: user.role,
      mustChangePassword: user.mustChangePassword,
    };
  }

  // Resolves the typed PIN to the login it belongs to. Whitespace is stripped
  // first so the spaced form the app teaches ("1234 5678 9012 34") is accepted —
  // the login DTO only trims the ends. Anything that is not a 14-digit PIN, or a
  // PIN matching 0 or ≥2 accounts, resolves to null → generic 401. There is no
  // username login path.
  private async resolveLogin(identifier: string): Promise<string | null> {
    const cleaned = identifier.replace(/\s/g, '');
    if (!PIN_REGEX.test(cleaned)) {
      return null;
    }
    return this.accounts.findLoginUsernameByPin(cleaned);
  }

  signAccessToken(user: AuthenticatedUser): string {
    const payload: JwtPayload = { sub: user.id, username: user.username };
    return this.jwt.sign(payload);
  }
}
