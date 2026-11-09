import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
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
import { LoginTakenException } from '../accounts/login-taken.exception';
import { InstagramService } from '../instagram/instagram.service';
import { TELEGRAM_SENDER } from '../telegram/telegram-sender';
import { CreateSubmissionDto } from './dto/create-submission.dto';
import { UsersService } from '../users/users.service';
import * as bcrypt from 'bcrypt';
import {
  decryptAccountPassword,
  encryptAccountPassword,
} from '../common/account-password';

const dto = (over: Partial<CreateSubmissionDto> = {}): CreateSubmissionDto => ({
  fullName: 'Иван Иванов',
  whatsapp: '+996509311322',
  pssiName: 'Маркетинг',
  position: 'SMM',
  birthDate: '1990-06-15',
  password: 'ivanpass1',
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
    exists: jest.fn(),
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
  const accounts = {
    create: jest.fn(),
    findByUsername: jest.fn(),
    hasActiveWithPhone: jest.fn(),
    linkTelegramChatToAccount: jest.fn(),
  };
  const config = { get: jest.fn().mockReturnValue('test_bot') };
  const users = { applyChosenPassword: jest.fn() };
  const telegram = {
    isConfigured: jest.fn().mockReturnValue(true),
    sendReminders: jest.fn().mockResolvedValue({ sent: 1, failed: 0 }),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    // Default: nobody has applied before — the "already applied" tests opt in.
    accounts.hasActiveWithPhone.mockResolvedValue(false);
    accounts.findByUsername.mockResolvedValue(null);
    // По умолчанию привязка отдаёт ту же карточку, что ей передали; тест на
    // итог привязки подменяет ответ сам.
    accounts.linkTelegramChatToAccount.mockImplementation((account: unknown) =>
      Promise.resolve(account),
    );
    repo.exists.mockResolvedValue(false);
    config.get.mockReturnValue('test_bot');
    telegram.isConfigured.mockReturnValue(true);
    qb.addSelect.mockReturnThis();
    qb.where.mockReturnThis();
    qb.andWhere.mockReturnThis();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SubmissionsService,
        { provide: getRepositoryToken(AccountSubmission), useValue: repo },
        { provide: InstagramService, useValue: instagram },
        { provide: AccountsService, useValue: accounts },
        { provide: ConfigService, useValue: config },
        { provide: TELEGRAM_SENDER, useValue: telegram },
        { provide: UsersService, useValue: users },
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

    it('should_409_when_the_phone_already_has_a_submission', async () => {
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
      // Переиспользуемая строка ищется по номеру — на нём держится кулдаун.
      expect(repo.findOne).toHaveBeenLastCalledWith({
        where: { whatsapp: '+996509311322', status: 'awaiting_code' },
      });
    });

    it('should_reuse_the_awaiting_code_row_of_the_same_phone', async () => {
      const existing = {
        id: 5,
        status: 'awaiting_code',
        codeSentAt: new Date(Date.now() - 60_000),
      } as AccountSubmission;
      repo.findOne
        .mockResolvedValueOnce(null) // not blocked
        .mockResolvedValueOnce(existing);
      instagram.resolveUserId.mockResolvedValue('999');

      await service.requestCode(dto());

      const saved = repo.save.mock.calls[0][0];
      expect(saved).toBe(existing);
      expect(saved.birthDate).toBe('1990-06-15');
    });
  });

  describe('create', () => {
    it('should_submit_directly_for_moderation_without_telegram', async () => {
      // 1st findOne: blocking check (none), 2nd: existing awaiting_telegram (none).
      repo.findOne.mockResolvedValue(null);
      accounts.findByUsername.mockResolvedValue(null);

      const result = await service.create(dto());

      const saved = repo.save.mock.calls[0][0];
      expect(saved.status).toBe('pending');
      expect(saved.instagramUsername).toBe('ivan');
      expect(saved.telegramUsername).toBeNull();
      expect(saved.telegramDeepLinkToken).toBeNull();
      expect(result).toEqual({ status: 'pending' });
      expect(instagram.resolveUserId).not.toHaveBeenCalled();
    });

    it('should_store_the_birth_date_from_the_form', async () => {
      repo.findOne.mockResolvedValue(null);
      accounts.findByUsername.mockResolvedValue(null);

      await service.create(dto());

      expect(repo.save.mock.calls[0][0].birthDate).toBe('1990-06-15');
      expect(repo.save.mock.calls[0][0]).not.toHaveProperty('pin');
    });

    it('should_409_already_submitted_when_the_phone_never_confirmed_telegram', async () => {
      repo.findOne.mockResolvedValue({ id: 7, status: 'awaiting_telegram' });

      // An unconfirmed request is still a request: the applicant is told to wait
      // rather than being handed a second row.
      await expect(service.create(dto())).rejects.toMatchObject({
        response: { code: 'ALREADY_SUBMITTED' },
      });
      expect(repo.save).not.toHaveBeenCalled();
      const [options] = repo.findOne.mock.calls[0] as [
        { where: { whatsapp?: string }[] },
      ];
      expect(options.where[0].whatsapp).toBe('+996509311322');
    });

    // Подтверждение контактом в Telegram заменяет введённый номер номером из
    // Telegram. Незавершённая заявка того же человека ищется и по его
    // Instagram-логину — иначе с прежним номером он подал бы её повторно.
    it('should_look_for_an_unfinished_request_by_phone_or_instagram_login', async () => {
      repo.findOne.mockResolvedValue(null);

      await service.create(dto());

      const [options] = repo.findOne.mock.calls[0] as [
        {
          where: {
            whatsapp?: string;
            instagramUsername?: string;
            status: { _value: string[] };
          }[];
        },
      ];
      expect(options.where).toHaveLength(2);
      expect(options.where[0].whatsapp).toBe('+996509311322');
      expect(options.where[1].instagramUsername).toBe('ivan');
      for (const branch of options.where) {
        expect(branch.status._value).toEqual(['awaiting_telegram', 'pending']);
      }
    });

    it('should_409_already_registered_when_an_active_employee_has_the_phone', async () => {
      accounts.hasActiveWithPhone.mockResolvedValue(true);

      await expect(service.create(dto())).rejects.toMatchObject({
        response: { code: 'ALREADY_REGISTERED' },
      });
      expect(accounts.hasActiveWithPhone).toHaveBeenCalledWith('+996509311322');
      // Identity is the person, so the Instagram login is never consulted.
      expect(accounts.findByUsername).not.toHaveBeenCalled();
      expect(repo.save).not.toHaveBeenCalled();
    });

    // Одобренная заявка = регистрация ровно пока жив аккаунт. Админ удалил
    // сотрудника — значит человек не зарегистрирован и подаёт заявку заново;
    // иначе ему говорили бы «войдите» в несуществующий аккаунт.
    it('should_let_a_deleted_employee_apply_again', async () => {
      accounts.hasActiveWithPhone.mockResolvedValue(false); // аккаунта больше нет
      repo.findOne.mockResolvedValue(null); // старая approved-строка не блокирует

      const result = await service.create(dto());

      expect(repo.save.mock.calls[0][0].status).toBe('pending');
      expect(result).toEqual({ status: 'pending' });
      // Блокирующий запрос спрашивает только незавершённые статусы.
      const [options] = repo.findOne.mock.calls[0] as [
        { where: { status: { _value: string[] } }[] },
      ];
      for (const branch of options.where) {
        expect(branch.status._value).toEqual(['awaiting_telegram', 'pending']);
      }
    });

    it('should_409_instagram_taken_when_the_login_belongs_to_someone_else', async () => {
      repo.findOne.mockResolvedValue(null);
      accounts.findByUsername.mockResolvedValue({ id: 9, username: 'ivan' });

      await expect(service.create(dto())).rejects.toMatchObject({
        response: { code: 'INSTAGRAM_TAKEN' },
      });
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('should_let_a_rejected_applicant_submit_again', async () => {
      // `rejected` is not an "already applied" status — the person may reapply.
      repo.findOne.mockResolvedValue(null);

      const result = await service.create(dto());

      expect(repo.save.mock.calls[0][0].status).toBe('pending');
      expect(result).toEqual({ status: 'pending' });
    });

    it('should_accept_registration_when_bot_is_not_configured', async () => {
      repo.findOne.mockResolvedValue(null);
      accounts.findByUsername.mockResolvedValue(null);
      config.get.mockReturnValue(undefined);

      await expect(service.create(dto())).resolves.toEqual({
        status: 'pending',
      });
    });
  });

  // Пароль выбирается в самой заявке, чтобы регистрация заканчивалась в одну
  // сессию: раньше человек получал временный пароль в чат и менял его мастером.
  describe('пароль из заявки', () => {
    it('should_store_a_hash_and_never_the_typed_password', async () => {
      repo.findOne.mockResolvedValue(null);

      await service.create(dto({ password: 'ivanpass1' }));

      const [saved] = repo.save.mock.calls[0];
      expect(saved.passwordHash).toEqual(expect.stringMatching(/^\$2[aby]\$/));
      expect(JSON.stringify(saved)).not.toContain('ivanpass1');
    });

    it('should_store_a_hash_that_verifies_against_the_typed_password', async () => {
      repo.findOne.mockResolvedValue(null);

      await service.create(dto({ password: 'ivanpass1' }));

      const [saved] = repo.save.mock.calls[0];
      await expect(
        bcrypt.compare('ivanpass1', saved.passwordHash as string),
      ).resolves.toBe(true);
    });
  });

  describe('revealPassword', () => {
    it('returns the password only from an explicitly selected encrypted column', async () => {
      qb.getOne.mockResolvedValueOnce({
        passwordCipher: encryptAccountPassword('my-password'),
      });
      await expect(service.revealPassword(4)).resolves.toEqual({
        password: 'my-password',
      });
      expect(qb.addSelect).toHaveBeenCalledWith('submission.passwordCipher');
    });

    it('stores a recoverable encrypted copy alongside the login hash', async () => {
      repo.findOne.mockResolvedValue(null);
      await service.create(dto());
      const saved = repo.save.mock.calls[0][0];
      expect(decryptAccountPassword(saved.passwordCipher!)).toBe(
        dto().password,
      );
      expect(JSON.stringify(saved)).not.toContain(dto().password);
    });
  });

  describe('linkTelegram', () => {
    it('should_save_the_shared_phone_and_move_to_pending', async () => {
      const row = {
        id: 3,
        status: 'awaiting_telegram',
        telegramDeepLinkToken: 'tok',
      } as AccountSubmission;
      repo.findOne.mockResolvedValue(row);

      const result = await service.linkTelegram('tok', 42, '996509311322');

      const saved = repo.save.mock.calls[0][0];
      expect(saved.status).toBe('pending');
      expect(saved.telegramChatId).toBe('42');
      // The shared phone becomes the contact; a missing "+" is added.
      expect(saved.whatsapp).toBe('+996509311322');
      // The Telegram @username is deliberately NOT captured.
      expect(saved.telegramUsername).toBeNull();
      // Token kept for the frontend poll; status gate blocks replay.
      expect(saved.telegramDeepLinkToken).toBe('tok');
      expect(result).toEqual({ outcome: 'linked', submission: saved });
    });

    it('should_canonicalise_a_spaced_plus_prefixed_number', async () => {
      repo.findOne.mockResolvedValue({
        id: 3,
        status: 'awaiting_telegram',
        telegramDeepLinkToken: 'tok',
      });

      await service.linkTelegram('tok', 42, '+996 509 311 322');

      expect(repo.save.mock.calls[0][0].whatsapp).toBe('+996509311322');
    });

    it('should_report_an_unknown_or_already_linked_token', async () => {
      repo.findOne.mockResolvedValue(null);

      const result = await service.linkTelegram('nope', 42, '996509311322');

      expect(result).toEqual({ outcome: 'unknown_token' });
      expect(repo.save).not.toHaveBeenCalled();
    });

    // Номер из контакта станет ключом входа, а в маску входа вводится только
    // +996: с иностранным номером одобренный человек не вошёл бы вовсе.
    it('should_keep_the_request_waiting_when_the_phone_is_not_kyrgyz', async () => {
      const row = {
        id: 3,
        status: 'awaiting_telegram',
        telegramDeepLinkToken: 'tok',
        whatsapp: '+996509311322',
      } as AccountSubmission;
      repo.findOne.mockResolvedValue(row);

      const result = await service.linkTelegram('tok', 42, '79161234567');

      expect(result).toEqual({ outcome: 'foreign_phone' });
      expect(repo.save).not.toHaveBeenCalled();
      expect(row.status).toBe('awaiting_telegram');
      expect(row.whatsapp).toBe('+996509311322');
    });

    // Одобрение упало бы на этом номере 409 PHONE_TAKEN — человек должен узнать
    // сразу, а не получить «✅ Заявка подтверждена».
    it('should_refuse_a_phone_of_an_active_employee', async () => {
      const row = {
        id: 3,
        status: 'awaiting_telegram',
        telegramDeepLinkToken: 'tok',
        whatsapp: '+996700111222',
      } as AccountSubmission;
      repo.findOne.mockResolvedValue(row);
      accounts.hasActiveWithPhone.mockResolvedValue(true);

      const result = await service.linkTelegram('tok', 42, '996509311322');

      expect(result).toEqual({ outcome: 'phone_taken' });
      expect(accounts.hasActiveWithPhone).toHaveBeenCalledWith('+996509311322');
      expect(repo.save).not.toHaveBeenCalled();
      expect(row.status).toBe('awaiting_telegram');
      expect(row.whatsapp).toBe('+996700111222');
      expect(row.telegramChatId).toBeUndefined();
    });

    // Номер из контакта уже у другой незавершённой заявки: подмена номера дала
    // бы модератору две заявки на один ключ входа.
    it('should_refuse_a_phone_already_carried_by_another_unfinished_request', async () => {
      const row = {
        id: 3,
        status: 'awaiting_telegram',
        telegramDeepLinkToken: 'tok',
        whatsapp: '+996700111222',
      } as AccountSubmission;
      repo.findOne.mockResolvedValue(row);
      repo.exists.mockResolvedValue(true);

      const result = await service.linkTelegram('tok', 42, '996509311322');

      expect(result).toEqual({ outcome: 'already_submitted' });
      const [options] = repo.exists.mock.calls[0] as [
        {
          where: {
            id: { _type: string; _value: number };
            whatsapp: string;
            status: { _value: string[] };
          };
        },
      ];
      // Сама заявка себе не помеха: её номер мог совпадать с контактом.
      expect(options.where.id).toMatchObject({ _type: 'not', _value: 3 });
      expect(options.where.whatsapp).toBe('+996509311322');
      expect(options.where.status._value).toEqual([
        'awaiting_telegram',
        'pending',
      ]);
      expect(repo.save).not.toHaveBeenCalled();
      expect(row.status).toBe('awaiting_telegram');
      expect(row.whatsapp).toBe('+996700111222');
    });
  });

  describe('findAll', () => {
    it('should_list_requests_that_never_confirmed_telegram', async () => {
      repo.find.mockResolvedValue([]);

      await service.findAll();

      // Those applicants are told their request is under review, so a moderator
      // has to be able to see it. Only the disabled bio-code stage stays hidden.
      const [options] = repo.find.mock.calls[0] as [
        { where: { status: { _value: string[] } } },
      ];
      expect(options.where.status._value).toEqual([
        'awaiting_telegram',
        'pending',
        'approved',
        'rejected',
      ]);
    });
  });

  describe('getStatusByToken', () => {
    it('should_return_awaiting_telegram_before_the_handshake', async () => {
      repo.findOne.mockResolvedValue({
        status: 'awaiting_telegram',
      });

      await expect(service.getStatusByToken('tok')).resolves.toEqual({
        status: 'awaiting_telegram',
      });
    });

    it('should_return_pending_after_the_handshake', async () => {
      repo.findOne.mockResolvedValue({
        status: 'pending',
      });

      await expect(service.getStatusByToken('tok')).resolves.toEqual({
        status: 'pending',
      });
    });

    it('should_404_for_an_unknown_token', async () => {
      repo.findOne.mockResolvedValue(null);

      await expect(service.getStatusByToken('nope')).rejects.toBeInstanceOf(
        NotFoundException,
      );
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
        birthDate: '2003-10-09',
        telegramUsername: 'ivan_tg',
        status: 'pending',
      });
      accounts.create.mockResolvedValue({ id: 42, username: 'ivan' });

      const account = await service.approve(5);

      // Перевыдача отключённого логина запрещена: заявка публична, и логин
      // ушедшего сотрудника отдал бы заявителю его историю и push-подписки.
      expect(accounts.create).toHaveBeenCalledWith(
        {
          username: 'ivan',
          fullName: 'Иван Иванов',
          phone: '+996509311322',
          pssiName: 'Маркетинг',
          position: 'SMM',
          birthDate: '2003-10-09',
          telegramUsername: 'ivan_tg',
        },
        undefined,
        { allowDisabledLogin: false },
      );
      expect(account.id).toBe(42);
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'approved' }),
      );
    });

    // Ради этого всё и затевалось: пароль, названный при подаче, становится
    // паролем логина, и мастер первого входа человеку уже не показывается.
    it('should_move_the_chosen_password_onto_the_new_login', async () => {
      repo.findOne.mockResolvedValue({
        id: 7,
        instagramUsername: 'ivan',
        fullName: 'Иван Иванов',
        whatsapp: '+996509311322',
        pssiName: 'Маркетинг',
        position: 'SMM',
        birthDate: '2003-10-09',
        telegramUsername: 'ivan_tg',
        telegramChatId: '42',
        status: 'pending',
      });
      accounts.create.mockResolvedValue({
        id: 44,
        username: 'ivan',
        telegramUsername: 'ivan_tg',
      });
      qb.getOne.mockResolvedValue({ passwordHash: '$2b$10$hash' });

      await service.approve(7);

      // Ключ логина — с созданного аккаунта: `create` мог перенести человека на
      // Telegram-хэндл, и заявочный Instagram-логин указывал бы в пустоту.
      expect(users.applyChosenPassword).toHaveBeenCalledWith(
        'ivan_tg',
        '$2b$10$hash',
        null,
      );
    });

    // Сообщение в Telegram живёт в истории чата вечно — пароль, который человек
    // и так знает, слать туда незачем.
    it('should_not_send_a_password_when_the_applicant_chose_one', async () => {
      repo.findOne.mockResolvedValue({
        id: 8,
        instagramUsername: 'ivan',
        fullName: 'Иван Иванов',
        whatsapp: '+996509311322',
        pssiName: 'Маркетинг',
        position: 'SMM',
        birthDate: '2003-10-09',
        telegramUsername: 'ivan_tg',
        telegramChatId: '42',
        status: 'pending',
      });
      accounts.create.mockResolvedValue({ id: 45, username: 'ivan' });
      qb.getOne.mockResolvedValue({ passwordHash: '$2b$10$hash' });

      await service.approve(8);

      const [[recipient]] = telegram.sendReminders.mock.calls[0] as [
        { text: string }[],
      ];
      expect(recipient.text).not.toContain('123456');
      expect(recipient.text).toContain('+996 (509) 31-13-22');
    });

    // Заявки, поданные до этой возможности, пароля не несут: им по-прежнему
    // нужен временный, иначе человеку нечем войти.
    it('should_still_send_the_temporary_password_to_an_older_submission', async () => {
      repo.findOne.mockResolvedValue({
        id: 9,
        instagramUsername: 'ivan',
        fullName: 'Иван Иванов',
        whatsapp: '+996509311322',
        pssiName: 'Маркетинг',
        position: 'SMM',
        birthDate: '2003-10-09',
        telegramUsername: 'ivan_tg',
        telegramChatId: '42',
        status: 'pending',
      });
      accounts.create.mockResolvedValue({ id: 46, username: 'ivan' });
      qb.getOne.mockResolvedValue({ passwordHash: null });

      await service.approve(9);

      expect(users.applyChosenPassword).not.toHaveBeenCalled();
      const [[recipient]] = telegram.sendReminders.mock.calls[0] as [
        { text: string }[],
      ];
      expect(recipient.text).toContain('123456');
    });

    // Одобрить отклонённую заявку нельзя, а хэш действующего пароля не должен
    // лежать годами в отказном ряду.
    it('should_wipe_the_password_hash_when_rejecting', async () => {
      repo.findOne.mockResolvedValue({
        id: 10,
        status: 'pending',
        passwordHash: '$2b$10$hash',
      });

      await service.reject(10);

      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'rejected', passwordHash: null }),
      );
    });

    it('should_carry_the_captured_chat_id_onto_the_account', async () => {
      repo.findOne.mockResolvedValue({
        id: 6,
        instagramUsername: 'ivan',
        fullName: 'Иван Иванов',
        whatsapp: '+996509311322',
        pssiName: 'Маркетинг',
        position: 'SMM',
        birthDate: '2003-10-09',
        telegramUsername: 'ivan_tg',
        telegramChatId: '42',
        status: 'pending',
      });
      const created = { id: 43, username: 'ivan' };
      accounts.create.mockResolvedValue(created);

      await service.approve(6);

      // Ровно та карточка, что только что заведена, — без поиска по
      // Instagram-логину, которым когда-то привязывали чужие профили.
      // Только chat id: хэндл уже проверен и записан в `create`.
      expect(accounts.linkTelegramChatToAccount).toHaveBeenCalledWith(
        created,
        '42',
      );
      // The applicant is notified on Telegram with the number to log in by and
      // the temporary password.
      const calls = telegram.sendReminders.mock.calls as [
        { chatId: string; text: string }[],
      ][];
      const recipient = calls[0][0][0];
      expect(recipient.chatId).toBe('42');
      expect(recipient.text).toContain('Вход по номеру: +996 (509) 31-13-22');
      expect(recipient.text).not.toMatch(/ПИН/);
      expect(recipient.text).toContain('123456'); // temp password
      expect(recipient.text).toContain('https://ssi-dev.com'); // login link
    });

    it('should_not_notify_when_no_chat_id_was_captured', async () => {
      repo.findOne.mockResolvedValue({
        id: 7,
        instagramUsername: 'jane',
        fullName: 'Jane',
        whatsapp: '+996509311322',
        pssiName: 'Маркетинг',
        position: 'SMM',
        telegramChatId: null,
        status: 'pending',
      });
      accounts.create.mockResolvedValue({ id: 44, username: 'jane' });

      await service.approve(7);

      expect(telegram.sendReminders).not.toHaveBeenCalled();
      expect(accounts.linkTelegramChatToAccount).not.toHaveBeenCalled();
    });

    // Пароль заявки ложится на ключ карточки, которую вернула привязка, — это
    // итоговое состояние карточки после `create` и переноса chat id.
    it('should_apply_the_chosen_password_to_the_key_of_the_linked_card', async () => {
      repo.findOne.mockResolvedValue({
        id: 11,
        instagramUsername: 'ivan',
        fullName: 'Иван Иванов',
        whatsapp: '+996509311322',
        pssiName: 'Маркетинг',
        position: 'SMM',
        telegramUsername: 'ivan_tg',
        telegramChatId: '42',
        status: 'pending',
      });
      const created = { id: 47, username: 'ivan', telegramUsername: 'ivan_tg' };
      accounts.create.mockResolvedValue(created);
      accounts.linkTelegramChatToAccount.mockResolvedValue({
        ...created,
        telegramChatId: '42',
      });
      qb.getOne.mockResolvedValue({ passwordHash: '$2b$10$hash' });

      const account = await service.approve(11);

      expect(users.applyChosenPassword).toHaveBeenCalledWith(
        'ivan_tg',
        '$2b$10$hash',
        null,
      );
      expect(account.telegramChatId).toBe('42');
    });

    // Instagram-логин заявки равен логину удалённого сотрудника: `create`
    // отказывает (перевыдача запрещена), заявка остаётся неодобренной.
    it('should_leave_the_submission_pending_when_the_key_is_a_disabled_login', async () => {
      repo.findOne.mockResolvedValue({
        id: 13,
        instagramUsername: 'gone',
        fullName: 'Заявитель',
        whatsapp: '+996509311322',
        pssiName: 'Маркетинг',
        position: 'SMM',
        telegramUsername: null,
        telegramChatId: '42',
        status: 'pending',
      });
      accounts.create.mockImplementationOnce(
        (
          _dto: unknown,
          _actor: unknown,
          options: { allowDisabledLogin: boolean },
        ) =>
          options.allowDisabledLogin
            ? Promise.resolve({ id: 48, username: 'gone' })
            : Promise.reject(new LoginTakenException('gone')),
      );
      qb.getOne.mockResolvedValue({ passwordHash: '$2b$10$hash' });

      await expect(service.approve(13)).rejects.toBeInstanceOf(
        LoginTakenException,
      );
      expect(users.applyChosenPassword).not.toHaveBeenCalled();
      expect(repo.save).not.toHaveBeenCalledWith(
        expect.objectContaining({ status: 'approved' }),
      );
    });

    // Заявка с Instagram-логином, равным чужому ключу логина: карточка не
    // заводится, пароль заявителя не ложится на чужой логин, заявка ждёт.
    it('should_leave_the_submission_pending_when_the_login_key_is_taken', async () => {
      repo.findOne.mockResolvedValue({
        id: 12,
        instagramUsername: 'v_tg',
        fullName: 'Захватчик',
        whatsapp: '+996509311322',
        pssiName: 'Маркетинг',
        position: 'SMM',
        telegramUsername: null,
        telegramChatId: '42',
        status: 'pending',
      });
      accounts.create.mockRejectedValue(new LoginTakenException('v_tg'));
      qb.getOne.mockResolvedValue({ passwordHash: '$2b$10$hash' });

      await expect(service.approve(12)).rejects.toBeInstanceOf(
        LoginTakenException,
      );
      expect(accounts.linkTelegramChatToAccount).not.toHaveBeenCalled();
      expect(users.applyChosenPassword).not.toHaveBeenCalled();
      expect(repo.save).not.toHaveBeenCalledWith(
        expect.objectContaining({ status: 'approved' }),
      );
      expect(telegram.sendReminders).not.toHaveBeenCalled();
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
