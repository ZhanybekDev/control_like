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
import { In, Not, Repository } from 'typeorm';
import { randomInt } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import {
  decryptAccountPassword,
  encryptAccountPassword,
} from '../common/account-password';
import { AccountsService } from '../accounts/accounts.service';
import { Account } from '../accounts/entities/account.entity';
import { InstagramService } from '../instagram/instagram.service';
import {
  TELEGRAM_SENDER,
  type TelegramSender,
} from '../telegram/telegram-sender';
import { loginUsernameOf } from '../common/login-username';
import { BCRYPT_ROUNDS } from '../common/password-hash.constants';
import { UsersService } from '../users/users.service';
import {
  KYRGYZSTAN_PHONE_REGEX,
  formatKgPhone,
  normalizeTelegramPhone,
} from '../common/phone.constants';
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
// only for as long as the account exists — and that is what `hasActiveWithPhone`
// checks first. Once an admin deletes the employee, the approved row is history: keeping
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

const DEFAULT_LOGIN_PASSWORD = '123456';

// Сообщение об одобрении: ссылка и номер, по которому входить. Пароль в
// переписку не попадает, если человек назвал его сам в заявке — он его знает, а
// сообщение в Telegram живёт в истории чата вечно. Старым заявкам (поданным до
// выбора пароля) по-прежнему нужен временный: без него человеку нечем войти.
function buildApprovedMessage(phone: string, passwordChosen: boolean): string {
  return [
    '✅ Ваша заявка одобрена! Аккаунт добавлен.',
    '',
    `Вход: ${APP_LOGIN_URL}`,
    `Вход по номеру: ${formatKgPhone(phone)}`,
    ...(passwordChosen
      ? ['Пароль: тот, что вы задали при подаче заявки.']
      : [
          `Пароль: ${DEFAULT_LOGIN_PASSWORD}`,
          '',
          'При первом входе система попросит задать новый пароль.',
        ]),
  ].join('\n');
}

/**
 * Чем кончилось подтверждение заявки контактом в Telegram.
 *
 * `foreign_phone` — номер из контакта не кыргызский. Он стал бы телефоном
 * карточки, то есть ключом входа, а в маску входа вводится только
 * `+996XXXXXXXXX`: одобренный человек не смог бы войти вовсе. Заявка остаётся
 * ждать подтверждения с подходящего номера.
 *
 * `phone_taken` — номер из контакта уже у действующего сотрудника. Одобрение
 * всё равно упало бы на нём (`PhoneTakenException`): номер — ключ входа, и
 * двойник запер бы обоих. Человек узнаёт об этом сразу, а не после «✅ Заявка
 * подтверждена» и молчаливого отказа модератора; заявка остаётся ждать.
 *
 * `already_submitted` — с номером из контакта уже лежит другая незавершённая
 * заявка. Подтверждение подменяет введённый в форме номер номером из Telegram,
 * и без этой проверки у модератора оказались бы две заявки на один ключ входа
 * (одобрение второй упало бы на `PhoneTakenException`). Эта заявка остаётся
 * ждать, как и при других отказах.
 */
