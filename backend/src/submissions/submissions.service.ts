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
import * as bcrypt from 'bcrypt';
import { AccountsService } from '../accounts/accounts.service';
import { Account } from '../accounts/entities/account.entity';
import { InstagramService } from '../instagram/instagram.service';
import {
  TELEGRAM_SENDER,
  type TelegramSender,
} from '../telegram/telegram-sender';
import { birthDateFromPin } from '../common/pin.constants';
import { loginUsernameOf } from '../common/login-username';
import { UsersService } from '../users/users.service';
import { normalizeTelegramPhone } from '../common/phone.constants';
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

// @nestjs/common has no TooManyRequestsException in this version.
const tooManyRequests = (message: string): HttpException =>
  new HttpException(message, HttpStatus.TOO_MANY_REQUESTS);

// Statuses that mean "this person already applied". `awaiting_telegram` counts:
// the request exists and a moderator can act on it, so a re-submission is told
// to sit tight rather than being handed a second row. A rejected applicant may
// apply again; `awaiting_code` rows belong to the disabled bio-code flow and are
// reused rather than blocking.
//
// `approved` is deliberately NOT here. An approved request means "registered"
// only for as long as the account exists — and that is what `findByPin` checks
// first. Once an admin deletes the employee, the approved row is history: keeping
// it blocking would tell them «вы уже зарегистрированы» and send them to log into
// an account that no longer exists.
const ALREADY_APPLIED_STATUSES = ['awaiting_telegram', 'pending'] as const;
// Statuses visible to the moderator. `awaiting_telegram` is included so requests
// from applicants who never finished the bot handshake are reviewable instead of
// silently stranded — the UI marks them, since they cannot be DM'd on approval.
const MODERATION_STATUSES = [
  'awaiting_telegram',
  'pending',
  'approved',
  'rejected',
] as const;

// Machine-readable reasons a registration is refused, so the public form can
// show the right screen instead of one generic error.
export const CONFLICT_ALREADY_SUBMITTED = 'ALREADY_SUBMITTED';
export const CONFLICT_ALREADY_REGISTERED = 'ALREADY_REGISTERED';
export const CONFLICT_INSTAGRAM_TAKEN = 'INSTAGRAM_TAKEN';

const conflict = (code: string, message: string): ConflictException =>
  new ConflictException({
    statusCode: HttpStatus.CONFLICT,
    code,
    message,
  });

// Public app URL and the shared starting password new logins get (see
// UsersService.DEFAULT_PASSWORD). Временный пароль уходит в письмо об одобрении
// только тем, кто подал заявку до того, как пароль стали спрашивать в форме.
const APP_LOGIN_URL = 'https://ssi-dev.com';

// Та же стоимость, что у остальных паролей в системе (UsersService).
const BCRYPT_ROUNDS = 10;
const DEFAULT_LOGIN_PASSWORD = '123456';

