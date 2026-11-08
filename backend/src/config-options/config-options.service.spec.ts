import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConfigOptionsService } from './config-options.service';
import { ConfigOption } from './entities/config-option.entity';
import { Account } from '../accounts/entities/account.entity';

describe('ConfigOptionsService', () => {
  let service: ConfigOptionsService;
  const repo = {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn((data: Partial<ConfigOption>) => data),
    save: jest.fn((data: ConfigOption) => Promise.resolve({ id: 1, ...data })),
    delete: jest.fn(),
    manager: {
      transaction: jest.fn((run: (manager: unknown) => unknown) =>
        run({
          query: jest.fn(),
          getRepository: () => repo,
        }),
      ),
    },
  };
  const accountsQuery = {
    innerJoin: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    getRawMany: jest.fn().mockResolvedValue([]),
  };
  const accountsRepo = {
    createQueryBuilder: jest.fn(() => accountsQuery),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ConfigOptionsService,
        { provide: getRepositoryToken(ConfigOption), useValue: repo },
        { provide: getRepositoryToken(Account), useValue: accountsRepo },
      ],
    }).compile();
    service = module.get(ConfigOptionsService);
  });

  describe('findAll', () => {
    it('should_list_grouped_by_category_then_value', async () => {
      repo.find.mockResolvedValue([]);
      await service.findAll();
      expect(accountsRepo.createQueryBuilder).not.toHaveBeenCalled();
      expect(repo.find).toHaveBeenCalledWith({
        relations: { region: true },
        order: { category: 'ASC', value: 'ASC' },
      });
    });
  });

  describe('findAllWithHeads', () => {
    it('attaches only the first active root-position account per subdivision', async () => {
      repo.find.mockResolvedValue([
        { id: 1, category: 'subdivision', value: 'Home' },
        { id: 2, category: 'subdivision', value: 'Other' },
        { id: 3, category: 'position', value: 'Home' },
      ]);
      accountsQuery.getRawMany.mockResolvedValueOnce([
        { id: 10, subdivisionId: 1, fullName: 'First Head', position: 'Head' },
        { id: 11, subdivisionId: 1, fullName: 'Second Head', position: 'Head' },
      ]);
      const rows = await service.findAllWithHeads();
      expect(rows[0].currentHead).toEqual({
        id: 10,
        fullName: 'First Head',
        position: 'Head',
      });
      expect(rows[1].currentHead).toBeNull();
      expect(rows[2].currentHead).toBeNull();
      expect(accountsQuery.where).toHaveBeenCalledWith(
        'account.isActive = :active',
        { active: true },
      );
      expect(accountsQuery.andWhere).toHaveBeenCalledWith(
        'position.parentId IS NULL',
      );
    });
  });

  describe('create', () => {
    it('rejects hierarchy metadata on other configuration categories', async () => {
      repo.findOne.mockResolvedValue(null);
      await expect(
        service.create({
          category: 'position',
          value: 'Inspector',
          regionId: 1,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('should_trim_and_persist_a_new_option', async () => {
      repo.findOne.mockResolvedValue(null);
      await service.create({ category: 'position', value: '  Инспектор  ' });
      expect(repo.create).toHaveBeenCalledWith({
        category: 'position',
        value: 'Инспектор',
      });
    });

    it('should_reject_a_duplicate_within_the_same_category', async () => {
      repo.findOne.mockResolvedValue({ id: 3 });
      await expect(
        service.create({
          category: 'subdivision',
          value: 'Центральный аппарат',
          regionId: 1,
        }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(repo.save).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('should_rename_an_option', async () => {
      repo.findOne
        .mockResolvedValueOnce({ id: 5, category: 'position', value: 'Старое' })
        .mockResolvedValueOnce(null); // no clash on the new value
      const result = await service.update(5, { value: 'Новое' });
      expect(result.value).toBe('Новое');
    });

    it('should_reject_renaming_onto_an_existing_value', async () => {
      repo.findOne
        .mockResolvedValueOnce({ id: 5, category: 'position', value: 'Старое' })
        .mockResolvedValueOnce({ id: 9 }); // clash
      await expect(
        service.update(5, { value: 'Занятое' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('should_throw_when_the_option_is_missing', async () => {
      repo.findOne.mockResolvedValue(null);
      await expect(service.update(99, { value: 'x' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('remove', () => {
    it('should_delete_an_existing_option', async () => {
      repo.delete.mockResolvedValue({ affected: 1 });
      await service.remove(5);
      expect(repo.delete).toHaveBeenCalledWith(5);
    });

    it('should_throw_when_deleting_a_missing_option', async () => {
      repo.delete.mockResolvedValue({ affected: 0 });
      await expect(service.remove(99)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