export type TelegramLinkResult =
  | { outcome: 'linked'; submission: AccountSubmission }
  | { outcome: 'unknown_token' }
  | { outcome: 'foreign_phone' }
  | { outcome: 'phone_taken' }
  | { outcome: 'already_submitted' };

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

    // Переиспользуемая строка ищется по номеру: им заявитель и опознаётся, и
    // на нём же держится кулдаун повторной выдачи кода.
    const existing = await this.repo.findOne({
      where: { whatsapp: dto.whatsapp, status: 'awaiting_code' },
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
    submission.birthDate = dto.birthDate;
    submission.telegramUsername = null;
    submission.instagramUsername = dto.instagramUsername;
    submission.status = 'awaiting_code';
    submission.verificationCode = code;
    submission.codeExpiresAt = new Date(now.getTime() + CODE_TTL_MS);
    submission.codeAttempts = 0;
    submission.codeSentAt = now;
    submission.passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    submission.passwordCipher = encryptAccountPassword(dto.password);
    await this.repo.save(submission);

    return { code, instagramUsername: dto.instagramUsername };
  }

  async create(dto: CreateSubmissionDto): Promise<{ status: 'pending' }> {
    await this.assertNotAlreadyApplied(dto);
    const submission = this.repo.create({
      fullName: dto.fullName,
      whatsapp: dto.whatsapp,
      pssiName: dto.pssiName,
      position: dto.position,
      birthDate: dto.birthDate,
      telegramUsername: null,
      telegramChatId: null,
      telegramDeepLinkToken: null,
      instagramUsername: dto.instagramUsername,
      status: 'pending',
      passwordHash: await bcrypt.hash(dto.password, BCRYPT_ROUNDS),
      passwordCipher: encryptAccountPassword(dto.password),
    });
    await this.repo.save(submission);
    return { status: 'pending' };
  }

  async revealPassword(id: number): Promise<{ password: string | null }> {
    const submission = await this.repo
      .createQueryBuilder('submission')
      .addSelect('submission.passwordCipher')
      .where('submission.id = :id', { id })
      .getOne();
    if (!submission) throw new NotFoundException('Заявка не найдена');
    return {
      password: submission.passwordCipher
        ? decryptAccountPassword(submission.passwordCipher)
        : null,
    };
  }

  // Called by the Telegram bot when an applicant presses Start on the deep link.
  // Captures their Telegram identity and moves the row into the moderation queue.
  // `unknown_token` when the token matches no `awaiting_telegram` row (unknown
  // token, or a replay after the row was already linked — the status filter
  // excludes it), so the bot can reply gracefully rather than erroring.
  async linkTelegram(
    token: string,
    chatId: number,
    phone: string,
  ): Promise<TelegramLinkResult> {
    const submission = await this.repo.findOne({
      where: {
        telegramDeepLinkToken: token,
        status: 'awaiting_telegram',
      },
    });
    if (!submission) {
      return { outcome: 'unknown_token' };
    }
    // The applicant confirms by sharing their real Telegram phone number, which
    // becomes the account's phone — the key they will log in with. The Telegram
    // @username is deliberately NOT captured — a username is optional in
    // Telegram, the phone always is not.
    const whatsapp = normalizeTelegramPhone(phone);
    if (!KYRGYZSTAN_PHONE_REGEX.test(whatsapp)) {
      return { outcome: 'foreign_phone' };
    }
    if (await this.accounts.hasActiveWithPhone(whatsapp)) {
      return { outcome: 'phone_taken' };
    }
    const anotherInFlight = await this.repo.exists({
      where: {
        id: Not(submission.id),
        whatsapp,
        status: In([...ALREADY_APPLIED_STATUSES]),
      },
    });
    if (anotherInFlight) {
      return { outcome: 'already_submitted' };
    }
    submission.telegramChatId = String(chatId);
    submission.whatsapp = whatsapp;
    submission.telegramUsername = null;
    submission.status = 'pending';
    // Token is deliberately kept (not nulled): the frontend polls status by it,
    // and the `status = awaiting_telegram` filter above already blocks replay.
    return { outcome: 'linked', submission: await this.repo.save(submission) };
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

    // Новые заявки Telegram-хэндл не несут (`linkTelegram` пишет `null`), но
    // старые строки могли — поэтому он идёт в `create`, где ключ логина с ним
    // проверяется до любой записи. Перевыдача отключённого логина запрещена:
    // заявка публична, Instagram-логин в ней не подтверждён владением, а
    // оживший логин удалённого сотрудника отдал бы заявителю его задачи, чаты
    // и push-подписки (`CreateAccountOptions`).
    const created = await this.accounts.create(
      {
        username: submission.instagramUsername,
        fullName: submission.fullName,
        phone: submission.whatsapp,
        pssiName: submission.pssiName,
        position: submission.position,
        birthDate: submission.birthDate ?? undefined,
        telegramUsername: submission.telegramUsername ?? undefined,
      },
      undefined,
      { allowDisabledLogin: false },
    );

    // Чат, пойманный в хендшейке, — на только что заведённую карточку, без
    // повторного поиска по Instagram-логину: так напоминания доходят без второй
    // регистрации в боте. Переносится только chat id: хэндл уже на карточке,
    // ключ логина не меняется, и отказ после `create` невозможен.
    const account = submission.telegramChatId
      ? await this.accounts.linkTelegramChatToAccount(
          created,
          submission.telegramChatId,
        )
      : created;

    // Пароль, выбранный при подаче, — на свежезаведённый логин. Читается
    // отдельным запросом: колонка `select: false`, и `getOrThrow` её не отдаёт.
    // Ключ логина берётся у карточки, а не у заявки: `create` мог перенести
    // человека на Telegram-хэндл, и заявочный Instagram-логин указывал бы на
    // несуществующего пользователя.
    const passwordHash = await this.chosenPasswordHash(submission.id);
    if (passwordHash) {
      await this.users.applyChosenPassword(
        loginUsernameOf(account),
        passwordHash,
        await this.chosenPasswordCipher(submission.id),
      );
    }

    submission.status = 'approved';
    await this.repo.save(submission);

    // Notify the applicant on Telegram with the number they log in by. Best
    // effort: a send failure (or no bot token) never blocks the approval.
    if (submission.telegramChatId && this.telegram.isConfigured()) {
      await this.telegram.sendReminders([
        {
          chatId: submission.telegramChatId,
          text: buildApprovedMessage(
            submission.whatsapp,
            passwordHash !== null,
          ),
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
    submission.passwordCipher = null;
    return this.repo.save(submission);
  }

  async remove(id: number): Promise<void> {
    const result = await this.repo.delete(id);
    if (result.affected === 0) {
      throw new NotFoundException(`Submission ${id} not found`);
    }
  }

  private async chosenPasswordCipher(id: number): Promise<string | null> {
    const row = await this.repo
      .createQueryBuilder('submission')
      .addSelect('submission.passwordCipher')
      .where('submission.id = :id', { id })
      .getOne();
    return row?.passwordCipher ?? null;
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

  // Refuses a repeat registration. A person is identified by their phone number
  // — the key they log in with — not by their Instagram login: the same employee
  // may come back with a different login, and this app is the chief's staff
  // panel, so the human is the identity. The Instagram login is still checked
  // against live accounts, because `account.username` is unique and approval
  // would otherwise fail later with nothing the applicant could have done about
  // it.
  //
  // Незавершённая заявка ищется и по номеру, и по Instagram-логину. Номер в
  // заявке — тот, что в ней сейчас лежит, а подтверждение контактом в Telegram
  // (`linkTelegram`) заменяет введённый в форме номер номером из Telegram. Без
  // второго условия тот же человек со своим прежним номером подал бы заявку
  // повторно. Чужого честного заявителя логин не задевает: он уникален у
  // карточки, и вторая заявка на него всё равно не прошла бы одобрение.
  private async assertNotAlreadyApplied(
    dto: CreateSubmissionDto,
  ): Promise<void> {
    if (await this.accounts.hasActiveWithPhone(dto.whatsapp)) {
      throw conflict(
        CONFLICT_ALREADY_REGISTERED,
        `Phone ${dto.whatsapp} already belongs to an active account`,
      );
    }

    const inFlight = In([...ALREADY_APPLIED_STATUSES]);
    const submission = await this.repo.findOne({
      where: [
        { whatsapp: dto.whatsapp, status: inFlight },
        { instagramUsername: dto.instagramUsername, status: inFlight },
      ],
    });
    if (submission) {
      throw conflict(
        CONFLICT_ALREADY_SUBMITTED,
        `Phone ${dto.whatsapp} or Instagram login "${dto.instagramUsername}" has already been submitted`,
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
