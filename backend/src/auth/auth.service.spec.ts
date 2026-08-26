import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { AccountsService } from '../accounts/accounts.service';
import { UsersService } from '../users/users.service';
import { User } from '../users/entities/user.entity';
import { AuthService } from './auth.service';
import { RolesService } from '../roles/roles.service';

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
    findByUsernameWithPassword: jest.Mock;
    ensureLoginUser: jest.Mock;
    changeOwnPassword: jest.Mock;
  };
  let accounts: {
    findLoginUsernameByPin: jest.Mock;
    findLoginUsernameByPhone: jest.Mock;
    findByLoginUsername: jest.Mock;
    setPin: jest.Mock;
    updateMyProfile: jest.Mock;
  };
  let jwt: { sign: jest.Mock };

  beforeEach(async () => {
    users = {
      findByUsernameWithPassword: jest.fn(),
      ensureLoginUser: jest.fn(),
      changeOwnPassword: jest.fn(),
    };
    accounts = {
      findLoginUsernameByPin: jest.fn(),
      findLoginUsernameByPhone: jest.fn(),
      findByLoginUsername: jest.fn(),
      setPin: jest.fn(),
      updateMyProfile: jest.fn(),
    };
    jwt = { sign: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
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
    it('should_resolve_a_pin_to_its_login_and_sign_in', async () => {
      const passwordHash = await bcrypt.hash('123456', 10);
      accounts.findLoginUsernameByPin.mockResolvedValue('ivan');
      users.findByUsernameWithPassword.mockResolvedValue(
        buildUser({ id: 7, username: 'ivan', role: 'user', passwordHash }),
      );

      const result = await service.validateCredentials(
        '20910200300383',
        '123456',
      );

      expect(accounts.findLoginUsernameByPin).toHaveBeenCalledWith(
        '20910200300383',
      );
      expect(users.findByUsernameWithPassword).toHaveBeenCalledWith('ivan');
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

    it('should_strip_inner_spaces_before_detecting_a_pin', async () => {
      const passwordHash = await bcrypt.hash('123456', 10);
      accounts.findLoginUsernameByPin.mockResolvedValue('ivan');
      users.findByUsernameWithPassword.mockResolvedValue(
        buildUser({ username: 'ivan', passwordHash }),
      );

      await service.validateCredentials('2091 0200 3003 83', '123456');

      expect(accounts.findLoginUsernameByPin).toHaveBeenCalledWith(
        '20910200300383',
      );
    });

    // Структура ПИНа при входе больше НЕ разбирается: у сотрудников, заведённых
    // до появления ПИНа, он временный — четырнадцать цифр с ведущими нулями, —
    // и строгий разбор не пустил бы их вовсе. Источник истины — хранимое
    // значение: есть в базе, значит рабочий идентификатор.
    it.each([
      ['00996509311322', 'временный ПИН из номера'],
      ['12345678901234', 'структуру настоящего не имеет'],
      ['30910200300383', 'первая цифра 3'],
    ])('should_look_up_%s_by_pin_(%s)', async (identifier) => {
      accounts.findLoginUsernameByPin.mockResolvedValue(null);

      await expect(
        service.validateCredentials(identifier, '123456'),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      expect(accounts.findLoginUsernameByPin).toHaveBeenCalledWith(identifier);
    });

    // Не-четырнадцать цифр — не идентификатор вовсе, и запроса не заслуживает.
    it.each([['1234567890123'], ['123456789012345'], ['+996509311322']])(
      'should_refuse_%s_without_touching_the_database',
      async (identifier) => {
        await expect(
          service.validateCredentials(identifier, '123456'),
        ).rejects.toBeInstanceOf(UnauthorizedException);

        expect(accounts.findLoginUsernameByPin).not.toHaveBeenCalled();
      },
    );

    it('should_not_leak_password_hash_in_returned_user', async () => {
      const passwordHash = await bcrypt.hash('123456', 10);
      accounts.findLoginUsernameByPin.mockResolvedValue('ivan');
      users.findByUsernameWithPassword.mockResolvedValue(
        buildUser({ username: 'ivan', passwordHash }),
      );

      const result = await service.validateCredentials(
        '20910200300383',
        '123456',
      );

      expect(result).not.toHaveProperty('passwordHash');
    });

    it('should_reject_a_non_pin_identifier_without_any_lookup', async () => {
      await expect(
        service.validateCredentials('admin', 'admin'),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      // No username login path: a non-PIN input never reaches either lookup.
      expect(accounts.findLoginUsernameByPin).not.toHaveBeenCalled();
      expect(users.findByUsernameWithPassword).not.toHaveBeenCalled();
    });

    it('should_throw_for_an_unknown_or_ambiguous_pin_without_touching_users', async () => {
      // findLoginUsernameByPin fails closed to null on 0 or ≥2 matches.
      accounts.findLoginUsernameByPin.mockResolvedValue(null);

      await expect(
        service.validateCredentials('20910200300383', '123456'),
      ).rejects.toThrow('Invalid username or password');
      expect(users.findByUsernameWithPassword).not.toHaveBeenCalled();
    });

    it('should_throw_when_the_password_does_not_match', async () => {
      const passwordHash = await bcrypt.hash('correct', 10);
      accounts.findLoginUsernameByPin.mockResolvedValue('ivan');
      users.findByUsernameWithPassword.mockResolvedValue(
        buildUser({ username: 'ivan', passwordHash }),
      );

      await expect(
        service.validateCredentials('20910200300383', 'wrong'),
      ).rejects.toThrow('Invalid username or password');
    });

    it('should_throw_an_identical_message_for_every_failure_mode', async () => {
      const message = 'Invalid username or password';

      // Non-PIN identifier.
      await expect(service.validateCredentials('ghost', 'x')).rejects.toThrow(
        message,
      );

      // Unknown / ambiguous PIN.
      accounts.findLoginUsernameByPin.mockResolvedValueOnce(null);
      await expect(
        service.validateCredentials('20910200300383', 'x'),
      ).rejects.toThrow(message);

      // Wrong password.
      const passwordHash = await bcrypt.hash('right', 10);
      accounts.findLoginUsernameByPin.mockResolvedValueOnce('ivan');
      users.findByUsernameWithPassword.mockResolvedValueOnce(
        buildUser({ username: 'ivan', passwordHash }),
      );
      await expect(
        service.validateCredentials('20910200300383', 'wrong'),
      ).rejects.toThrow(message);
    });
  });

  describe('вход по номеру телефона убран', () => {
    // Номер был запасным путём для тех, у кого не было ПИНа. Теперь ПИН есть у
    // всех — временный или настоящий, — и второй идентификатор только множит
    // способы попасть не в тот профиль: у `phone` нет уникального индекса.
    it('should_not_resolve_a_phone_number_any_more', async () => {
      await expect(
        service.validateCredentials('+996509311322', '123456'),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      expect(accounts.findLoginUsernameByPin).not.toHaveBeenCalled();
    });

    // Логина у большинства сотрудников ещё нет: он создаётся при первом входе с
    // общим паролем и `mustChangePassword`. Раньше это происходило при входе по
    // номеру, теперь — по временному ПИНу.
    it('should_provision_a_login_on_the_first_sign_in_by_pin', async () => {
      const passwordHash = await bcrypt.hash('123456', 10);
      accounts.findLoginUsernameByPin.mockResolvedValue('ivan');
      users.findByUsernameWithPassword.mockResolvedValue(
        buildUser({ username: 'ivan', passwordHash, mustChangePassword: true }),
      );

      const result = await service.validateCredentials(
        '00996509311322',
        '123456',
      );

      expect(users.ensureLoginUser).toHaveBeenCalledWith('ivan');
      expect(result.mustChangePassword).toBe(true);
    });
  });

  describe('toSessionUser', () => {
    const base = {
      id: 7,
      username: 'ivan',
      role: 'user' as const,
      mustChangePassword: false,
    };

    // Временный ПИН для мастера — то же самое, что его отсутствие: настоящего
    // система не знает. Признак выводится из значения (ведущий ноль), а не из
    // отдельной колонки, которая разошлась бы со значением.
    it('should_ask_for_a_pin_while_the_stored_one_is_temporary', async () => {
      accounts.findByLoginUsername.mockResolvedValue({
        id: 3,
        pin: '00996509311322',
        fullName: 'Иван',
        birthDate: '1990-01-01',
        position: 'Специалист',
        telegramUsername: null,
        telegramChatId: null,
      });

      const session = await service.toSessionUser(base);

      expect(session.mustSetPin).toBe(true);
    });

    it('should_stop_asking_once_a_genuine_pin_is_stored', async () => {
      accounts.findByLoginUsername.mockResolvedValue({
        id: 3,
        pin: '20910200300383',
        fullName: 'Иван',
        birthDate: '1990-01-01',
        position: 'Специалист',
        telegramUsername: null,
        telegramChatId: null,
      });

      const session = await service.toSessionUser(base);

      expect(session.mustSetPin).toBe(false);
    });

    it('should_ask_for_a_pin_while_the_account_has_none', async () => {
      accounts.findByLoginUsername.mockResolvedValue({
        id: 3,
        pin: null,
        fullName: 'Иван',
        birthDate: '1990-01-01',
        position: 'Специалист',
        telegramUsername: null,
        telegramChatId: null,
      });

      await expect(service.toSessionUser(base)).resolves.toEqual({
        ...base,
        mustSetPin: true,
        missingProfile: ['telegram'],
      });
    });

    it('should_not_ask_once_the_pin_is_set', async () => {
      accounts.findByLoginUsername.mockResolvedValue({
        id: 3,
        pin: '20910200300383',
        fullName: 'Иван',
        birthDate: '1990-01-01',
        position: 'Специалист',
        telegramUsername: 'ivan_tg',
        telegramChatId: '42',
      });

      await expect(service.toSessionUser(base)).resolves.toEqual({
        ...base,
        mustSetPin: false,
        missingProfile: [],
      });
    });

    // Регрессия: бот намеренно НЕ сохраняет @username (в Telegram он
    // необязателен), поэтому у привязанного сотрудника он обычно null. Считай мы
    // привязку по хэндлу — мастер требовал бы Telegram вечно, а он блокирует
    // кнопку «Сохранить», то есть человек не смог бы даже сменить пароль.
    it('should_count_telegram_as_linked_when_only_the_chat_is_known', async () => {
      accounts.findByLoginUsername.mockResolvedValue({
        id: 3,
        pin: '20910200300383',
        fullName: 'Иван',
        birthDate: '1990-01-01',
        position: 'Специалист',
        telegramUsername: null,
        telegramChatId: '123456789',
      });

      await expect(service.toSessionUser(base)).resolves.toEqual({
        ...base,
        mustSetPin: false,
        missingProfile: [],
      });
    });

    it('should_ask_for_telegram_when_the_bot_has_no_chat', async () => {
      accounts.findByLoginUsername.mockResolvedValue({
        id: 3,
        pin: '20910200300383',
        fullName: 'Иван',
        birthDate: '1990-01-01',
        position: 'Специалист',
        telegramUsername: 'ivan_tg',
        telegramChatId: null,
      });

      await expect(service.toSessionUser(base)).resolves.toEqual({
        ...base,
        mustSetPin: false,
        missingProfile: ['telegram'],
      });
    });

    // Служебный `admin` не привязан к сотруднику — проставлять ПИН некуда.
    it('should_not_ask_a_login_without_a_linked_account', async () => {
      accounts.findByLoginUsername.mockResolvedValue(null);

      await expect(service.toSessionUser(base)).resolves.toEqual({
        ...base,
        mustSetPin: false,
        missingProfile: [],
      });
    });
  });

  describe('completeSetup', () => {
    const current = {
      id: 7,
      username: 'ivan',
      role: 'user' as const,
      mustChangePassword: true,
    };

    it('should_set_the_pin_on_the_linked_account_and_change_the_password', async () => {
      accounts.findByLoginUsername.mockResolvedValue({ id: 3, pin: null });

      await service.completeSetup(current, {
        pin: '20910200300383',
        newPassword: 'newpass',
      });

      expect(accounts.setPin).toHaveBeenCalledWith(3, '20910200300383');
      expect(users.changeOwnPassword).toHaveBeenCalledWith(
        7,
        undefined,
        'newpass',
      );
    });

    // The wizard stops asking for a date of birth once it asks for a ПИН, so the
    // date has to come from the ПИН itself — digits 2-9 of it.
    it('should_write_the_birth_date_the_pin_encodes', async () => {
      accounts.findByLoginUsername.mockResolvedValue({ id: 3, pin: null });

      await service.completeSetup(current, { pin: '20910200300383' });

      expect(accounts.updateMyProfile).toHaveBeenCalledWith('ivan', {
        fullName: undefined,
        birthDate: '2003-10-09',
        position: undefined,
      });
    });

    it('should_prefer_the_pins_date_over_one_sent_alongside_it', async () => {
      accounts.findByLoginUsername.mockResolvedValue({ id: 3, pin: null });

      await service.completeSetup(current, {
        pin: '20910200300383',
        birthDate: '1990-06-15',
      });

      expect(accounts.updateMyProfile).toHaveBeenCalledWith(
        'ivan',
        expect.objectContaining({ birthDate: '2003-10-09' }),
      );
    });

    it('should_change_only_the_password_when_no_pin_is_given', async () => {
      await service.completeSetup(current, { newPassword: 'newpass' });

      expect(accounts.setPin).not.toHaveBeenCalled();
      expect(users.changeOwnPassword).toHaveBeenCalled();
    });

    it('should_reject_an_empty_request', async () => {
      await expect(service.completeSetup(current, {})).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('should_refuse_a_pin_when_no_employee_profile_is_linked', async () => {
      accounts.findByLoginUsername.mockResolvedValue(null);

      await expect(
        service.completeSetup(current, { pin: '20910200300383' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(accounts.setPin).not.toHaveBeenCalled();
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
