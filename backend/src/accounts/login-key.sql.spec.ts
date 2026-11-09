import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { randomBytes, randomInt } from 'node:crypto';
import { DataSource, In } from 'typeorm';
import { Cabinet } from '../cabinets/cabinet.entity';
import { dataSourceOptions } from '../config/typeorm.config';
import { InstagramService } from '../instagram/instagram.service';
import { OrgPosition } from '../org/entities/org-position.entity';
import { RolesService } from '../roles/roles.service';
import { SettingsService } from '../settings/settings.service';
import { User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { AccountsService } from './accounts.service';
import { Account } from './entities/account.entity';
import { LoginTakenException } from './login-taken.exception';

/**
 * Проверка «ключ логина свободен» против настоящего PostgreSQL.
 *
 * Карточки с тем же ключом ищутся `Raw`-условием `lower(btrim(…))` и веткой
 * «Instagram-логин — только у карточки без Telegram». Мок `find` вернул бы что
 * угодно и не заметил бы ни опечатки в SQL, ни потерянного `IS NULL`: здесь
 * запрос выполняет сама база, на строках, записанных в обход нормализации.
 *
 * База: `control_like_test` (или TEST_DB_DATABASE).
 */
jest.setTimeout(120_000);

const TEST_DATABASE = process.env.TEST_DB_DATABASE ?? 'control_like_test';

const randomPhone = (): string => `+996${randomInt(100000000, 999999999)}`;

describe('AccountsService — ключ логина (PostgreSQL)', () => {
  let db: DataSource;
  let accounts: AccountsService;
  const suffix = randomBytes(4).toString('hex');
  const name = (base: string): string => `lk_${base}_${suffix}`;
  // Всё, что тест мог записать: карточки — по точному `username`, логины —
  // по ключу. Уборка по обоим спискам.
  const touched: string[] = [];

  beforeAll(async () => {
    if (!TEST_DATABASE.includes('test')) {
      throw new Error('Нужна тестовая база (имя содержит «test»)');
    }
    db = new DataSource({
      ...dataSourceOptions,
      database: TEST_DATABASE,
    } as typeof dataSourceOptions);
    try {
      await db.initialize();
    } catch (cause) {
      throw new Error(
        `Нет доступа к тестовой базе "${TEST_DATABASE}".\n` +
          `Создайте её:  createdb -U postgres -h localhost ${TEST_DATABASE}\n` +
          `или укажите другую через TEST_DB_DATABASE.\nПричина: ${String(cause)}`,
      );
    }
    await db.runMigrations();

    const roles = { defaultRoleCode: () => Promise.resolve('user') };
    const module = await Test.createTestingModule({
      providers: [
        AccountsService,
        UsersService,
        { provide: RolesService, useValue: roles },
        {
          provide: getRepositoryToken(Account),
          useValue: db.getRepository(Account),
        },
        { provide: getRepositoryToken(User), useValue: db.getRepository(User) },
        {
          provide: getRepositoryToken(OrgPosition),
          useValue: db.getRepository(OrgPosition),
        },
        {
          provide: getRepositoryToken(Cabinet),
          useValue: db.getRepository(Cabinet),
        },
        { provide: InstagramService, useValue: {} },
        { provide: SettingsService, useValue: {} },
        { provide: EventEmitter2, useValue: { emit: jest.fn() } },
      ],
    }).compile();
    accounts = module.get(AccountsService);
  });

  afterAll(async () => {
    if (!db?.isInitialized) return;
    const keys = touched.map((key) => key.trim().toLowerCase());
    await db
      .getRepository(Account)
      .delete({ username: In([...touched, ...keys]) });
    await db.getRepository(User).delete({ username: In(keys) });
    await db.destroy();
  });

  // Строка в обход сервиса — как старые данные, записанные до нормализации.
  const insertCard = async (
    username: string,
    telegramUsername: string | null,
  ): Promise<Account> => {
    touched.push(username);
    if (telegramUsername) touched.push(telegramUsername);
    const repository = db.getRepository(Account);
    return repository.save(
      repository.create({ username, telegramUsername, phone: randomPhone() }),
    );
  };

  it('should_see_a_telegram_key_stored_unnormalised', async () => {
    const handle = name('vtg');
    await insertCard(name('victim'), `  ${handle.toUpperCase()} `);
    touched.push(handle);

    await expect(
      accounts.create({ username: handle, phone: randomPhone() }),
    ).rejects.toBeInstanceOf(LoginTakenException);
    await expect(
      db.getRepository(Account).existsBy({ username: handle }),
    ).resolves.toBe(false);
  });

  it('should_see_an_instagram_key_of_a_card_without_telegram', async () => {
    const login = name('ig');
    await insertCard(` ${login.toUpperCase()}`, null);
    touched.push(login, name('newcomer'));

    await expect(
      accounts.create({
        username: name('newcomer'),
        phone: randomPhone(),
        telegramUsername: login,
      }),
    ).rejects.toBeInstanceOf(LoginTakenException);
  });

  // JS `trim()` в `loginUsernameOf` снимает таб и неразрывный пробел; голый
  // `btrim` снял бы только пробел, и такая строка ускользнула бы от проверки.
  it('should_trim_the_same_whitespace_as_js', async () => {
    const handle = name('ws');
    await insertCard(name('wsvictim'), `\t${handle.toUpperCase()}\u00a0\n`);
    touched.push(handle);

    await expect(
      accounts.create({ username: handle, phone: randomPhone() }),
    ).rejects.toBeInstanceOf(LoginTakenException);
  });

  // Логин удалённого сотрудника: строка `user` осталась, `disabledAt` стоит.
  const insertDisabledLogin = async (key: string): Promise<void> => {
    touched.push(key);
    await db.getRepository(User).save(
      db.getRepository(User).create({
        username: key,
        passwordHash: 'x',
        disabledAt: new Date(),
      }),
    );
  };

  it('should_refuse_reissuing_a_disabled_login_when_not_allowed', async () => {
    const gone = name('gone');
    await insertDisabledLogin(gone);

    await expect(
      accounts.create({ username: gone, phone: randomPhone() }, undefined, {
        allowDisabledLogin: false,
      }),
    ).rejects.toBeInstanceOf(LoginTakenException);
    await expect(
      db.getRepository(Account).existsBy({ username: gone }),
    ).resolves.toBe(false);
    const login = await db
      .getRepository(User)
      .findOneByOrFail({ username: gone });
    expect(login.disabledAt).toBeInstanceOf(Date);
  });

  it('should_reissue_a_disabled_login_by_default', async () => {
    const back = name('back');
    await insertDisabledLogin(back);

    await accounts.create({ username: back, phone: randomPhone() });

    await expect(
      db.getRepository(User).findOneByOrFail({ username: back }),
    ).resolves.toEqual(expect.objectContaining({ disabledAt: null }));
  });

  // Instagram-логин карточки с Telegram ключом не служит: её логин — хэндл.
  it('should_ignore_the_instagram_login_of_a_card_that_has_telegram', async () => {
    const instagram = name('cig');
    await insertCard(instagram, name('ctg'));
    const newcomer = name('free');
    touched.push(newcomer);

    const created = await accounts.create({
      username: newcomer,
      phone: randomPhone(),
      telegramUsername: instagram,
    });

    expect(created.telegramUsername).toBe(instagram);
  });

  it('should_refuse_a_link_onto_a_taken_key_and_leave_the_row_untouched', async () => {
    const victimHandle = name('ltg');
    await insertCard(name('lvictim'), victimHandle);
    const phone = randomPhone();
    const attacker = name('attacker');
    touched.push(attacker);
    const created = await accounts.create({ username: attacker, phone });

    await expect(
      accounts.linkTelegramChatByPhone(phone, '700700', victimHandle),
    ).rejects.toBeInstanceOf(LoginTakenException);

    const row = await db
      .getRepository(Account)
      .findOneByOrFail({ id: created.id });
    expect(row.telegramChatId).toBeNull();
    expect(row.telegramUsername).toBeNull();
  });
});
