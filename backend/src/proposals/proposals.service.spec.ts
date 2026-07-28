import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Account } from '../accounts/entities/account.entity';
import { ProposalsService } from './proposals.service';
import { Proposal } from './entities/proposal.entity';

describe('ProposalsService', () => {
  let service: ProposalsService;
  const repo = {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn((data: Partial<Proposal>) => data),
    save: jest.fn((data: Proposal) => Promise.resolve({ id: 1, ...data })),
  };
  const accountRepo = { find: jest.fn().mockResolvedValue([]) };

  beforeEach(async () => {
    jest.clearAllMocks();
    accountRepo.find.mockResolvedValue([]);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProposalsService,
        { provide: getRepositoryToken(Proposal), useValue: repo },
        { provide: getRepositoryToken(Account), useValue: accountRepo },
      ],
    }).compile();
    service = module.get(ProposalsService);
  });

  describe('create', () => {
    it('should_store_the_trimmed_description_for_the_author', async () => {
      await service.create(7, { description: '  Добавьте тёмную тему  ' });
      expect(repo.create).toHaveBeenCalledWith({
        authorId: 7,
        description: 'Добавьте тёмную тему',
      });
    });
  });

  describe('findAll', () => {
    it('should_enrich_each_proposal_with_the_author_full_name_newest_first', async () => {
      repo.find.mockResolvedValue([
        {
          id: 2,
          description: 'Идея',
          status: 'in_progress',
          createdAt: new Date('2026-07-02'),
          author: { id: 1, username: 'ivan_tg' },
        },
      ]);
      accountRepo.find.mockResolvedValue([
        {
          username: 'ivanov',
          telegramUsername: 'ivan_tg',
          fullName: 'Иван Иванов',
        },
      ]);

      const result = await service.findAll();

      expect(repo.find).toHaveBeenCalledWith({
        relations: { author: true },
        order: { createdAt: 'DESC' },
      });
      expect(result[0].author).toEqual({
        id: 1,
        username: 'ivan_tg',
        fullName: 'Иван Иванов',
      });
    });

    it('should_fall_back_to_the_login_when_the_author_has_no_account', async () => {
      repo.find.mockResolvedValue([
        {
          id: 3,
          description: 'x',
          status: 'in_progress',
          createdAt: new Date(),
          author: { id: 9, username: 'admin' },
        },
      ]);

      const result = await service.findAll();

      expect(result[0].author.fullName).toBeNull();
    });
  });

  describe('updateStatus', () => {
    it('should_set_the_status', async () => {
      repo.findOne.mockResolvedValue({ id: 5, status: 'in_progress' });
      const result = await service.updateStatus(5, { status: 'accepted' });
      expect(result.status).toBe('accepted');
    });

    it('should_throw_when_the_proposal_is_missing', async () => {
      repo.findOne.mockResolvedValue(null);
      await expect(
        service.updateStatus(99, { status: 'rejected' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