// Сообщение об одобрении: ссылка и ПИН. Пароль в переписку не попадает, если
// человек назвал его сам в заявке — он его знает, а сообщение в Telegram живёт
// в истории чата вечно. Старым заявкам (поданным до выбора пароля) по-прежнему
// нужен временный: без него человеку нечем войти.
function buildApprovedMessage(
  pin: string | null,
  passwordChosen: boolean,
): string {
  return [
    '✅ Ваша заявка одобрена! Аккаунт добавлен.',
    '',
    `Вход: ${APP_LOGIN_URL}`,
    ...(pin ? [`ПИН: ${pin}`] : []),
    ...(passwordChosen
      ? ['Пароль: тот, что вы задали при подаче заявки.']
      : [
          `Пароль: ${DEFAULT_LOGIN_PASSWORD}`,
          '',
          'При первом входе система попросит задать новый пароль.',
        ]),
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
    private readonly users: UsersService,
  ) {}

  // Step 1: issue a code the applicant must place in their Instagram bio, and
  // park the form data in `awaiting_code`. Confirms the login exists first; the
  // code is returned so the UI can show it.
  async requestCode(
    dto: CreateSubmissionDto,
  ): Promise<{ code: string; instagramUsername: string }> {
    await this.assertNotAlreadyApplied(dto);

    const existing = await this.repo.findOne({
      where: { pin: dto.pin, status: 'awaiting_code' },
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
    // Validated by `IsPinWithBirthDate`, so the ПИН always yields a date here.
    submission.birthDate = birthDateFromPin(dto.pin);
    submission.telegramUsername = null;
    submission.instagramUsername = dto.instagramUsername;
    submission.status = 'awaiting_code';
    submission.verificationCode = code;
    submission.codeExpiresAt = new Date(now.getTime() + CODE_TTL_MS);
    submission.codeAttempts = 0;
    submission.codeSentAt = now;
    submission.passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    await this.repo.save(submission);

    return { code, instagramUsername: dto.instagramUsername };
  }

  // Public entry point: park the form data in `awaiting_telegram` and hand back a
  // Telegram deep link. The applicant proves control by pressing Start in the bot
  // (see `linkTelegram`), which moves the row into the moderation queue. One row
  // per person: `assertNotAlreadyApplied` turns a repeat submission into the
  // "you already applied" response rather than a second request.
  async createAndAwaitTelegram(
    dto: CreateSubmissionDto,
  ): Promise<{ token: string; telegramLink: string }> {
    await this.assertNotAlreadyApplied(dto);

    const token = randomBytes(DEEP_LINK_TOKEN_BYTES).toString('hex');
    const submission = this.repo.create();
    submission.fullName = dto.fullName;
    submission.whatsapp = dto.whatsapp;
    submission.pssiName = dto.pssiName;
    submission.position = dto.position;
    submission.pin = dto.pin;
    // Validated by `IsPinWithBirthDate`, so the ПИН always yields a date here.
    submission.birthDate = birthDateFromPin(dto.pin);
    submission.telegramUsername = null;
    submission.telegramChatId = null;
    submission.instagramUsername = dto.instagramUsername;
    submission.status = 'awaiting_telegram';
    submission.telegramDeepLinkToken = token;
    // Хэш считается здесь, а не при одобрении: открытый пароль не должен
    // пережить даже возврат этого метода.
    submission.passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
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

    // Пароль, выбранный при подаче, — на свежезаведённый логин. Читается
    // отдельным запросом: колонка `select: false`, и `getOrThrow` её не отдаёт.
    // Ключ логина берётся у созданного аккаунта, а не у заявки: `create` уже
    // мог перенести человека на Telegram-хэндл, и заявочный Instagram-логин
    // указывал бы на несуществующего пользователя.
    const passwordHash = await this.chosenPasswordHash(submission.id);
    if (passwordHash) {
      await this.users.applyChosenPassword(
        loginUsernameOf(account),
        passwordHash,
      );
    }

    submission.status = 'approved';
    await this.repo.save(submission);

    // Notify the applicant on Telegram with their PIN. Best effort: a send
    // failure (or no bot token) never blocks the approval.
    if (submission.telegramChatId && this.telegram.isConfigured()) {
      await this.telegram.sendReminders([
        {
          chatId: submission.telegramChatId,
          text: buildApprovedMessage(submission.pin, passwordHash !== null),
        },
      ]);
    }

    return account;
  }

  async reject(id: number): Promise<AccountSubmission> {
    const submission = await this.getOrThrow(id);
    submission.status = 'rejected';
    // Отклонённой заявке пароль больше не пригодится: одобрить её нельзя, а
    // хэш чужого действующего пароля незачем хранить годами в отказном ряду.
    submission.passwordHash = null;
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

  /**
   * Хэш пароля, выбранного при подаче заявки, — или null, если его нет.
   *
   * Отдельным запросом, потому что колонка помечена `select: false`: обычные
   * чтения заявки (список, карточка админа, ответ API) её не тянут, и это
   * умышленно — хэш нужен ровно в одном месте, при одобрении.
   */
  private async chosenPasswordHash(id: number): Promise<string | null> {
    const row = await this.repo
      .createQueryBuilder('submission')
      .addSelect('submission.passwordHash')
      .where('submission.id = :id', { id })
      .getOne();
    return row?.passwordHash ?? null;
  }

  private async getOrThrow(id: number): Promise<AccountSubmission> {
    const submission = await this.repo.findOne({ where: { id } });
    if (!submission) {
      throw new NotFoundException(`Submission ${id} not found`);
    }
    return submission;
  }

  // Refuses a repeat registration. A person is identified by their PIN — the
  // personnel record — not by their Instagram login: the same employee may come
  // back with a different login, and this app is the chief's staff panel, so the
  // human is the identity. The Instagram login is still checked against live
  // accounts, because `account.username` is unique and approval would otherwise
  // fail later with nothing the applicant could have done about it.
  private async assertNotAlreadyApplied(
    dto: CreateSubmissionDto,
  ): Promise<void> {
    const account = await this.accounts.findByPin(dto.pin);
    if (account) {
      throw conflict(
        CONFLICT_ALREADY_REGISTERED,
        `PIN ${dto.pin} already belongs to an account`,
      );
    }

    const submission = await this.repo.findOne({
      where: { pin: dto.pin, status: In([...ALREADY_APPLIED_STATUSES]) },
    });
    if (submission) {
      throw conflict(
        CONFLICT_ALREADY_SUBMITTED,
        `PIN ${dto.pin} has already been submitted`,
      );
    }

    const byLogin = await this.accounts.findByUsername(dto.instagramUsername);
    if (byLogin) {
      throw conflict(
        CONFLICT_INSTAGRAM_TAKEN,
        `Instagram login "${dto.instagramUsername}" already exists`,
      );
    }
  }
}
