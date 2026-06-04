import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AccountsService } from './accounts.service';
import { Account } from './entities/account.entity';

type MockRepository = {
  create: jest.Mock;
  save: jest.Mock;
  find: jest.Mock;
  findOne: jest.Mock;
  remove: jest.Mock;
};

const buildAccount = (overrides: Partial<Account> = {}): Account => ({
  id: 1,
  username: 'john',
  fullName: null,
  isActive: true,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

describe('AccountsService', () => {
  let service: AccountsService;
  let repository: MockRepository;

  beforeEach(async () => {
    repository = {
      create: jest.fn(),
      save: jest.fn(),
      find: jest.fn(),
      findOne: jest.fn(),
      remove: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AccountsService,
        { provide: getRepositoryToken(Account), useValue: repository },
      ],
    }).compile();

    service = module.get(AccountsService);
  });

  describe('create', () => {
    it('should_normalize_username_and_persist_when_username_is_free', async () => {
      repository.findOne.mockResolvedValue(null);
      repository.create.mockImplementation((data: Partial<Account>) => data);
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(buildAccount(data)),
      );

      const result = await service.create({ username: '  John.Doe  ' });

      expect(repository.findOne).toHaveBeenCalledWith({
        where: { username: 'john.doe' },
      });
      expect(repository.create).toHaveBeenCalledWith({
        username: 'john.doe',
        fullName: null,
        isActive: true,
      });
      expect(result.username).toBe('john.doe');
    });

    it('should_throw_conflict_when_username_already_exists', async () => {
      repository.findOne.mockResolvedValue(buildAccount({ username: 'john' }));

      await expect(service.create({ username: 'John' })).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(repository.save).not.toHaveBeenCalled();
    });
  });

  describe('findOne', () => {
    it('should_return_account_when_found', async () => {
      const account = buildAccount();
      repository.findOne.mockResolvedValue(account);

      await expect(service.findOne(1)).resolves.toBe(account);
    });

    it('should_throw_not_found_when_missing', async () => {
      repository.findOne.mockResolvedValue(null);

      await expect(service.findOne(99)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    it('should_apply_changed_fields', async () => {
      const account = buildAccount({ fullName: null, isActive: true });
      repository.findOne.mockResolvedValueOnce(account); // findOne(id)
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(data),
      );

      const result = await service.update(1, {
        fullName: 'John Doe',
        isActive: false,
      });

      expect(result.fullName).toBe('John Doe');
      expect(result.isActive).toBe(false);
    });

    it('should_throw_conflict_when_renaming_to_taken_username', async () => {
      const account = buildAccount({ username: 'john' });
      repository.findOne
        .mockResolvedValueOnce(account) // findOne(id)
        .mockResolvedValueOnce(buildAccount({ id: 2, username: 'jane' })); // username check

      await expect(
        service.update(1, { username: 'jane' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('remove', () => {
    it('should_remove_existing_account', async () => {
      const account = buildAccount();
      repository.findOne.mockResolvedValue(account);
      repository.remove.mockResolvedValue(account);

      await service.remove(1);

      expect(repository.remove).toHaveBeenCalledWith(account);
    });
  });
});
