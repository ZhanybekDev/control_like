import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { AccountsService } from '../accounts/accounts.service';
import { UsersService } from '../users/users.service';
import { User } from '../users/entities/user.entity';
import { AuthService } from './auth.service';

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
  let users: { findByUsernameWithPassword: jest.Mock };
  let accounts: { findLoginUsernameByPin: jest.Mock };
  let jwt: { sign: jest.Mock };

  beforeEach(async () => {
    users = { findByUsernameWithPassword: jest.fn() };
    accounts = { findLoginUsernameByPin: jest.fn() };
    jwt = { sign: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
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
        '12345678901234',
        '123456',
      );

      expect(accounts.findLoginUsernameByPin).toHaveBeenCalledWith(
        '12345678901234',
      );
      expect(users.findByUsernameWithPassword).toHaveBeenCalledWith('ivan');
      expect(result).toEqual({
        id: 7,
        username: 'ivan',
        role: 'user',
        mustChangePassword: false,
      });
    });

    it('should_strip_inner_spaces_before_detecting_a_pin', async () => {
      const passwordHash = await bcrypt.hash('123456', 10);
      accounts.findLoginUsernameByPin.mockResolvedValue('ivan');
      users.findByUsernameWithPassword.mockResolvedValue(
        buildUser({ username: 'ivan', passwordHash }),
      );

      await service.validateCredentials('1234 5678 9012 34', '123456');

      expect(accounts.findLoginUsernameByPin).toHaveBeenCalledWith(
        '12345678901234',
      );
    });

    it('should_not_leak_password_hash_in_returned_user', async () => {
      const passwordHash = await bcrypt.hash('123456', 10);
      accounts.findLoginUsernameByPin.mockResolvedValue('ivan');
      users.findByUsernameWithPassword.mockResolvedValue(
        buildUser({ username: 'ivan', passwordHash }),
      );

      const result = await service.validateCredentials(
        '12345678901234',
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
        service.validateCredentials('12345678901234', '123456'),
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
        service.validateCredentials('12345678901234', 'wrong'),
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
        service.validateCredentials('12345678901234', 'x'),
      ).rejects.toThrow(message);

      // Wrong password.
      const passwordHash = await bcrypt.hash('right', 10);
      accounts.findLoginUsernameByPin.mockResolvedValueOnce('ivan');
      users.findByUsernameWithPassword.mockResolvedValueOnce(
        buildUser({ username: 'ivan', passwordHash }),
      );
      await expect(
        service.validateCredentials('12345678901234', 'wrong'),
      ).rejects.toThrow(message);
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
