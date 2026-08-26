import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { AccountsService } from '../accounts/accounts.service';
import {
  PIN_DIGITS,
  isGenuinePin,
  parsePin,
  pinProblemMessage,
} from '../common/pin.constants';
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

// Что мастер первого входа обязан дозаполнить. Telegram считается привязанным по
// `telegramChatId`, а НЕ по `telegramUsername`: @username в Telegram
// необязателен, и бот его намеренно не сохраняет (см. SubmissionsService.
// linkTelegram) — а без чата напоминания не дойдут. Проверяй мы хэндл, сотрудник
// без @username застревал бы в мастере навсегда, не в силах даже сменить пароль.
function missingProfileOf(account: Account): ProfileField[] {
  const missing: ProfileField[] = ACCOUNT_PROFILE_FIELDS.filter((field) => {
    const value = account[field];
    return value === null || value.trim().length === 0;
  });
  if (account.telegramChatId === null) {
    missing.push('telegram');
  }
  return missing;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly accounts: AccountsService,
    private readonly jwt: JwtService,
    private readonly roles: RolesService,
  ) {}

  // Verifies credentials. `identifier` is either the employee's 14-digit PIN or
  // their WhatsApp number, resolved to the login it belongs to (fail-closed).
  // There is no username login. Throws the SAME UnauthorizedException on every
  // failure — unrecognised input, unknown/ambiguous identifier, or wrong
  // password — so nothing leaks which part was wrong.
  async validateCredentials(
    identifier: string,
    password: string,
  ): Promise<AuthenticatedUser> {
    const login = await this.resolveLogin(identifier);
    if (login === null) {
      throw new UnauthorizedException('Invalid username or password');
    }

    // Большинство сотрудников заведены без ПИНа и без Telegram, поэтому логина у
    // них ещё нет — он создаётся здесь, при первом входе по номеру, с временным
    // паролем и флагом mustChangePassword. Аккаунт при этом уже разрешён по
    // номеру, так что произвольного пользователя этим не создать.
    //
    // Отдельной проверки «логин отключён» здесь нет и быть не должно: сюда не
    // дойти без живого аккаунта (шаг выше ищет ПИН/номер именно в нём), а если
    // аккаунт с таким ключом снова существует — значит человека завели заново, и
    // логин обязан ожить (с нуля: новый временный пароль, роль по умолчанию).
    await this.users.ensureLoginUser(login);

    const user = await this.users.findByUsernameWithPassword(login);
    if (!user) {
      throw new UnauthorizedException('Invalid username or password');
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatches) {
      throw new UnauthorizedException('Invalid username or password');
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
    };
  }

  /**
   * Находит логин по введённому идентификатору. Идентификатор один — ПИН.
   *
   * Разбор структуры (`parsePin`) здесь НЕ применяется, хотя раньше применялся:
   * у сотрудников, заведённых до появления ПИНа, он временный — четырнадцать
   * цифр, начинающихся с нуля, — и строгую проверку не проходит. Источник
   * истины — хранимое значение: если оно есть в базе, это рабочий
   * идентификатор. Ноль в начале при этом сам означает «временный», потому что
   * настоящий ПИН начинается с 1 или 2.
   *
   * Вход по номеру телефона убран: он был запасным путём для тех, у кого ПИНа
   * не было, а теперь ПИН есть у всех.
   *
   * Пробелы снимаются, чтобы обе формы, которым учит интерфейс, —
   * «1234 5678 9012 34» и слитная — работали одинаково.
   */
  private async resolveLogin(identifier: string): Promise<string | null> {
    const digits = identifier.replace(/\D/g, '');
    if (digits.length !== PIN_DIGITS) {
      return null;
    }
    return this.accounts.findLoginUsernameByPin(digits);
  }

  // Дополняет пользователя признаком «ПИН ещё не задан» для ответов /login и
  // /me. Отдельным запросом и только здесь — см. комментарий к SessionUser.
  async toSessionUser(user: AuthenticatedUser): Promise<SessionUser> {
    const account = await this.accounts.findByLoginUsername(user.username);
    return {
      ...user,
      // «ПИНа нет» и «ПИН временный» для мастера — одно и то же: и там, и там
      // настоящего ПИНа система не знает. Признак выводится из значения, а не
      // из отдельной колонки: временный ПИН не проходит `parsePin`, потому что
      // начинается с нуля, а настоящий — с 1 или 2. Флаг рядом со значением
      // однажды разошёлся бы с ним.
      mustSetPin: account !== null && !isGenuinePin(account.pin),
      missingProfile: account === null ? [] : missingProfileOf(account),
    };
  }

  // Мастер первого входа: сотрудник задаёт свой ПИН и пароль. Оба поля
  // необязательны по отдельности, потому что показываются по разным условиям
  // (нет ПИНа / временный пароль), но пустой вызов бессмыслен — это 400.
  async completeSetup(
    user: AuthenticatedUser,
    dto: CompleteSetupDto,
  ): Promise<void> {
    // ПИН несёт дату рождения (цифры 2–9), и мастер её отдельно не спрашивает,
    // когда спрашивает ПИН. Выведенная дата перекрывает присланную: два
    // источника одной даты разошлись бы, а верен из них только ПИН.
    const pinParsed = dto.pin ? parsePin(dto.pin) : null;
    if (pinParsed && !pinParsed.ok) {
      // Сюда доходит только то, что прошло `IsPinWithBirthDate`. Если проверку
      // когда-нибудь снимут, честный 400 лучше профиля, записанного без даты.
      throw new BadRequestException(pinProblemMessage(pinParsed.problem));
    }

    const profile = {
      fullName: dto.fullName,
      birthDate: pinParsed?.ok ? pinParsed.birthDate : dto.birthDate,
      position: dto.position,
    };
    const hasProfile = Object.values(profile).some(
      (value) => value !== undefined,
    );
    const touchesAccount = hasProfile || Boolean(dto.pin);

    if (!touchesAccount && !dto.newPassword) {
      throw new BadRequestException('Заполнять нечего — все поля пусты');
    }

    if (touchesAccount) {
      const account = await this.accounts.findByLoginUsername(user.username);
      if (!account) {
        throw new BadRequestException(
          'К этому логину не привязан профиль сотрудника — заполнять нечего',
        );
      }

      // Обычные поля профиля идут через тот же путь, что и страница «Обо мне»,
      // — второй ветки для тех же полей заводить незачем.
      if (hasProfile) {
        await this.accounts.updateMyProfile(user.username, profile);
      }
      if (dto.pin) {
        await this.accounts.setPin(account.id, dto.pin);
      }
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
