import {
  BadRequestException,
  ConflictException,
  GoneException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { randomInt } from 'node:crypto';
import { AccountsService } from '../accounts/accounts.service';
import { Account } from '../accounts/entities/account.entity';
import { InstagramService } from '../instagram/instagram.service';
import { CreateSubmissionDto } from './dto/create-submission.dto';
import { VerifySubmissionDto } from './dto/verify-submission.dto';
import { AccountSubmission } from './entities/account-submission.entity';

const CODE_TTL_MS = 5 * 60 * 1000;
const CODE_LENGTH = 6;
// Unambiguous alphabet (no 0/O, 1/I) so the code copies into a bio cleanly, and
// long enough that it cannot coincidentally already be present in a bio.
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_VERIFY_ATTEMPTS = 10;
const REISSUE_COOLDOWN_MS = 30 * 1000;

// @nestjs/common has no TooManyRequestsException in this version.
const tooManyRequests = (message: string): HttpException =>
  new HttpException(message, HttpStatus.TOO_MANY_REQUESTS);

// Statuses that mean "already taken" for a fresh request — a verified or live
// account blocks re-registration; rejected/awaiting_code do not.
const BLOCKING_STATUSES = ['pending', 'approved'] as const;
// Statuses visible to the moderator (everything except the unverified stage).
const MODERATION_STATUSES = ['pending', 'approved', 'rejected'] as const;

function generateCode(): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    code += CODE_ALPHABET[randomInt(0, CODE_ALPHABET.length)];
  }
  return code;
}

@Injectable()
export class SubmissionsService {
  constructor(
    @InjectRepository(AccountSubmission)
    private readonly repo: Repository<AccountSubmission>,
    private readonly instagram: InstagramService,
    private readonly accounts: AccountsService,
  ) {}

  // Step 1: issue a code the applicant must place in their Instagram bio, and
  // park the form data in `awaiting_code`. Confirms the login exists first; the
  // code is returned so the UI can show it.
  async requestCode(
    dto: CreateSubmissionDto,
  ): Promise<{ code: string; instagramUsername: string }> {
    await this.assertInstagramIsFree(dto.instagramUsername);

    const existing = await this.repo.findOne({
      where: {
        instagramUsername: dto.instagramUsername,
        status: 'awaiting_code',
      },
    });
    if (existing && this.withinCooldown(existing)) {
      throw tooManyRequests(
        'A code was just issued — wait before requesting another',
      );
    }

    const userId = await this.instagram.resolveUserId(dto.instagramUsername);
    if (!userId) {
      throw new NotFoundException(
        `Instagram login "${dto.instagramUsername}" was not found`,
      );
    }

    const code = generateCode();
    const now = new Date();
    const submission = existing ?? this.repo.create();
    submission.fullName = dto.fullName;
    submission.whatsapp = dto.whatsapp;
    submission.pssiName = dto.pssiName;
    submission.position = dto.position;
    submission.pin = dto.pin;
    submission.birthDate = dto.birthDate;
    submission.telegramUsername = dto.telegramUsername ?? null;
    submission.instagramUsername = dto.instagramUsername;
    submission.status = 'awaiting_code';
    submission.verificationCode = code;
    submission.codeExpiresAt = new Date(now.getTime() + CODE_TTL_MS);
    submission.codeAttempts = 0;
    submission.codeSentAt = now;
    await this.repo.save(submission);

    return { code, instagramUsername: dto.instagramUsername };
  }

  // Verification disabled: the applicant goes straight into the moderation queue
  // without proving Instagram ownership. Used while the bio-code flow is off.
  async createDirect(dto: CreateSubmissionDto): Promise<void> {
    await this.assertInstagramIsFree(dto.instagramUsername);
    const submission = this.repo.create({
      fullName: dto.fullName,
      whatsapp: dto.whatsapp,
      pssiName: dto.pssiName,
      position: dto.position,
      pin: dto.pin,
      birthDate: dto.birthDate,
      telegramUsername: dto.telegramUsername ?? null,
      instagramUsername: dto.instagramUsername,
      status: 'pending',
    });
    await this.repo.save(submission);
  }

