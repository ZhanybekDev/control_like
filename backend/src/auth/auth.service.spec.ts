import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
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
  let jwt: { sign: jest.Mock };

  beforeEach(async () => {
    users = { findByUsernameWithPassword: jest.fn() };
    jwt = { sign: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: users },
        { provide: JwtService, useValue: jwt },
      ],
    }).compile();

    service = module.get(AuthService);
  });

  describe('validateCredentials', () => {
    it('should_return_user_when_password_matches', async () => {
      const passwordHash = await bcrypt.hash('admin', 10);
      users.findByUsernameWithPassword.mockResolvedValue(
        buildUser({ passwordHash }),
      );

      const result = await service.validateCredentials('admin', 'admin');

      expect(result).toEqual({
        id: 1,
        username: 'admin',
        role: 'admin',
        mustChangePassword: false,
      });
    });

    it('should_throw_unauthorized_when_user_not_found', async () => {
      users.findByUsernameWithPassword.mockResolvedValue(null);

      await expect(
        service.validateCredentials('ghost', 'whatever'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('should_throw_unauthorized_when_password_does_not_match', async () => {
      const passwordHash = await bcrypt.hash('correct', 10);
      users.findByUsernameWithPassword.mockResolvedValue(
        buildUser({ passwordHash }),
      );

      await expect(
        service.validateCredentials('admin', 'wrong'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('should_not_leak_password_hash_in_returned_user', async () => {
      const passwordHash = await bcrypt.hash('admin', 10);
      users.findByUsernameWithPassword.mockResolvedValue(
        buildUser({ passwordHash }),
      );

      const result = await service.validateCredentials('admin', 'admin');

      expect(result).not.toHaveProperty('passwordHash');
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
