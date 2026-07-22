import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { User } from './entities/user.entity';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let service: UsersService;
  let repo: {
    find: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    delete: jest.Mock;
    update: jest.Mock;
  };

  beforeEach(async () => {
    repo = {
      find: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn((data: Partial<User>) => data),
      save: jest.fn((data: Partial<User>) =>
        Promise.resolve({ id: 1, ...data }),
      ),
      delete: jest.fn(),
      update: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: getRepositoryToken(User), useValue: repo },
      ],
    }).compile();

    service = module.get(UsersService);
  });

  describe('findAssignable', () => {
    it('should_select_only_id_and_username_ordered_by_username', async () => {
      repo.find.mockResolvedValue([]);
      await service.findAssignable();
      // The narrow select is the only thing keeping role, passwordHash and
      // mustChangePassword out of a response every authenticated user can read.
      expect(repo.find).toHaveBeenCalledWith({
        select: { id: true, username: true },
        order: { username: 'ASC' },
      });
    });

    it('should_return_what_the_repository_gives_back', async () => {
      const rows = [{ id: 2, username: 'anna' }] as User[];
      repo.find.mockResolvedValue(rows);
      await expect(service.findAssignable()).resolves.toEqual(rows);
    });
  });

  describe('create', () => {
    it('should_normalize_username_hash_password_and_persist_when_free', async () => {
      repo.findOne.mockResolvedValue(null);

      // The create/save mocks echo the entity back, so the returned user carries
      // exactly what the service built — assert on that instead of mock.calls.
      const user = await service.create({
        username: '  Ivan  ',
        password: 'secret123',
        role: 'user',
      });

      expect(repo.findOne).toHaveBeenCalledWith({
        where: { username: 'ivan' },
      });
      expect(user.username).toBe('ivan');
      expect(user.role).toBe('user');
      expect(user.passwordHash).not.toBe('secret123');
      await expect(
        bcrypt.compare('secret123', user.passwordHash),
      ).resolves.toBe(true);
      expect(user.id).toBe(1);
    });

    it('should_throw_conflict_when_username_taken', async () => {
      repo.findOne.mockResolvedValue({ id: 9, username: 'ivan' });

      await expect(
        service.create({
          username: 'ivan',
          password: 'secret123',
          role: 'user',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(repo.save).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('should_delete_when_user_exists', async () => {
      repo.delete.mockResolvedValue({ affected: 1 });

      await expect(service.remove(5)).resolves.toBeUndefined();
      expect(repo.delete).toHaveBeenCalledWith(5);
    });

    it('should_throw_not_found_when_user_missing', async () => {
      repo.delete.mockResolvedValue({ affected: 0 });

      await expect(service.remove(5)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('findAll', () => {
    it('should_list_users_oldest_first', async () => {
      repo.find.mockResolvedValue([{ id: 1 }]);

      const users = await service.findAll();

      expect(repo.find).toHaveBeenCalledWith({ order: { createdAt: 'ASC' } });
      expect(users).toHaveLength(1);
    });
  });

  describe('ensureForTelegramUsername', () => {
    it('should_create_a_default_login_when_none_exists', async () => {
      repo.findOne.mockResolvedValue(null);
      let saved: Partial<User> | undefined;
      repo.save.mockImplementation((data: Partial<User>) => {
        saved = data;
        return Promise.resolve(data);
      });

      await service.ensureForTelegramUsername('  Ivan_TG  ');

      expect(repo.findOne).toHaveBeenCalledWith({
        where: { username: 'ivan_tg' },
      });
      expect(saved?.username).toBe('ivan_tg');
      expect(saved?.role).toBe('user');
      expect(saved?.mustChangePassword).toBe(true);
      await expect(
        bcrypt.compare('123456', saved?.passwordHash ?? ''),
      ).resolves.toBe(true);
    });

    it('should_do_nothing_when_a_login_already_exists', async () => {
      repo.findOne.mockResolvedValue({ id: 5, username: 'ivan_tg' });

      await service.ensureForTelegramUsername('ivan_tg');

      expect(repo.save).not.toHaveBeenCalled();
    });

    it('should_do_nothing_for_an_empty_username', async () => {
      await service.ensureForTelegramUsername('   ');

      expect(repo.findOne).not.toHaveBeenCalled();
      expect(repo.save).not.toHaveBeenCalled();
    });
  });

  describe('setRoleByUsername', () => {
    it('should_update_the_role_when_the_login_exists', async () => {
      repo.findOne.mockResolvedValue({ id: 3, username: 'ivan', role: 'user' });
      repo.save.mockImplementation((u: Partial<User>) => Promise.resolve(u));

      const result = await service.setRoleByUsername('  Ivan  ', 'admin');

      expect(repo.findOne).toHaveBeenCalledWith({
        where: { username: 'ivan' },
      });
      expect(result.role).toBe('admin');
    });

    it('should_provision_a_default_login_with_the_role_when_none_exists', async () => {
      repo.findOne.mockResolvedValue(null);
      let saved: Partial<User> | undefined;
      repo.save.mockImplementation((data: Partial<User>) => {
        saved = data;
        return Promise.resolve(data);
      });

      await service.setRoleByUsername('newbie', 'admin');

      expect(saved?.username).toBe('newbie');
      expect(saved?.role).toBe('admin');
      expect(saved?.mustChangePassword).toBe(true);
      await expect(
        bcrypt.compare('123456', saved?.passwordHash ?? ''),
      ).resolves.toBe(true);
    });
  });

  describe('changeOwnPassword', () => {
    it('should_hash_the_new_password_and_clear_the_flag', async () => {
      let args: [number, Partial<User>] | undefined;
      repo.update.mockImplementation((id: number, patch: Partial<User>) => {
        args = [id, patch];
        return Promise.resolve({});
      });

      await service.changeOwnPassword(7, 'newsecret');

      expect(args?.[0]).toBe(7);
      expect(args?.[1].mustChangePassword).toBe(false);
      await expect(
        bcrypt.compare('newsecret', args?.[1].passwordHash ?? ''),
      ).resolves.toBe(true);
    });
  });

  describe('changeRole', () => {
    it('should_update_the_role_when_the_user_exists', async () => {
      repo.findOne.mockResolvedValue({ id: 3, username: 'ivan', role: 'user' });
      repo.save.mockImplementation((u: Partial<User>) => Promise.resolve(u));

      const result = await service.changeRole(3, 'admin');

      expect(result.role).toBe('admin');
    });

    it('should_throw_not_found_when_the_user_is_missing', async () => {
      repo.findOne.mockResolvedValue(null);

      await expect(service.changeRole(9, 'admin')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
