import { ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AccountsService } from '../accounts/accounts.service';
import { LikesService, type LikeCheckResult } from '../likes/likes.service';
import { Account } from '../accounts/entities/account.entity';
import { TelegramCommandsService } from './telegram-commands.service';

const account = (over: Partial<Account>): Account => ({
  id: 1,
  username: 'john',
  fullName: null,
  isActive: true,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...over,
});

describe('TelegramCommandsService', () => {
  let service: TelegramCommandsService;
  const accountsService = {
    create: jest.fn(),
    findAll: jest.fn(),
    remove: jest.fn(),
  };
  const likesService = { check: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TelegramCommandsService,
        { provide: AccountsService, useValue: accountsService },
        { provide: LikesService, useValue: likesService },
      ],
    }).compile();
    service = module.get(TelegramCommandsService);
  });

  describe('handleAdd', () => {
    it('should_add_account_and_confirm', async () => {
      accountsService.create.mockResolvedValue(account({ username: 'jane' }));
      const reply = await service.handleAdd('jane');
      expect(accountsService.create).toHaveBeenCalledWith({ username: 'jane' });
      expect(reply).toContain('@jane');
    });

    it('should_report_usage_when_empty', async () => {
      const reply = await service.handleAdd('');
      expect(reply).toMatch(/\/add/);
      expect(accountsService.create).not.toHaveBeenCalled();
    });

    it('should_reject_invalid_username', async () => {
      const reply = await service.handleAdd('bad name!!');
      expect(reply).toMatch(/некоррект/i);
      expect(accountsService.create).not.toHaveBeenCalled();
    });

    it('should_report_duplicate', async () => {
      accountsService.create.mockRejectedValue(new ConflictException('dup'));
      const reply = await service.handleAdd('john');
      expect(reply).toMatch(/уже/i);
    });
  });

  describe('handleList', () => {
    it('should_say_empty_when_no_accounts', async () => {
      accountsService.findAll.mockResolvedValue([]);
      const reply = await service.handleList();
      expect(reply).toMatch(/пуст/i);
    });

    it('should_list_accounts_with_status', async () => {
      accountsService.findAll.mockResolvedValue([
        account({ id: 1, username: 'john', isActive: true }),
        account({ id: 2, username: 'jane', isActive: false }),
      ]);
      const reply = await service.handleList();
      expect(reply).toContain('@john');
      expect(reply).toContain('@jane');
    });
  });

  describe('handleRemove', () => {
    it('should_remove_existing_account', async () => {
      accountsService.findAll.mockResolvedValue([
        account({ id: 7, username: 'john' }),
      ]);
      const reply = await service.handleRemove('JOHN');
      expect(accountsService.remove).toHaveBeenCalledWith(7);
      expect(reply).toMatch(/john/i);
    });

    it('should_report_not_found', async () => {
      accountsService.findAll.mockResolvedValue([
        account({ username: 'john' }),
      ]);
      const reply = await service.handleRemove('ghost');
      expect(accountsService.remove).not.toHaveBeenCalled();
      expect(reply).toMatch(/не найден/i);
    });
  });

  describe('handleCheck', () => {
    const result: LikeCheckResult = {
      postUrl: 'https://www.instagram.com/p/AAA/',
      shortcode: 'AAA',
      mediaId: '1',
      totalLikes: 10,
      likersFetched: 10,
      checked: 2,
      likedCount: 1,
      results: [
        { id: 1, username: 'john', fullName: null, liked: true },
        { id: 2, username: 'jane', fullName: null, liked: false },
      ],
    };

    it('should_return_formatted_result', async () => {
      likesService.check.mockResolvedValue(result);
      const reply = await service.handleCheck(
        'https://www.instagram.com/p/AAA/',
      );
      expect(likesService.check).toHaveBeenCalledWith(
        'https://www.instagram.com/p/AAA/',
      );
      expect(reply).toContain('✅ @john');
      expect(reply).toContain('❌ @jane');
      expect(reply).toMatch(/1 из 2/);
    });

    it('should_reject_non_instagram_url', async () => {
      const reply = await service.handleCheck('https://example.com/x');
      expect(reply).toMatch(/instagram/i);
      expect(likesService.check).not.toHaveBeenCalled();
    });

    it('should_surface_instagram_error', async () => {
      likesService.check.mockRejectedValue(
        new Error('Instagram session expired'),
      );
      const reply = await service.handleCheck(
        'https://www.instagram.com/p/AAA/',
      );
      expect(reply).toMatch(/Instagram session expired/);
    });
  });
});
