import {
  BadRequestException,
  ConflictException,
  GoneException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { In, Repository } from 'typeorm';
import { randomBytes, randomInt } from 'node:crypto';
import { AccountsService } from '../accounts/accounts.service';
import { Account } from '../accounts/entities/account.entity';
import { InstagramService } from '../instagram/instagram.service';
import {
  TELEGRAM_SENDER,
  type TelegramSender,
} from '../telegram/telegram-sender';
import { CreateSubmissionDto } from './dto/create-submission.dto';
import { VerifySubmissionDto } from './dto/verify-submission.dto';
import {
  AccountSubmission,
  SubmissionStatus,
} from './entities/account-submission.entity';

const CODE_TTL_MS = 5 * 60 * 1000;
const CODE_LENGTH = 6;
// Unambiguous alphabet (no 0/O, 1/I) so the code copies into a bio cleanly, and
// long enough that it cannot coincidentally already be present in a bio.
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_VERIFY_ATTEMPTS = 10;
const REISSUE_COOLDOWN_MS = 30 * 1000;
// 24 random bytes → 48 hex chars, well within Telegram's 64-char start-payload
// limit and its allowed charset.
const DEEP_LINK_TOKEN_BYTES = 24;

// Telegram's shared contact number may arrive without a leading "+"; canonicalise
// it to the "+996XXXXXXXXX" form the rest of the app stores.
function normalizeTelegramPhone(raw: string): string {
  const cleaned = raw.replace(/[\s()-]/g, '');
  return cleaned.startsWith('+') ? cleaned : `+${cleaned}`;
}

// @nestjs/common has no TooManyRequestsException in this version.
const tooManyRequests = (message: string): HttpException =>
  new HttpException(message, HttpStatus.TOO_MANY_REQUESTS);

// Statuses that mean "already taken" for a fresh request — a verified or live
// account blocks re-registration; rejected/awaiting_code do not.
const BLOCKING_STATUSES = ['pending', 'approved'] as const;
// Statuses visible to the moderator (everything except the unverified stage).
const MODERATION_STATUSES = ['pending', 'approved', 'rejected'] as const;

// Public app URL and the shared starting password new logins get (see
// UsersService.DEFAULT_PASSWORD) — included in the approval DM so the applicant
// can log in and is prompted to change it.
const APP_LOGIN_URL = 'https://ssi-dev.com';
const DEFAULT_LOGIN_PASSWORD = '123456';

// DM sent to the applicant when an admin approves their request: the login link,
// their PIN and the temporary password.
function buildApprovedMessage(pin: string | null): string {
  return [
    '✅ Ваша заявка одобрена! Аккаунт добавлен.',
    '',
    `Вход: ${APP_LOGIN_URL}`,
    ...(pin ? [`ПИН: ${pin}`] : []),
    `Пароль: ${DEFAULT_LOGIN_PASSWORD}`,
    '',
    'При первом входе система попросит задать новый пароль.',
  ].join('\n');
}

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
    private readonly config: ConfigService,
    @Inject(TELEGRAM_SENDER)
    private readonly telegram: TelegramSender,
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
    submission.telegramUsername = null;
    submission.instagramUsername = dto.instagramUsername;
    submission.status = 'awaiting_code';
    submission.verificationCode = code;
    submission.codeExpiresAt = new Date(now.getTime() + CODE_TTL_MS);
    submission.codeAttempts = 0;
    submission.codeSentAt = now;
    await this.repo.save(submission);

    return { code, instagramUsername: dto.instagramUsername };
  }

  // Public entry point: park the form data in `awaiting_telegram` and hand back a
  // Telegram deep link. The applicant proves control by pressing Start in the bot
  // (see `linkTelegram`), which moves the row into the moderation queue. Reuses an
  // existing `awaiting_telegram` row for the same Instagram with a fresh token, so
  // a re-submission doesn't pile up duplicate rows.
  async createAndAwaitTelegram(
    dto: CreateSubmissionDto,
  ): Promise<{ token: string; telegramLink: string }> {
    await this.assertInstagramIsFree(dto.instagramUsername);

    const existing = await this.repo.findOne({
      where: {
        instagramUsername: dto.instagramUsername,
        status: 'awaiting_telegram',
      },
    });

    const token = randomBytes(DEEP_LINK_TOKEN_BYTES).toString('hex');
    const submission = existing ?? this.repo.create();
    submission.fullName = dto.fullName;
    submission.whatsapp = dto.whatsapp;
    submission.pssiName = dto.pssiName;
    submission.position = dto.position;
    submission.pin = dto.pin;
    submission.birthDate = dto.birthDate;
    submission.telegramUsername = null;
    submission.telegramChatId = null;
    submission.instagramUsername = dto.instagramUsername;
    submission.status = 'awaiting_telegram';
    submission.telegramDeepLinkToken = token;
    await this.repo.save(submission);

    return { token, telegramLink: this.buildTelegramLink(token) };
  }

  // Called by the Telegram bot when an applicant presses Start on the deep link.
  // Captures their Telegram identity and moves the row into the moderation queue.
  // Returns null when the token matches no `awaiting_telegram` row (unknown token,
  // or a replay after the row was already linked — the status filter excludes it),
  // so the bot can reply gracefully rather than erroring.
  async linkTelegram(
    token: string,
    chatId: number,
    phone: string,
  ): Promise<AccountSubmission | null> {
    const submission = await this.repo.findOne({
      where: {
        telegramDeepLinkToken: token,
        status: 'awaiting_telegram',
      },
    });
    if (!submission) {
      return null;
    }
    submission.telegramChatId = String(chatId);
    // The applicant confirms by sharing their real Telegram phone number, which
    // becomes the account's contact. The Telegram @username is deliberately NOT
    // captured — a username is optional in Telegram, the phone always is not.
    submission.whatsapp = normalizeTelegramPhone(phone);
    submission.telegramUsername = null;
    submission.status = 'pending';
    // Token is deliberately kept (not nulled): the frontend polls status by it,
    // and the `status = awaiting_telegram` filter above already blocks replay.
    return this.repo.save(submission);
  }

  // Public: lets the applicant's browser poll for handshake completion. Keyed by
  // the unguessable token; reveals only the status.
  async getStatusByToken(token: string): Promise<{ status: SubmissionStatus }> {
    const submission = await this.repo.findOne({
      where: { telegramDeepLinkToken: token },
    });
    if (!submission) {
      throw new NotFoundException('Unknown submission token');
    }
    return { status: submission.status };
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

    // Carry the chat id captured during the Telegram handshake onto the account so
    // post reminders reach the applicant without a second bot registration.
    if (submission.telegramChatId) {
      await this.accounts.linkTelegramChatByUsername(
        submission.instagramUsername,
        submission.telegramChatId,
        submission.telegramUsername ?? undefined,
      );
    }

    submission.status = 'approved';
    await this.repo.save(submission);

    // Notify the applicant on Telegram with their PIN + temporary password. Best
    // effort: a send failure (or no bot token) never blocks the approval.
    if (submission.telegramChatId && this.telegram.isConfigured()) {
      await this.telegram.sendReminders([
        {
          chatId: submission.telegramChatId,
          text: buildApprovedMessage(submission.pin),
        },
      ]);
    }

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

  // Builds the `https://t.me/<bot>?start=<token>` deep link. Fails loudly when the
  // bot username is not configured rather than emitting a broken `t.me/undefined`
  // link (NO FALLBACKS).
  private buildTelegramLink(token: string): string {
    const botUsername = this.config
      .get<string>('TELEGRAM_BOT_USERNAME')
      ?.trim();
    if (!botUsername) {
      throw new Error('TELEGRAM_BOT_USERNAME is not configured');
    }
    return `https://t.me/${botUsername}?start=${token}`;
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
