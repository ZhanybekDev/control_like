import { Test, TestingModule } from '@nestjs/testing';
import { AccountsService } from '../accounts/accounts.service';
import { InstagramService } from '../instagram/instagram.service';
import { Account } from '../accounts/entities/account.entity';
import { LikesService } from './likes.service';

const account = (over: Partial<Account>): Account => ({
  id: 1,
  username: 'john',
  fullName: null,
  isActive: true,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...over,
});

describe('LikesService', () => {
  let service: LikesService;
  const accountsService = { findAll: jest.fn() };
  const instagramService = { getPostLikers: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LikesService,
        { provide: AccountsService, useValue: accountsService },
        { provide: InstagramService, useValue: instagramService },
      ],
    }).compile();
    service = module.get(LikesService);
  });

  it('should_mark_only_active_accounts_present_in_likers', async () => {
    accountsService.findAll.mockResolvedValue([
      account({ id: 1, username: 'john' }),
      account({ id: 2, username: 'jane' }),
      account({ id: 3, username: 'bob', isActive: false }),
    ]);
    instagramService.getPostLikers.mockResolvedValue({
      shortcode: 'ABC',
      mediaId: '123',
      userCount: 500,
      likers: ['john', 'someoneelse'],
    });

    const result = await service.check('https://www.instagram.com/p/ABC/');

    expect(result.checked).toBe(2); // inactive bob excluded
    expect(result.likedCount).toBe(1);
    expect(result.totalLikes).toBe(500);
    expect(result.likersFetched).toBe(2);
    expect(result.results).toEqual([
      expect.objectContaining({ username: 'john', liked: true }),
      expect.objectContaining({ username: 'jane', liked: false }),
    ]);
  });

  it('should_return_empty_results_when_no_active_accounts', async () => {
    accountsService.findAll.mockResolvedValue([
      account({ id: 1, username: 'bob', isActive: false }),
    ]);
    instagramService.getPostLikers.mockResolvedValue({
      shortcode: 'ABC',
      mediaId: '123',
      userCount: 10,
      likers: ['bob'],
    });

    const result = await service.check('https://www.instagram.com/p/ABC/');

    expect(result.checked).toBe(0);
    expect(result.likedCount).toBe(0);
    expect(result.results).toEqual([]);
  });
});
