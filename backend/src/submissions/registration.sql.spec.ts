import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { randomBytes, randomInt } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import { DataSource, In, Repository } from 'typeorm';
import { AccountsService } from '../accounts/accounts.service';
import { CreateAccountDto } from '../accounts/dto/create-account.dto';
import { Account } from '../accounts/entities/account.entity';
import { dataSourceOptions } from '../config/typeorm.config';
import { InstagramService } from '../instagram/instagram.service';
import { RolesService } from '../roles/roles.service';
import { TELEGRAM_SENDER } from '../telegram/telegram-sender';
import { User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { AccountSubmission } from './entities/account-submission.entity';
import { SubmissionsService } from './submissions.service';

jest.setTimeout(120_000);

describe('registration passwords — PostgreSQL', () => {
  it('keeps the chosen password through approval and updates it after a change', async () => {
    const database = process.env.TEST_DB_DATABASE ?? 'control_like_test';
    if (!database.includes('test'))
      throw new Error('A test database is required');
    if (dataSourceOptions.type !== 'postgres')
      throw new Error('PostgreSQL is required');
    const db = await new DataSource({
      ...dataSourceOptions,
      database,
    }).initialize();
    const username = `reg_${randomBytes(5).toString('hex')}`;
    // Случайный номер: им заявитель опознаётся, и действующая карточка с
    // примерным номером в тестовой базе дала бы ALREADY_REGISTERED.
    const whatsapp = `+996${randomInt(100000000, 999999999)}`;
    const accountRepo = db.getRepository(Account);
    const userRepo = db.getRepository(User);
    const submissionRepo = db.getRepository(AccountSubmission);
    try {
      await db.runMigrations();
      const roles = { defaultRoleCode: () => Promise.resolve('user') };
      const usersModule = await Test.createTestingModule({
        providers: [
          UsersService,
          { provide: getRepositoryToken(User), useValue: userRepo },
          { provide: getRepositoryToken(Account), useValue: accountRepo },
          { provide: RolesService, useValue: roles },
        ],
      }).compile();
      const users = usersModule.get(UsersService);
      const module = await Test.createTestingModule({
        providers: [
          SubmissionsService,
          {
            provide: getRepositoryToken(AccountSubmission),
            useValue: submissionRepo,
          },
          { provide: InstagramService, useValue: {} },
          { provide: UsersService, useValue: users },
          { provide: TELEGRAM_SENDER, useValue: { isConfigured: () => false } },
          {
            provide: AccountsService,
            useValue: {
              hasActiveWithPhone: (phone: string) =>
                accountRepo.existsBy({ phone, isActive: true }),
              findByUsername: (name: string) =>
                accountRepo.findOneBy({ username: name }),
              create: async (dto: CreateAccountDto) => {
                const account = await accountRepo.save(accountRepo.create(dto));
                await users.ensureLoginUser(account.username);
                return account;
              },
            },
          },
        ],
      }).compile();
      const submissions = module.get(SubmissionsService);
      await expect(
        submissions.create({
          fullName: 'Проверка регистрации',
          whatsapp,
          pssiName: 'Центральный аппарат',
          position: 'Специалист',
          birthDate: '2003-10-09',
          password: 'chosen-password',
          instagramUsername: username,
        }),
      ).resolves.toEqual({ status: 'pending' });
      const submission = await submissionRepo.findOneByOrFail({
        instagramUsername: username,
      });
      expect(submission.passwordCipher).toBeUndefined();
      expect(submission.passwordHash).toBeUndefined();
      expect(submission.telegramChatId).toBeNull();
      await expect(submissions.revealPassword(submission.id)).resolves.toEqual({
        password: 'chosen-password',
      });
      const account = await submissions.approve(submission.id);
      const login = await users.findByUsernameWithPassword(username);
      expect(await bcrypt.compare('chosen-password', login!.passwordHash)).toBe(
        true,
      );
      expect(login!.mustChangePassword).toBe(false);
      await expect(users.revealAccountPassword(account.id)).resolves.toEqual({
        password: 'chosen-password',
      });
      expect(
        (await userRepo.findOneByOrFail({ username })).passwordCipher,
      ).toBeUndefined();
      await users.changeOwnPassword(
        login!.id,
        'chosen-password',
        'changed-password',
      );
      await expect(users.revealAccountPassword(account.id)).resolves.toEqual({
        password: 'changed-password',
      });
      await module.close();
      await usersModule.close();
    } finally {
      await submissionRepo.delete({ instagramUsername: username });
      await accountRepo.delete({ username });
      await userRepo.delete({ username });
      await db.destroy();
    }
  });
});

// Подтверждение заявки контактом в Telegram заменяет введённый в форме номер
// номером из Telegram. Повторная заявка того же человека не должна проходить
// ни после подтверждения, ни до него — проверяется на настоящих строках, в
// каком бы порядке ни шли события.
describe('повторная заявка и подтверждение контактом — PostgreSQL', () => {
  const randomPhone = (): string => `+996${randomInt(100000000, 999999999)}`;
  const randomLogin = (): string => `dup_${randomBytes(5).toString('hex')}`;

  let db: DataSource;
  let submissions: SubmissionsService;
  let submissionRepo: Repository<AccountSubmission>;
  const logins: string[] = [];

  const form = (whatsapp: string, instagramUsername: string) => {
    logins.push(instagramUsername);
    return {
      fullName: 'Проверка повтора',
      whatsapp,
      pssiName: 'Центральный аппарат',
      position: 'Специалист',
      birthDate: '2000-01-01',
      password: 'chosen-password',
      instagramUsername,
    };
  };

  // Строка, поданная до отказа от Telegram: ждёт подтверждения контактом.
  const parkedRequest = async (
    whatsapp: string,
    instagramUsername: string,
  ): Promise<{ id: number; token: string }> => {
    logins.push(instagramUsername);
    const token = randomBytes(24).toString('hex');
    const row = await submissionRepo.save(
      submissionRepo.create({
        fullName: 'Проверка повтора',
        whatsapp,
        pssiName: 'Центральный аппарат',
        position: 'Специалист',
        birthDate: '2000-01-01',
        instagramUsername,
        status: 'awaiting_telegram',
        telegramDeepLinkToken: token,
      }),
    );
    return { id: row.id, token };
  };

  beforeAll(async () => {
    const database = process.env.TEST_DB_DATABASE ?? 'control_like_test';
    if (!database.includes('test'))
      throw new Error('A test database is required');
    if (dataSourceOptions.type !== 'postgres')
      throw new Error('PostgreSQL is required');
    db = await new DataSource({ ...dataSourceOptions, database }).initialize();
    await db.runMigrations();
    const accountRepo = db.getRepository(Account);
    submissionRepo = db.getRepository(AccountSubmission);
    const module = await Test.createTestingModule({
      providers: [
        SubmissionsService,
        {
          provide: getRepositoryToken(AccountSubmission),
          useValue: submissionRepo,
        },
        { provide: InstagramService, useValue: {} },
        { provide: UsersService, useValue: {} },
        { provide: TELEGRAM_SENDER, useValue: { isConfigured: () => false } },
        {
          provide: AccountsService,
          useValue: {
            hasActiveWithPhone: (phone: string) =>
              accountRepo.existsBy({ phone, isActive: true }),
            findByUsername: (name: string) =>
              accountRepo.findOneBy({ username: name }),
          },
        },
      ],
    }).compile();
    submissions = module.get(SubmissionsService);
  });

  afterAll(async () => {
    if (!db) return;
    await submissionRepo.delete({ instagramUsername: In(logins) });
    await db.destroy();
  });

  it('блокирует повтор с прежним номером после подтверждения другим номером', async () => {
    const typed = randomPhone();
    const telegram = randomPhone();
    const login = randomLogin();
    const parked = await parkedRequest(typed, login);

    // Telegram отдаёт номер без «+» — сохраняется в том же виде, что из формы.
    await expect(
      submissions.linkTelegram(parked.token, 777, telegram.slice(1)),
    ).resolves.toMatchObject({ outcome: 'linked' });
    const linked = await submissionRepo.findOneByOrFail({ id: parked.id });
    expect(linked.whatsapp).toBe(telegram);
    expect(linked.status).toBe('pending');

    // Тот же человек со своим прежним номером.
    await expect(submissions.create(form(typed, login))).rejects.toMatchObject({
      response: { code: 'ALREADY_SUBMITTED' },
    });
    // Номер из Telegram, набранный в форме: обе записи номера совпадают.
    await expect(
      submissions.create(form(telegram, randomLogin())),
    ).rejects.toMatchObject({ response: { code: 'ALREADY_SUBMITTED' } });
    // Честный владелец введённого когда-то номера, с другим логином, не задет:
    // этот номер так и не стал ключом входа той заявки.
    await expect(
      submissions.create(form(typed, randomLogin())),
    ).resolves.toEqual({ status: 'pending' });
  });

  it('не даёт подтвердить старую заявку номером, с которым уже подана новая', async () => {
    const typed = randomPhone();
    const telegram = randomPhone();
    const login = randomLogin();
    const parked = await parkedRequest(typed, login);

    // Тот же логин — повтор виден сразу, ещё до подтверждения.
    await expect(
      submissions.create(form(telegram, login)),
    ).rejects.toMatchObject({ response: { code: 'ALREADY_SUBMITTED' } });

    // Другой логин проходит форму, но подтвердить старую заявку тем же
    // номером уже нельзя: вторая заявка на один ключ входа не появится.
    await expect(
      submissions.create(form(telegram, randomLogin())),
    ).resolves.toEqual({ status: 'pending' });
    await expect(
      submissions.linkTelegram(parked.token, 778, telegram),
    ).resolves.toEqual({ outcome: 'already_submitted' });
    const kept = await submissionRepo.findOneByOrFail({ id: parked.id });
    expect(kept.status).toBe('awaiting_telegram');
    expect(kept.whatsapp).toBe(typed);
    expect(kept.telegramChatId).toBeNull();
  });

  it('подтверждает заявку тем же номером, что введён в форме', async () => {
    const phone = randomPhone();
    const parked = await parkedRequest(phone, randomLogin());

    await expect(
      submissions.linkTelegram(parked.token, 779, phone),
    ).resolves.toMatchObject({ outcome: 'linked' });
  });
});
