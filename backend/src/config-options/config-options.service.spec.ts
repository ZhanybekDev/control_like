import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConfigOptionsService } from './config-options.service';
import { ConfigOption } from './entities/config-option.entity';
import { SUBDIVISION_HEADS_SQL } from './subdivision-heads.sql';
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
  const accountsRepo = {
    query: jest.fn().mockResolvedValue([]),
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
      expect(accountsRepo.query).not.toHaveBeenCalled();
      expect(repo.find).toHaveBeenCalledWith({
        relations: { region: true },
        order: { category: 'ASC', value: 'ASC' },
      });
    });
  });

  describe('findAllWithHeads', () => {
    it('attaches the senior employee to subdivision options only', async () => {
      repo.find.mockResolvedValue([
        { id: 1, category: 'subdivision', value: 'Home' },
        { id: 2, category: 'subdivision', value: 'Other' },
        { id: 3, category: 'position', value: 'Home' },
      ]);
      accountsRepo.query.mockResolvedValueOnce([
        {
          id: 10,
          pssiName: 'Home',
          fullName: 'Head',
          position: 'Улук сот аткаруучу',
        },
      ]);
      const rows = await service.findAllWithHeads();
      expect(rows[0].currentHead).toEqual({
        id: 10,
        fullName: 'Head',
        position: 'Улук сот аткаруучу',
      });
      expect(rows[1].currentHead).toBeNull();
      expect(rows[2].currentHead).toBeNull();
      expect(accountsRepo.query).toHaveBeenCalledWith(SUBDIVISION_HEADS_SQL);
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
        labelRu: null,
        labelKy: null,
      });
    });

    // Перевод названия хранится рядом со значением: пробелы по краям
    // срезаются, пустой перевод — `null`.
    it('should_keep_the_translations_of_a_new_option', async () => {
      repo.findOne.mockResolvedValue(null);
      await service.create({
        category: 'position',
        value: 'Сот аткаруучу',
        labelRu: '  Судебный исполнитель ',
        labelKy: '   ',
      });
      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          value: 'Сот аткаруучу',
          labelRu: 'Судебный исполнитель',
          labelKy: null,
        }),
      );
    });

    it('should_reject_a_duplicate_within_the_same_category', async () => {
      repo.findOne.mockResolvedValue({ id: 3 });
      await expect(
        service.create({
          category: 'subdivision',
          value: 'Центральный аппарат',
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

    it('should_change_only_the_translation_that_was_sent', async () => {
      repo.findOne.mockResolvedValueOnce({
        id: 5,
        category: 'position',
        value: 'Чабарман',
        labelRu: 'Курьер',
        labelKy: null,
      });
      await service.update(5, { labelRu: null });
      expect(repo.save).toHaveBeenCalledWith({
        id: 5,
        value: 'Чабарман',
        labelRu: null,
      });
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
