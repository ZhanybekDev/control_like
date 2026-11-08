import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { randomBytes, randomInt } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import { DataSource } from 'typeorm';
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
              findByPin: (pin: string) => accountRepo.findOneBy({ pin }),
              findByUsername: (name: string) =>
                accountRepo.findOneBy({ username: name }),
              create: async (dto: CreateAccountDto) => {
                // Как настоящий AccountsService: карточка ссылается на
                // подразделение из справочника по его названию.
                const [subdivision] = await db.query<{ id: number }[]>(
                  `SELECT id FROM config_option WHERE category = 'subdivision' AND value = $1`,
                  [dto.pssiName],
                );
                const account = await accountRepo.save(
                  accountRepo.create({ ...dto, subdivisionId: subdivision.id }),
                );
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
          whatsapp: '+996509311322',
          pssiName: 'Центральный аппарат',
          position: 'Специалист',
          pin: `209102003${String(randomInt(10000, 99999))}`,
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
