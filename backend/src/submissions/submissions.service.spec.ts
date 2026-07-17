import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  BadRequestException,
  ConflictException,
  GoneException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { SubmissionsService } from './submissions.service';
import { AccountSubmission } from './entities/account-submission.entity';
import { AccountsService } from '../accounts/accounts.service';
import { InstagramService } from '../instagram/instagram.service';
import { CreateSubmissionDto } from './dto/create-submission.dto';

const dto = (over: Partial<CreateSubmissionDto> = {}): CreateSubmissionDto => ({
  fullName: 'Иван Иванов',
  whatsapp: '+996509311322',
  pssiName: 'Маркетинг',
  position: 'SMM',
  pin: '12345678901234',
  birthDate: '1990-06-15',
  instagramUsername: 'ivan',
  ...over,
});

describe('SubmissionsService', () => {
  let service: SubmissionsService;
  const qb = {
    addSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getOne: jest.fn(),
  };
  const repo = {
    findOne: jest.fn(),
    find: jest.fn(),
    create: jest.fn(
      (e?: Partial<AccountSubmission>) => (e ?? {}) as AccountSubmission,
    ),
    save: jest.fn((s: AccountSubmission) => Promise.resolve(s)),
    delete: jest.fn(),
    createQueryBuilder: jest.fn(() => qb),
  };
  const instagram = {
    resolveUserId: jest.fn(),
    getProfileBiography: jest.fn(),
  };
  const accounts = { create: jest.fn(), findByUsername: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    qb.addSelect.mockReturnThis();
    qb.where.mockReturnThis();
    qb.andWhere.mockReturnThis();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SubmissionsService,
        { provide: getRepositoryToken(AccountSubmission), useValue: repo },
        { provide: InstagramService, useValue: instagram },
        { provide: AccountsService, useValue: accounts },
      ],
    }).compile();
    service = module.get(SubmissionsService);
  });

  describe('requestCode', () => {
    it('should_resolve_login_and_store_a_bio_code', async () => {
      repo.findOne.mockResolvedValue(null);
      accounts.findByUsername.mockResolvedValue(null);
      instagram.resolveUserId.mockResolvedValue('999');

      const result = await service.requestCode(dto());

      expect(instagram.resolveUserId).toHaveBeenCalledWith('ivan');
      const saved = repo.save.mock.calls[0][0];
      expect(saved.status).toBe('awaiting_code');
      expect(saved.verificationCode).toMatch(/^[A-Z2-9]{6}$/);
      expect(saved.codeExpiresAt).toBeInstanceOf(Date);
      // The issued code is returned to the UI (not a secret) and matches storage.
      expect(result.code).toBe(saved.verificationCode);
      expect(result.instagramUsername).toBe('ivan');
    });

    it('should_404_when_instagram_login_does_not_exist', async () => {
      repo.findOne.mockResolvedValue(null);
      accounts.findByUsername.mockResolvedValue(null);
      instagram.resolveUserId.mockResolvedValue(null);

      await expect(service.requestCode(dto())).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('should_409_when_login_already_a_verified_submission', async () => {
      repo.findOne.mockResolvedValue({ id: 1, status: 'pending' });

      await expect(service.requestCode(dto())).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(instagram.resolveUserId).not.toHaveBeenCalled();
    });

    it('should_409_when_login_already_an_account', async () => {
      repo.findOne.mockResolvedValue(null);
      accounts.findByUsername.mockResolvedValue({ id: 9, username: 'ivan' });

      await expect(service.requestCode(dto())).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('should_429_when_reissuing_within_cooldown', async () => {
      repo.findOne
        .mockResolvedValueOnce(null) // not blocked
        .mockResolvedValueOnce({
          id: 5,
          status: 'awaiting_code',
          codeSentAt: new Date(),
        });
      accounts.findByUsername.mockResolvedValue(null);

      await expect(service.requestCode(dto())).rejects.toBeInstanceOf(
        HttpException,
      );
      expect(instagram.resolveUserId).not.toHaveBeenCalled();
    });
  });

  describe('createDirect (verification disabled)', () => {
    it('should_create_a_pending_submission_without_verification', async () => {
      repo.findOne.mockResolvedValue(null);
      accounts.findByUsername.mockResolvedValue(null);

      await service.createDirect(dto());

      const saved = repo.save.mock.calls[0][0];
      expect(saved.status).toBe('pending');
      expect(saved.instagramUsername).toBe('ivan');
      expect(instagram.resolveUserId).not.toHaveBeenCalled();
    });

    it('should_409_when_login_already_taken', async () => {
      repo.findOne.mockResolvedValue({ id: 1, status: 'approved' });

      await expect(service.createDirect(dto())).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(repo.save).not.toHaveBeenCalled();
    });
  });

  describe('verify', () => {
    const awaiting = (over: Partial<AccountSubmission> = {}) => ({
      id: 5,
      instagramUsername: 'ivan',
      status: 'awaiting_code' as const,
      verificationCode: 'ABC234',
      codeExpiresAt: new Date(Date.now() + 60_000),
      codeAttempts: 0,
      ...over,
    });

    it('should_move_to_pending_when_bio_contains_the_code', async () => {
      qb.getOne.mockResolvedValue(awaiting());
      // Case-insensitive + surrounded by other text.
      instagram.getProfileBiography.mockResolvedValue('hello abc234 world');

      await service.verify({ instagramUsername: 'ivan' });

      const saved = repo.save.mock.calls[0][0];
      expect(saved.status).toBe('pending');
      expect(saved.verificationCode).toBeNull();
    });

    it('should_increment_attempts_and_400_when_bio_lacks_the_code', async () => {
      qb.getOne.mockResolvedValue(awaiting({ codeAttempts: 1 }));
      instagram.getProfileBiography.mockResolvedValue('just my bio');

      await expect(
        service.verify({ instagramUsername: 'ivan' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repo.save.mock.calls[0][0].codeAttempts).toBe(2);
    });

    it('should_400_when_bio_is_unreadable', async () => {
      qb.getOne.mockResolvedValue(awaiting());
      instagram.getProfileBiography.mockResolvedValue(null);

      await expect(
        service.verify({ instagramUsername: 'ivan' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('should_410_when_code_expired', async () => {
      qb.getOne.mockResolvedValue(
        awaiting({ codeExpiresAt: new Date(Date.now() - 1000) }),
      );

      await expect(
        service.verify({ instagramUsername: 'ivan' }),
      ).rejects.toBeInstanceOf(GoneException);
      expect(instagram.getProfileBiography).not.toHaveBeenCalled();
    });

    it('should_429_after_too_many_checks', async () => {
      qb.getOne.mockResolvedValue(awaiting({ codeAttempts: 10 }));

      await expect(
        service.verify({ instagramUsername: 'ivan' }),
      ).rejects.toBeInstanceOf(HttpException);
    });

    it('should_404_when_no_pending_verification', async () => {
      qb.getOne.mockResolvedValue(null);

      await expect(
        service.verify({ instagramUsername: 'ivan' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('moderation', () => {
    it('should_approve_verified_submission_into_an_account', async () => {
      repo.findOne.mockResolvedValue({
        id: 5,
        instagramUsername: 'ivan',
        fullName: 'Иван Иванов',
        whatsapp: '+996509311322',
        pssiName: 'Маркетинг',
        position: 'SMM',
        pin: '12345678901234',
        birthDate: '1990-06-15',
        telegramUsername: 'ivan_tg',
        status: 'pending',
      });
      accounts.create.mockResolvedValue({ id: 42, username: 'ivan' });

      const account = await service.approve(5);

      expect(accounts.create).toHaveBeenCalledWith({
        username: 'ivan',
        fullName: 'Иван Иванов',
        phone: '+996509311322',
        pssiName: 'Маркетинг',
        position: 'SMM',
        pin: '12345678901234',
        birthDate: '1990-06-15',
        telegramUsername: 'ivan_tg',
      });
      expect(account.id).toBe(42);
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'approved' }),
      );
    });

    it('should_refuse_to_approve_an_unverified_submission', async () => {
      repo.findOne.mockResolvedValue({ id: 5, status: 'awaiting_code' });

      await expect(service.approve(5)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(accounts.create).not.toHaveBeenCalled();
    });

    it('should_throw_when_removing_missing_submission', async () => {
      repo.delete.mockResolvedValue({ affected: 0 });
      await expect(service.remove(99)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
