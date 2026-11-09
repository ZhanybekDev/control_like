import {
  BadRequestException,
  HttpException,
  HttpStatus,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { AccountsService } from '../accounts/accounts.service';
import { UsersService } from '../users/users.service';
import { User } from '../users/entities/user.entity';
import { AuthService } from './auth.service';
import { RolesService } from '../roles/roles.service';
import {
  LOGIN_MAX_FAILURES,
  LOGIN_RATE_LIMITED,
  LoginAttemptLimiter,
} from './login-attempt-limiter';

const buildUser = (overrides: Partial<User> = {}): User => ({
  id: 1,
  username: 'admin',
  passwordHash: 'hash',
  role: 'admin',
  mustChangePassword: false,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

describe('AuthService', () => {
  let service: AuthService;
  let users: {
    verifyLoginPassword: jest.Mock;
    spendPasswordCheck: jest.Mock;
    changeOwnPassword: jest.Mock;
  };
  let accounts: {
    findLoginUsernameByPhone: jest.Mock;
    findByLoginUsername: jest.Mock;
    updateMyProfile: jest.Mock;
  };
  let jwt: { sign: jest.Mock };

  beforeEach(async () => {
    users = {
      verifyLoginPassword: jest.fn(),
      spendPasswordCheck: jest.fn().mockResolvedValue(undefined),
      changeOwnPassword: jest.fn(),
    };
    accounts = {
      findLoginUsernameByPhone: jest.fn(),
      findByLoginUsername: jest.fn(),
      updateMyProfile: jest.fn(),
    };
    jwt = { sign: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        LoginAttemptLimiter,
        {
          provide: RolesService,
          useValue: {
            accessFor: jest.fn().mockResolvedValue({
              name: 'Сотрудник',
              isSuperuser: false,
              permissions: new Set<string>(),
            }),
          },
        },
        { provide: UsersService, useValue: users },
        { provide: AccountsService, useValue: accounts },
        { provide: JwtService, useValue: jwt },
      ],
    }).compile();

    service = module.get(AuthService);
  });

  describe('validateCredentials', () => {
    const PHONE = '+996509311322';
    const MESSAGE = 'Неверный номер или пароль';
    const IVAN = buildUser({ id: 7, username: 'ivan', role: 'user' });

    // Номер ведёт к логину `ivan`, пароль `right` подходит, остальные — нет.
    const knownPhone = (): void => {
      accounts.findLoginUsernameByPhone.mockResolvedValue('ivan');
      users.verifyLoginPassword.mockImplementation(
        (_login: string, password: string) =>
          Promise.resolve(password === 'right' ? IVAN : null),
      );
    };

    const failTimes = async (phone: string, times: number): Promise<void> => {
      for (let attempt = 0; attempt < times; attempt += 1) {
        await expect(
          service.validateCredentials(phone, 'wrong'),
        ).rejects.toBeInstanceOf(UnauthorizedException);
      }
    };

    it('should_resolve_a_phone_to_its_login_and_sign_in', async () => {
      knownPhone();

      const result = await service.validateCredentials(PHONE, 'right');

      expect(accounts.findLoginUsernameByPhone).toHaveBeenCalledWith(PHONE);
      expect(users.verifyLoginPassword).toHaveBeenCalledWith('ivan', 'right');
      expect(result).toEqual({
        id: 7,
        username: 'ivan',
        role: 'user',
        roleName: 'Сотрудник',
        permissions: [],
        isSuperuser: false,
        mustChangePassword: false,
      });
    });

    it('should_not_leak_password_hash_in_returned_user', async () => {
      knownPhone();

      const result = await service.validateCredentials(PHONE, 'right');

      expect(result).not.toHaveProperty('passwordHash');
    });

    // Неизвестный номер, номер у двух действующих карточек и номер только у
    // выключенной — для сервиса одно и то же: `findLoginUsernameByPhone`
    // отвечает `null`. Отказ всё равно стоит одной проверки bcrypt, иначе он
    // приходил бы на порядок быстрее отказа по паролю.
    it('should_spend_a_password_check_on_an_unresolved_phone', async () => {
      accounts.findLoginUsernameByPhone.mockResolvedValue(null);

      await expect(
        service.validateCredentials(PHONE, '123456'),
      ).rejects.toThrow(MESSAGE);
      expect(users.spendPasswordCheck).toHaveBeenCalledTimes(1);
      expect(users.spendPasswordCheck).toHaveBeenCalledWith('123456');
      expect(users.verifyLoginPassword).not.toHaveBeenCalled();
    });

    it('should_not_spend_an_extra_check_on_a_known_phone', async () => {
      knownPhone();

      await expect(service.validateCredentials(PHONE, 'wrong')).rejects.toThrow(
        MESSAGE,
      );
      expect(users.verifyLoginPassword).toHaveBeenCalledTimes(1);
      expect(users.spendPasswordCheck).not.toHaveBeenCalled();
    });

    it('should_throw_an_identical_401_for_every_failure_mode', async () => {
      accounts.findLoginUsernameByPhone.mockResolvedValueOnce(null);
      const unknown = service.validateCredentials(PHONE, 'x');
      await expect(unknown).rejects.toBeInstanceOf(UnauthorizedException);
      await expect(unknown).rejects.toThrow(MESSAGE);

      knownPhone();
      const wrongPassword = service.validateCredentials(PHONE, 'wrong');
      await expect(wrongPassword).rejects.toBeInstanceOf(UnauthorizedException);
      await expect(wrongPassword).rejects.toThrow(MESSAGE);
    });

    describe('лимит попыток', () => {
      const expectTooMany = async (phone: string): Promise<void> => {
        const attempt = service.validateCredentials(phone, 'any');
        await expect(attempt).rejects.toBeInstanceOf(HttpException);
        await expect(attempt).rejects.toMatchObject({
          status: HttpStatus.TOO_MANY_REQUESTS,
          response: { code: LOGIN_RATE_LIMITED },
        });
      };

      it('should_answer_429_after_ten_failures_on_one_phone', async () => {
        knownPhone();
        await failTimes(PHONE, LOGIN_MAX_FAILURES);

        await expectTooMany(PHONE);
      });

      // Лимит проверяется до поиска номера и до проверки пароля: занятый номер
      // не должен ни ходить в базу, ни тратить bcrypt.
      it('should_check_the_limit_before_resolving_the_phone', async () => {
        knownPhone();
        await failTimes(PHONE, LOGIN_MAX_FAILURES);
        accounts.findLoginUsernameByPhone.mockClear();
        users.verifyLoginPassword.mockClear();

        await expectTooMany(PHONE);

        expect(accounts.findLoginUsernameByPhone).not.toHaveBeenCalled();
        expect(users.verifyLoginPassword).not.toHaveBeenCalled();
      });

      // Иначе неизвестный номер отвечал бы 401 там, где известный — 429, и по
      // разнице было бы видно, чей номер заведён.
      it('should_answer_429_for_an_unknown_phone_as_well', async () => {
        accounts.findLoginUsernameByPhone.mockResolvedValue(null);
        await failTimes(PHONE, LOGIN_MAX_FAILURES);

        await expectTooMany(PHONE);
      });

      // Пачка одновременных запросов не должна проскочить лимит, пока первая
      // неудача ещё не записана: попытка засчитывается до первого `await`.
      it('should_hold_the_limit_against_parallel_attempts', async () => {
        accounts.findLoginUsernameByPhone.mockImplementation(
          () =>
            new Promise<string>((resolve) =>
              setImmediate(() => resolve('ivan')),
            ),
        );
        users.verifyLoginPassword.mockResolvedValue(null);

        const results = await Promise.allSettled(
          Array.from({ length: 15 }, () =>
            service.validateCredentials(PHONE, 'wrong'),
          ),
        );

        const reasons = results.map((result) =>
          result.status === 'rejected' ? (result.reason as unknown) : null,
        );
        const unauthorized = reasons.filter(
          (reason) => reason instanceof UnauthorizedException,
        );
        const tooMany = reasons.filter(
          (reason) =>
            reason instanceof HttpException &&
            reason.getStatus() === Number(HttpStatus.TOO_MANY_REQUESTS),
        );
        expect(unauthorized).toHaveLength(LOGIN_MAX_FAILURES);
        expect(tooMany).toHaveLength(15 - LOGIN_MAX_FAILURES);
        expect(users.verifyLoginPassword).toHaveBeenCalledTimes(
          LOGIN_MAX_FAILURES,
        );
      });

      it('should_not_block_another_phone', async () => {
        knownPhone();
        await failTimes(PHONE, LOGIN_MAX_FAILURES);

        await expect(
          service.validateCredentials('+996700111222', 'right'),
        ).resolves.toMatchObject({ username: 'ivan' });
      });

      it('should_reset_the_counter_on_a_successful_sign_in', async () => {
        knownPhone();
        await failTimes(PHONE, LOGIN_MAX_FAILURES - 1);
        await service.validateCredentials(PHONE, 'right');

        await failTimes(PHONE, LOGIN_MAX_FAILURES - 1);
        await expect(
          service.validateCredentials(PHONE, 'right'),
        ).resolves.toMatchObject({ username: 'ivan' });
      });
    });
  });

  describe('toSessionUser', () => {
    const base = {
      id: 7,
      username: 'ivan',
      role: 'user',
      roleName: 'Сотрудник',
      permissions: [],
      isSuperuser: false,
      mustChangePassword: false,
    };

    it('should_report_no_missing_fields_for_a_complete_profile', async () => {
      accounts.findByLoginUsername.mockResolvedValue({
        id: 3,
        fullName: 'Иван',
        birthDate: '1990-01-01',
        position: 'Специалист',
        telegramUsername: null,
        telegramChatId: null,
      });

      const session = await service.toSessionUser(base);

      expect(session).toEqual({ ...base, missingProfile: [] });
      expect(session).not.toHaveProperty('mustSetPin');
    });

    it('should_list_the_empty_profile_fields', async () => {
      accounts.findByLoginUsername.mockResolvedValue({
        id: 3,
        fullName: 'Иван',
        birthDate: null,
        position: '  ',
        telegramUsername: null,
        telegramChatId: null,
      });

      await expect(service.toSessionUser(base)).resolves.toEqual({
        ...base,
        missingProfile: ['birthDate', 'position'],
      });
    });

    // Служебный `admin` не привязан к сотруднику — добирать нечего.
    it('should_not_ask_a_login_without_a_linked_account', async () => {
      accounts.findByLoginUsername.mockResolvedValue(null);

      await expect(service.toSessionUser(base)).resolves.toEqual({
        ...base,
        missingProfile: [],
      });
    });
  });

  describe('completeSetup', () => {
    const current = {
      id: 7,
      username: 'ivan',
      role: 'user',
      roleName: 'Сотрудник',
      permissions: [],
      isSuperuser: false,
      mustChangePassword: true,
    };

    it('should_change_only_the_password_when_no_profile_field_is_given', async () => {
      await service.completeSetup(current, { newPassword: 'newpass' });

      expect(accounts.updateMyProfile).not.toHaveBeenCalled();
      expect(users.changeOwnPassword).toHaveBeenCalledWith(
        7,
        undefined,
        'newpass',
      );
    });

    it('should_write_the_birth_date_from_the_form', async () => {
      accounts.findByLoginUsername.mockResolvedValue({ id: 3 });

      await service.completeSetup(current, {
        birthDate: '1990-06-15',
        newPassword: 'newpass',
      });

      expect(accounts.updateMyProfile).toHaveBeenCalledWith('ivan', {
        fullName: undefined,
        birthDate: '1990-06-15',
        position: undefined,
      });
      expect(users.changeOwnPassword).toHaveBeenCalled();
    });

    it('should_reject_an_empty_request', async () => {
      await expect(service.completeSetup(current, {})).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('should_refuse_profile_fields_when_no_employee_profile_is_linked', async () => {
      accounts.findByLoginUsername.mockResolvedValue(null);

      await expect(
        service.completeSetup(current, { birthDate: '1990-06-15' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(accounts.updateMyProfile).not.toHaveBeenCalled();
    });
  });

  describe('signAccessToken', () => {
    it('should_sign_payload_with_sub_and_username', () => {
      jwt.sign.mockReturnValue('signed.jwt.token');

      const token = service.signAccessToken({ id: 7, username: 'admin' });

      expect(jwt.sign).toHaveBeenCalledWith({ sub: 7, username: 'admin' });
      expect(token).toBe('signed.jwt.token');
    });
  });
});
