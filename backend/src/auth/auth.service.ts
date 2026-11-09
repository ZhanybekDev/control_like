import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AccountsService } from '../accounts/accounts.service';
import { RolesService } from '../roles/roles.service';
import { UsersService } from '../users/users.service';
import { CompleteSetupDto } from './dto/complete-setup.dto';
import {
  ACCOUNT_PROFILE_FIELDS,
  AuthenticatedUser,
  JwtPayload,
  ProfileField,
  SessionUser,
} from './auth.types';
import { Account } from '../accounts/entities/account.entity';
import { LoginAttemptLimiter } from './login-attempt-limiter';

const INVALID_CREDENTIALS_MESSAGE = 'Неверный номер или пароль';

function missingProfileOf(account: Account): ProfileField[] {
  const missing: ProfileField[] = ACCOUNT_PROFILE_FIELDS.filter((field) => {
    const value = account[field];
    return value === null || value.trim().length === 0;
  });
  return missing;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly accounts: AccountsService,
    private readonly jwt: JwtService,
    private readonly roles: RolesService,
    private readonly attempts: LoginAttemptLimiter,
  ) {}

  /**
   * Проверяет номер телефона и пароль.
   *
   * Номер приходит уже в каноническом виде `+996XXXXXXXXX` (`LoginDto`). Каждый
   * отказ — неизвестный номер, номер у нескольких действующих карточек, номер
   * только у выключенной, неверный пароль — один и тот же 401 с одним текстом и
   * одной проверкой bcrypt: ни по ответу, ни по времени нельзя понять, какая
   * часть неверна и заведён ли номер.
   *
   * Попытка засчитывается в лимит первым шагом, синхронно — до поиска номера и
   * до первого `await`: иначе пачка одновременных запросов прошла бы проверку
   * лимита раньше, чем записалась первая неудача, а неизвестный номер отвечал бы
   * 401 там, где известный после десяти неудач отвечает 429.
   */
  async validateCredentials(
    phone: string,
    password: string,
  ): Promise<AuthenticatedUser> {
    this.attempts.consume(phone);

    const login = await this.accounts.findLoginUsernameByPhone(phone);
    if (login === null) {
      await this.users.spendPasswordCheck(password);
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }

    // Отдельной проверки «логин отключён» здесь нет и быть не должно: сюда не
    // дойти без действующей карточки, а если карточку с этим номером снова
    // завели — логин обязан ожить (с временным паролем, см. verifyLoginPassword).
    const user = await this.users.verifyLoginPassword(login, password);
    if (user === null) {
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }

    this.attempts.recordSuccess(phone);
    const access = await this.roles.accessFor(user.role);
    return {
      id: user.id,
      username: user.username,
      role: user.role,
      roleName: access.name,
      permissions: [...access.permissions],
      isSuperuser: access.isSuperuser,
      mustChangePassword: user.mustChangePassword,
    };
  }

  // Дополняет пользователя недостающими полями профиля для ответов /login и
  // /me. Отдельным запросом и только здесь — см. комментарий к SessionUser.
  async toSessionUser(user: AuthenticatedUser): Promise<SessionUser> {
    const account = await this.accounts.findByLoginUsername(user.username);
    return {
      ...user,
      missingProfile: account === null ? [] : missingProfileOf(account),
    };
  }

  // Мастер первого входа: постоянный пароль и недостающие поля профиля. Поля
  // необязательны по отдельности, потому что показываются по разным условиям
  // (временный пароль / пустые поля), но пустой вызов бессмыслен — это 400.
  async completeSetup(
    user: AuthenticatedUser,
    dto: CompleteSetupDto,
  ): Promise<void> {
    const profile = {
      fullName: dto.fullName,
      birthDate: dto.birthDate,
      position: dto.position,
    };
    const hasProfile = Object.values(profile).some(
      (value) => value !== undefined,
    );

    if (!hasProfile && !dto.newPassword) {
      throw new BadRequestException('Заполнять нечего — все поля пусты');
    }

    if (hasProfile) {
      const account = await this.accounts.findByLoginUsername(user.username);
      if (!account) {
        throw new BadRequestException(
          'К этому логину не привязан профиль сотрудника — заполнять нечего',
        );
      }
      // Тот же путь, что и страница «Обо мне», — второй ветки для тех же полей
      // заводить незачем.
      await this.accounts.updateMyProfile(user.username, profile);
    }

    if (dto.newPassword) {
      await this.users.changeOwnPassword(user.id, undefined, dto.newPassword);
    }
  }

  signAccessToken(user: AuthenticatedUser): string {
    const payload: JwtPayload = { sub: user.id, username: user.username };
    return this.jwt.sign(payload);
  }
}