  // Step 2: read the applicant's Instagram bio and confirm it contains the code,
  // proving they control the account. On success, move into the moderation queue.
  async verify(dto: VerifySubmissionDto): Promise<void> {
    const submission = await this.repo
      .createQueryBuilder('s')
      .addSelect('s.verificationCode')
      .where('s.instagramUsername = :username', {
        username: dto.instagramUsername,
      })
      .andWhere('s.status = :status', { status: 'awaiting_code' })
      .getOne();

    if (
      !submission ||
      !submission.verificationCode ||
      !submission.codeExpiresAt
    ) {
      throw new NotFoundException(
        'No pending verification — request a new code',
      );
    }
    if (submission.codeExpiresAt.getTime() < Date.now()) {
      throw new GoneException('The code has expired — request a new one');
    }
    if (submission.codeAttempts >= MAX_VERIFY_ATTEMPTS) {
      throw tooManyRequests('Too many checks — request a new code');
    }

    const biography = await this.instagram.getProfileBiography(
      dto.instagramUsername,
    );
    const found =
      biography != null &&
      biography.toUpperCase().includes(submission.verificationCode);
    if (!found) {
      submission.codeAttempts += 1;
      await this.repo.save(submission);
      throw new BadRequestException(
        'The code was not found in the Instagram bio yet',
      );
    }

    submission.status = 'pending';
    submission.verificationCode = null;
    submission.codeExpiresAt = null;
    await this.repo.save(submission);
  }

  findAll(): Promise<AccountSubmission[]> {
    return this.repo.find({
      where: { status: In([...MODERATION_STATUSES]) },
      order: { createdAt: 'DESC' },
    });
  }

  // Turns a verified submission into a real account. The accounts pipeline owns
  // the duplicate-username check, so its 409 surfaces here unchanged.
  async approve(id: number): Promise<Account> {
    const submission = await this.getOrThrow(id);
    if (submission.status === 'awaiting_code') {
      throw new BadRequestException(`Submission ${id} is not verified yet`);
    }
    if (submission.status === 'approved') {
      throw new ConflictException(`Submission ${id} is already approved`);
    }

    const account = await this.accounts.create({
      username: submission.instagramUsername,
      fullName: submission.fullName,
      phone: submission.whatsapp,
      pssiName: submission.pssiName,
      position: submission.position,
      pin: submission.pin ?? undefined,
      birthDate: submission.birthDate ?? undefined,
      telegramUsername: submission.telegramUsername ?? undefined,
    });

    submission.status = 'approved';
    await this.repo.save(submission);
    return account;
  }

  async reject(id: number): Promise<AccountSubmission> {
    const submission = await this.getOrThrow(id);
    submission.status = 'rejected';
    return this.repo.save(submission);
  }

  async remove(id: number): Promise<void> {
    const result = await this.repo.delete(id);
    if (result.affected === 0) {
      throw new NotFoundException(`Submission ${id} not found`);
    }
  }

  private withinCooldown(submission: AccountSubmission): boolean {
    if (!submission.codeSentAt) return false;
    return Date.now() - submission.codeSentAt.getTime() < REISSUE_COOLDOWN_MS;
  }

  private async getOrThrow(id: number): Promise<AccountSubmission> {
    const submission = await this.repo.findOne({ where: { id } });
    if (!submission) {
      throw new NotFoundException(`Submission ${id} not found`);
    }
    return submission;
  }

  // Rejects a registration whose Instagram login is already a live account or a
  // verified submission. `awaiting_code` rows aren't blocking — they're reused.
  private async assertInstagramIsFree(username: string): Promise<void> {
    const verified = await this.repo.findOne({
      where: {
        instagramUsername: username,
        status: In([...BLOCKING_STATUSES]),
      },
    });
    if (verified) {
      throw new ConflictException(
        `Instagram login "${username}" has already been submitted`,
      );
    }
    const account = await this.accounts.findByUsername(username);
    if (account) {
      throw new ConflictException(
        `Instagram login "${username}" already exists`,
      );
    }
  }
}
