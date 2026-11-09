import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { IsNull } from 'typeorm';
import { AccountsService } from './accounts.service';
import { LoginTakenException } from './login-taken.exception';
import { PhoneTakenException } from './phone-taken.exception';
import { Account } from './entities/account.entity';
import { OrgPosition } from '../org/entities/org-position.entity';
import { Cabinet } from '../cabinets/cabinet.entity';
import { CHAT_MEMBER_CHANGED } from '../common/domain-events';
import {
  ONE_HOLDER_PER_POSITION,
  resolvePositionId,
} from '../org/position-resolver';
import { InstagramService } from '../instagram/instagram.service';
import { SettingsService } from '../settings/settings.service';
import { UsersService } from '../users/users.service';
import { RolesService } from '../roles/roles.service';

// Подбор места в дереве — забота `position-resolver.spec.ts`; здесь важно
// лишь, что карточка спрашивает его с верными данными и сажает себя на ответ.
jest.mock('../org/position-resolver', () => ({
  ...jest.requireActual<typeof import('../org/position-resolver')>(
    '../org/position-resolver',
  ),
  resolvePositionId: jest.fn(),
}));
const resolvePosition = resolvePositionId as jest.Mock;

type MockRepository = {
  create: jest.Mock;
  save: jest.Mock;
  find: jest.Mock;
  exists: jest.Mock;
  findOne: jest.Mock;
  remove: jest.Mock;
  manager: { transaction: jest.Mock };
};

const buildAccount = (overrides: Partial<Account> = {}): Account => ({
  id: 1,
  username: 'john',
  cabinetId: null,
  fullName: null,
  pssiName: 'Центральный аппарат',
  position: null,
  positionId: null,
  birthDate: null,
  telegramUsername: null,
  telegramChatId: null,
  phone: '+996509311322',
  isActive: true,
  isContractor: false,
  isSubscribed: null,
  subscriptionCheckedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

describe('AccountsService', () => {
  let service: AccountsService;
  let repository: MockRepository;
  const instagram = { isFollowerOf: jest.fn() };
  const settings = { get: jest.fn() };
  const positions = { findOne: jest.fn(), query: jest.fn(), save: jest.fn() };
  const cabinets = { exists: jest.fn() };
  const events = { emit: jest.fn() };
  const users = {
    ensureLoginUser: jest.fn(),
    disableLogin: jest.fn(),
    renameLogin: jest.fn(),
    findAll: jest.fn(),
    findByUsername: jest.fn(),
    setRoleByUsername: jest.fn(),
    assertNotOwnerByUsername: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    // `clearAllMocks` не снимает подменённый ответ, а проверка ключа логина
    // спрашивает `findByUsername` при каждой записи: логин, оставленный тестом
    // роли, иначе «занял» бы ключ в следующих тестах.
    users.findByUsername.mockResolvedValue(null);
    let persisted: Account;
    repository = {
      create: jest.fn(),
      save: jest.fn((row: Account) => Promise.resolve(row)),
      // Пустой ответ по умолчанию: проверка номера при записи спрашивает
      // `find`, и тест, который о ней не думает, получает «номер свободен».
      find: jest.fn().mockResolvedValue([]),
      exists: jest.fn(),
      findOne: jest.fn(async () => {
        const saved = (await repository.save.mock.results.at(-1)?.value) as
          | Account
          | undefined;
        return saved ? { ...saved, cabinetId: saved.cabinetId ?? null } : null;
      }),
      remove: jest.fn(),
      // Подбор места и запись карточки идут одной транзакцией. Менеджер здесь
      // — те же моки: проверки на `repository.save` и `positions` остаются в
      // силе, а транзакция лишь оборачивает их.
      manager: {
        transaction: jest.fn((run: (manager: unknown) => unknown) =>
          run({
            getRepository: () => positions,
            query: jest.fn(() => Promise.resolve([])),
            exists: () => Promise.resolve(true),
            findOne: () =>
              repository.findOne.mock.calls.length
                ? (repository.findOne.mock.results.at(-1)
                    ?.value as Promise<Account>)
                : (repository.findOne() as Promise<Account>),
            findOneByOrFail: () => Promise.resolve(persisted),
            remove: (row: Account) =>
              repository.remove(row) as Promise<Account>,
            save: async (_entity: unknown, row: Account) => {
              const saved = (await repository.save(row)) as Account;
              persisted = {
                ...row,
                ...saved,
                cabinetId:
                  row.cabinetId === undefined
                    ? (saved.cabinetId ?? null)
                    : row.cabinetId,
              };
              return saved;
            },
          }),
        ),
      },
    };
    // Как настоящий подбор: без должности места нет, с должностью — есть.
    resolvePosition.mockImplementation(
      (
        _positions: unknown,
        _held: unknown,
        _unit: string,
        title: string | null,
      ) => Promise.resolve(title === null || title.trim() === '' ? null : 7),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AccountsService,
        {
          provide: RolesService,
          useValue: {
            assertRoleExists: jest.fn().mockResolvedValue(undefined),
            assertNotLastRoleManager: jest.fn().mockResolvedValue(undefined),
            defaultRoleCode: jest.fn().mockResolvedValue('user'),
          },
        },
        { provide: getRepositoryToken(Account), useValue: repository },
        { provide: getRepositoryToken(OrgPosition), useValue: positions },
        { provide: getRepositoryToken(Cabinet), useValue: cabinets },
        { provide: EventEmitter2, useValue: events },
        { provide: InstagramService, useValue: instagram },
        { provide: SettingsService, useValue: settings },
        { provide: UsersService, useValue: users },
      ],
    }).compile();

    service = module.get(AccountsService);
  });

  // Номер и ключ логина проверяются одним `find`: запрос номера — объект,
  // запрос ключа — массив условий (Telegram ИЛИ Instagram без Telegram).
  const phoneHeldBy = (...holders: Account[]): void => {
    repository.find.mockImplementation(({ where }: { where: unknown }) =>
      Promise.resolve(Array.isArray(where) ? [] : holders),
    );
  };

  // Обратное: карточки с этим ключом логина; номер свободен.
  const loginKeyHeldBy = (...holders: Account[]): void => {
    repository.find.mockImplementation(({ where }: { where: unknown }) =>
      Promise.resolve(Array.isArray(where) ? holders : []),
    );
  };

  // Форма запроса карточек-держателей ключа. Сам SQL условия (`lower(btrim)`,
  // значение ключа) проверяет `login-key.sql.spec.ts` на настоящем PostgreSQL —
  // здесь без внутренних полей `FindOperator`, чтобы не зависеть от TypeORM.
  const loginKeyHoldersQuery = {
    select: { id: true },
    where: [
      { telegramUsername: expect.objectContaining({ type: 'raw' }) as unknown },
      {
        username: expect.objectContaining({ type: 'raw' }) as unknown,
        telegramUsername: IsNull(),
      },
    ],
  };

  describe('directory', () => {
    // Список полей проверяется целиком, а не «нет ли телефона»: новая колонка в
    // `Account` не должна утечь молча, а при явном `select` она сюда и не
    // попадёт — тест фиксирует именно это.
    it('should_select_only_the_columns_a_colleague_may_see', async () => {
      repository.find.mockResolvedValue([]);

      await service.directory();

      const [options] = repository.find.mock.calls[0] as [
        { select: Record<string, boolean> },
      ];
      expect(Object.keys(options.select).sort()).toEqual([
        'avatarMime',
        'birthDate',
        'fullName',
        'id',
        'isActive',
        'pssiName',
        // Командировка: по фактическому месту лента дней рождения и календарь
        // решают, кто кому коллега.
        'secondedFrom',
        'secondedTo',
        'secondedUntil',
        // Читается, но наружу не отдаётся: по нему решается, показывать логин
        // коллегам или отдать `null`.
        'showsInstagram',
        'updatedAt',
        'username',
      ]);
    });

    // Скрытый логин не приходит вовсе: прятать его в разметке было бы обманом,
    // данные всё равно лежали бы в браузере.
    it('should_hand_out_null_instead_of_a_hidden_instagram_login', async () => {
      repository.find.mockResolvedValue([
        buildAccount({ id: 1, username: 'visible', showsInstagram: true }),
        buildAccount({ id: 2, username: 'secret', showsInstagram: false }),
      ]);

      const entries = await service.directory();

      expect(entries.map((entry) => entry.username)).toEqual(['visible', null]);
      // Признак наружу не уходит: коллеге достаточно самого факта `null`.
      expect(entries[1]).not.toHaveProperty('showsInstagram');
    });

    it('should_never_expose_the_phone_or_telegram', async () => {
      repository.find.mockResolvedValue([
        {
          id: 1,
          fullName: 'Иван',
          username: 'ivan',
          pssiName: 'Центральный аппарат',
          birthDate: '1990-01-01',
          isActive: true,
          avatarMime: 'image/jpeg',
          updatedAt: new Date(),
        },
      ]);

      const [entry] = await service.directory();

      for (const forbidden of [
        'phone',
        'telegramUsername',
        'telegramChatId',
        'telegramLinkToken',
        'position',
        'isSubscribed',
      ]) {
        expect(entry).not.toHaveProperty(forbidden);
      }
      expect(entry.hasAvatar).toBe(true);
    });
  });

  describe('findAllWithRoles', () => {
    it('should_attach_the_role_of_the_login_to_each_account', async () => {
      repository.find.mockResolvedValue([
        buildAccount({ id: 1, username: 'john' }),
        buildAccount({ id: 2, username: 'jane' }),
      ]);
      users.findAll.mockResolvedValue([
        { username: 'john', role: 'hr', isOwner: false },
      ]);

      const entries = await service.findAllWithRoles();

      expect(entries.map((entry) => entry.role)).toEqual(['hr', 'user']);
    });
  });

  describe('create', () => {
    it('should_normalize_username_and_persist_when_username_is_free', async () => {
      repository.findOne.mockResolvedValue(null);
      repository.create.mockImplementation((data: Partial<Account>) => data);
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(buildAccount(data)),
      );

      const result = await service.create({
        username: '  John.Doe  ',
        phone: '+996509311322',
      });

      expect(repository.findOne).toHaveBeenCalledWith({
        where: { username: 'john.doe' },
      });
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          username: 'john.doe',
          fullName: null,
          pssiName: 'Центральный аппарат',
          position: null,
          birthDate: null,
          telegramUsername: null,
          phone: '+996509311322',
          isActive: true,
          isContractor: false,
        }),
      );
      // Без должности человек в дереве не стоит — и ни к какой не прикреплён.
      expect(repository.save).toHaveBeenCalledWith(
        expect.objectContaining({ positionId: null }),
      );
      expect(result.username).toBe('john.doe');
    });

    it('should_reject_a_contractor_outside_the_central_office', async () => {
      await expect(
        service.create({
          username: 'district.contractor',
          phone: '+996509311322',
          pssiName: 'ПССИ Нарын',
          isContractor: true,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('should_persist_pssi_and_birth_date_when_provided', async () => {
      repository.findOne.mockResolvedValue(null);
      repository.create.mockImplementation((data: Partial<Account>) => data);
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(buildAccount(data)),
      );

      await service.create({
        username: 'jane',
        phone: '+996509311322',
        pssiName: 'УВД Чуйской области',
        position: 'Инспектор',
        birthDate: '1990-06-15',
      });

      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          pssiName: 'УВД Чуйской области',
          position: 'Инспектор',
          birthDate: '1990-06-15',
        }),
      );
    });

    // Должность в карточке — это место в оргструктуре: место подбирается по
    // паре «подразделение + название», и карточка садится на него. Новая
    // карточка места ещё не занимает — подбор идёт без «текущего».
    it('should_seat_the_account_on_the_position_of_its_unit', async () => {
      repository.findOne.mockResolvedValue(null);
      repository.create.mockImplementation((data: Partial<Account>) => data);
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(buildAccount(data)),
      );
      resolvePosition.mockResolvedValue(42);

      await service.create({
        username: 'jane',
        phone: '+996509311322',
        pssiName: 'ПССИ Нарын',
        position: 'Инспектор',
      });

      expect(resolvePosition).toHaveBeenCalledWith(
        positions,
        null,
        'ПССИ Нарын',
        'Инспектор',
      );
      expect(repository.save).toHaveBeenCalledWith(
        expect.objectContaining({ positionId: 42 }),
      );
    });

    // Между подбором свободного места и записью — окно: вторая карточка с
    // той же должностью успевает занять то же место. Ответ — подобрать
    // заново, а не пятисотка: кадровик ничего не сделал не так.
    it('should_pick_another_position_when_the_chosen_one_got_taken', async () => {
      repository.findOne.mockResolvedValue(null);
      repository.create.mockImplementation((data: Partial<Account>) => data);
      repository.save
        .mockRejectedValueOnce({
          driverError: { code: '23505', constraint: ONE_HOLDER_PER_POSITION },
        })
        .mockImplementationOnce((data: Account) =>
          Promise.resolve(buildAccount(data)),
        );
      resolvePosition.mockResolvedValueOnce(42).mockResolvedValueOnce(43);

      const saved = await service.create({
        username: 'jane',
        phone: '+996509311322',
        pssiName: 'ПССИ Нарын',
        position: 'Инспектор',
      });

      expect(resolvePosition).toHaveBeenCalledTimes(2);
      expect(saved.positionId).toBe(43);
    });

    // Любая другая уникальность — не гонка за место, и подбирать заново
    // нечего: ошибка уходит наверх как есть.
    it('should_not_retry_on_an_unrelated_unique_violation', async () => {
      repository.findOne.mockResolvedValue(null);
      repository.create.mockImplementation((data: Partial<Account>) => data);
      const usernameTaken = {
        driverError: { code: '23505', constraint: 'UQ_account_username' },
      };
      repository.save.mockRejectedValueOnce(usernameTaken);

      await expect(
        service.create({
          username: 'jane',
          phone: '+996509311322',
          pssiName: 'ПССИ Нарын',
          position: 'Инспектор',
        }),
      ).rejects.toBe(usernameTaken);
      expect(resolvePosition).toHaveBeenCalledTimes(1);
    });

    it('should_default_pssi_to_central_office_and_leave_birth_date_null', async () => {
      repository.findOne.mockResolvedValue(null);
      repository.create.mockImplementation((data: Partial<Account>) => data);
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(buildAccount(data)),
      );

      await service.create({ username: 'jane', phone: '+996509311322' });

      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          pssiName: 'Центральный аппарат',
          birthDate: null,
        }),
      );
    });

    it('should_persist_normalized_telegram_username', async () => {
      repository.findOne.mockResolvedValue(null);
      repository.create.mockImplementation((data: Partial<Account>) => data);
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(buildAccount(data)),
      );
      await service.create({
        username: 'jane',
        phone: '+996509311322',
        telegramUsername: 'jane_tg',
      });
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({ telegramUsername: 'jane_tg' }),
      );
    });

    it('should_default_telegram_username_to_null', async () => {
      repository.findOne.mockResolvedValue(null);
      repository.create.mockImplementation((data: Partial<Account>) => data);
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(buildAccount(data)),
      );
      await service.create({
        username: 'jane',
        phone: '+996509311322',
      });
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({ telegramUsername: null }),
      );
    });

    it('should_throw_conflict_when_username_already_exists', async () => {
      repository.findOne.mockResolvedValue(buildAccount({ username: 'john' }));

      await expect(
        service.create({ username: 'John', phone: '+996509311322' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(repository.save).not.toHaveBeenCalled();
    });

    // Номер — ключ входа: второй действующий с тем же номером запер бы обоих.
    it('should_refuse_the_phone_of_another_active_employee', async () => {
      repository.findOne.mockResolvedValue(null);
      phoneHeldBy(buildAccount({ id: 9 }));

      await expect(
        service.create({ username: 'jane', phone: '+996509311322' }),
      ).rejects.toBeInstanceOf(PhoneTakenException);
      expect(repository.find).toHaveBeenCalledWith({
        select: { id: true },
        where: { phone: '+996509311322', isActive: true },
      });
      expect(repository.save).not.toHaveBeenCalled();
    });

    it('should_answer_the_phone_conflict_with_409_and_a_code', () => {
      const error = new PhoneTakenException();

      expect(error).toBeInstanceOf(ConflictException);
      expect(error.getResponse()).toEqual({
        statusCode: 409,
        code: 'PHONE_TAKEN',
        message: 'Этот номер уже у другого действующего сотрудника',
      });
    });

    // Выключенная карточка ключом входа не служит — её номер ничего не держит.
    it('should_not_check_the_phone_of_an_inactive_card', async () => {
      repository.findOne.mockResolvedValue(null);
      phoneHeldBy(buildAccount({ id: 9 }));
      repository.create.mockImplementation((data: Partial<Account>) => data);
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(buildAccount(data)),
      );

      await service.create({
        username: 'jane',
        phone: '+996509311322',
        isActive: false,
      });

      expect(repository.save).toHaveBeenCalled();
    });
  });

  describe('linkTelegramChatToAccount', () => {
    // Одобрение заявки: карточка только что заведена, чат пойман в хендшейке.
    it('should_bind_the_chat_to_the_given_account_without_searching_by_login', async () => {
      const acc = buildAccount({ username: 'jane' });
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(data),
      );

      const result = await service.linkTelegramChatToAccount(acc, '12345');

      expect(result.telegramChatId).toBe('12345');
      expect(result.telegramUsername).toBeNull();
      expect(users.ensureLoginUser).toHaveBeenCalledWith('jane');
    });

    // Хэндл карточка получает при заведении (там ключ проверен до записи);
    // привязка к известной карточке переносит только chat id и ключ не меняет.
    it('should_keep_the_handle_and_skip_the_key_check', async () => {
      const acc = buildAccount({
        username: 'jane',
        telegramUsername: 'jane_tg',
      });
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(data),
      );

      const result = await service.linkTelegramChatToAccount(acc, '12345');

      expect(result.telegramChatId).toBe('12345');
      expect(result.telegramUsername).toBe('jane_tg');
      expect(repository.find).not.toHaveBeenCalled();
      expect(users.renameLogin).not.toHaveBeenCalled();
    });
  });

  describe('персональная ссылка привязки', () => {
    it('should_issue_a_token_for_the_logged_in_employee', async () => {
      const acc = buildAccount({ username: 'jane' });
      repository.find.mockResolvedValue([acc]);
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(data),
      );

      const token = await service.issueTelegramLinkToken('jane');

      expect(token).toMatch(/^[0-9a-f]{48}$/);
      expect(acc.telegramLinkTokenExpiresAt).not.toBeNull();
    });

    it('should_reuse_a_live_token_instead_of_invalidating_the_open_link', async () => {
      // Иначе страница, открытая во второй вкладке, обесценивала бы ссылку из
      // первой — человек нажал бы на мёртвую.
      const now = new Date('2026-08-19T10:00:00Z');
      const acc = buildAccount({
        telegramLinkToken: 'live-token',
        telegramLinkTokenExpiresAt: new Date('2026-08-19T10:20:00Z'),
      });
      repository.find.mockResolvedValue([acc]);

      await expect(service.issueTelegramLinkToken('jane', now)).resolves.toBe(
        'live-token',
      );
      expect(repository.save).not.toHaveBeenCalled();
    });

    it('should_replace_an_expired_token', async () => {
      const now = new Date('2026-08-19T10:00:00Z');
      const acc = buildAccount({
        telegramLinkToken: 'stale',
        telegramLinkTokenExpiresAt: new Date('2026-08-19T09:00:00Z'),
      });
      repository.find.mockResolvedValue([acc]);
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(data),
      );

      const token = await service.issueTelegramLinkToken('jane', now);

      expect(token).not.toBe('stale');
    });

    it('should_give_no_token_to_a_login_without_an_account', async () => {
      // Служебный admin: привязывать нечего, и кнопки быть не должно.
      repository.find.mockResolvedValue([]);

      await expect(service.issueTelegramLinkToken('admin')).resolves.toBeNull();
    });
  });

  describe('linkTelegramChatByToken', () => {
    it('should_link_and_burn_the_token', async () => {
      const now = new Date('2026-08-19T10:00:00Z');
      const acc = buildAccount({
        username: 'jane',
        telegramLinkToken: 'tok',
        telegramLinkTokenExpiresAt: new Date('2026-08-19T10:20:00Z'),
      });
      repository.findOne.mockResolvedValue(acc);
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(data),
      );

      const result = await service.linkTelegramChatByToken(
        'tok',
        '999',
        '@Jane_TG',
        now,
      );

      expect(result?.telegramChatId).toBe('999');
      // Ссылка одноразовая: иначе она остаётся в переписке ключом к профилю.
      expect(result?.telegramLinkToken).toBeNull();
      expect(result?.telegramLinkTokenExpiresAt).toBeNull();
    });

    it('should_refuse_an_expired_token', async () => {
      const now = new Date('2026-08-19T10:00:00Z');
      repository.findOne.mockResolvedValue(
        buildAccount({
          telegramLinkToken: 'tok',
          telegramLinkTokenExpiresAt: new Date('2026-08-19T09:59:00Z'),
        }),
      );

      await expect(
        service.linkTelegramChatByToken('tok', '999', undefined, now),
      ).resolves.toBeNull();
      expect(repository.save).not.toHaveBeenCalled();
    });

    it('should_refuse_an_unknown_token_so_the_bot_falls_back_to_the_application_flow', async () => {
      repository.findOne.mockResolvedValue(null);

      await expect(
        service.linkTelegramChatByToken('nope', '999'),
      ).resolves.toBeNull();
    });
  });

  describe('linkTelegramChatByPhone', () => {
    it('should_bind_the_chat_to_the_only_active_account_with_that_number', async () => {
      const acc = buildAccount({ username: 'jane', phone: '+996509311322' });
      repository.find.mockResolvedValue([acc]);
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(data),
      );

      const result = await service.linkTelegramChatByPhone(
        '+996509311322',
        '12345',
        '@Jane_TG',
      );

      expect(result.outcome).toBe('linked');
      const linked = (result as { account: Account }).account;
      expect(linked.telegramChatId).toBe('12345');
      expect(linked.telegramUsername).toBe('jane_tg');
      // То же правило, что у входа: только действующие карточки.
      expect(repository.find).toHaveBeenCalledWith({
        where: { phone: '+996509311322', isActive: true },
      });
    });

    // Вернувшийся сотрудник: рядом с новой карточкой осталась выключенная
    // старая с тем же номером. Вход его пускает — привязка не должна отказывать.
    // Выключенная отсекается запросом, поэтому в выборку попадает только новая.
    it('should_ignore_the_disabled_old_card_of_a_returning_employee', async () => {
      const current = buildAccount({
        id: 2,
        username: 'jane_new',
        phone: '+996509311322',
        isActive: true,
      });
      repository.find.mockImplementation(
        ({ where }: { where: { isActive?: boolean } }) =>
          Promise.resolve(
            where.isActive === true
              ? [current]
              : [
                  buildAccount({
                    id: 1,
                    username: 'jane_old',
                    isActive: false,
                  }),
                  current,
                ],
          ),
      );
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(data),
      );

      const result = await service.linkTelegramChatByPhone(
        '+996509311322',
        '12345',
      );

      expect(result).toEqual({ outcome: 'linked', account: current });
      expect(current.telegramChatId).toBe('12345');
    });

    it('should_report_not_found_when_no_active_account_has_the_number', async () => {
      repository.find.mockResolvedValue([]);

      await expect(
        service.linkTelegramChatByPhone('+996500000000', '12345'),
      ).resolves.toEqual({ outcome: 'not_found' });
      expect(repository.save).not.toHaveBeenCalled();
    });

    it('should_refuse_when_two_active_cards_share_the_number', async () => {
      // Уникальность номера — свойство данных, а не схемы: на `phone` нет
      // уникального индекса. Выбрать одного наугад значит привязать чужой
      // Telegram к чужому профилю, поэтому не привязываем вовсе — и говорим
      // об этом отдельным исходом, а не «номер не нашёлся».
      repository.find.mockResolvedValue([
        buildAccount({ id: 1, username: 'jane' }),
        buildAccount({ id: 2, username: 'john' }),
      ]);

      await expect(
        service.linkTelegramChatByPhone('+996509311322', '12345'),
      ).resolves.toEqual({ outcome: 'ambiguous' });
      expect(repository.save).not.toHaveBeenCalled();
    });
  });

  // Ключ логина — Telegram-хэндл, а без него Instagram-логин. По нему
  // `/newpassword`, вход по номеру и Mini App находят логин, поэтому карточка,
  // севшая на чужой ключ, получает чужой пароль и чужие права. Запись обязана
  // отказать ДО любой мутации: позже `renameLogin` бросает уже после сохранения.
  describe('ключ логина не занимается чужим', () => {
    const activeLogin = (username: string) => ({
      id: 50,
      username,
      disabledAt: null,
    });

    describe('привязка Telegram', () => {
      it('should_refuse_a_handle_equal_to_the_login_of_another_person', async () => {
        const acc = buildAccount({ id: 1, username: 'attacker' });
        phoneHeldBy(acc);
        users.findByUsername.mockResolvedValue(activeLogin('victim_tg'));

        await expect(
          service.linkTelegramChatByPhone('+996509311322', '777', 'victim_tg'),
        ).rejects.toBeInstanceOf(LoginTakenException);
        expect(users.findByUsername).toHaveBeenCalledWith('victim_tg');
        expect(repository.save).not.toHaveBeenCalled();
        expect(users.renameLogin).not.toHaveBeenCalled();
        expect(acc.telegramChatId).toBeNull();
        expect(acc.telegramUsername).toBeNull();
      });

      it('should_refuse_a_handle_equal_to_the_key_of_another_card_without_a_login', async () => {
        repository.find.mockImplementation(({ where }: { where: unknown }) =>
          Promise.resolve(
            Array.isArray(where)
              ? [buildAccount({ id: 2, username: 'victim' })]
              : [buildAccount({ id: 1, username: 'attacker' })],
          ),
        );

        await expect(
          service.linkTelegramChatByPhone('+996509311322', '777', 'victim'),
        ).rejects.toBeInstanceOf(LoginTakenException);
        expect(repository.find).toHaveBeenCalledWith(loginKeyHoldersQuery);
        expect(users.findByUsername).toHaveBeenCalledWith('victim');
        expect(repository.save).not.toHaveBeenCalled();
      });

      it('should_normalise_the_handle_before_comparing', async () => {
        phoneHeldBy(buildAccount({ id: 1, username: 'attacker' }));
        users.findByUsername.mockResolvedValue(activeLogin('victim_tg'));

        await expect(
          service.linkTelegramChatByPhone('+996509311322', '777', '@Victim_TG'),
        ).rejects.toBeInstanceOf(LoginTakenException);
        expect(users.findByUsername).toHaveBeenCalledWith('victim_tg');
      });

      // Перенос логина (`renameLogin`) отказывает и на отключённый — значит и
      // привязка, иначе 409 прилетел бы уже после записи карточки.
      it('should_refuse_the_disabled_login_of_a_removed_employee', async () => {
        phoneHeldBy(buildAccount({ id: 1, username: 'newcomer' }));
        users.findByUsername.mockResolvedValue({
          ...activeLogin('gone_tg'),
          disabledAt: new Date('2026-01-01T00:00:00Z'),
        });

        await expect(
          service.linkTelegramChatByPhone('+996509311322', '777', 'gone_tg'),
        ).rejects.toBeInstanceOf(LoginTakenException);
        expect(repository.save).not.toHaveBeenCalled();
      });

      it('should_keep_the_one_time_token_alive_when_refused', async () => {
        const now = new Date('2026-08-19T10:00:00Z');
        const acc = buildAccount({
          id: 1,
          username: 'attacker',
          telegramLinkToken: 'tok',
          telegramLinkTokenExpiresAt: new Date('2026-08-19T10:20:00Z'),
        });
        repository.findOne.mockResolvedValue(acc);
        users.findByUsername.mockResolvedValue(activeLogin('victim_tg'));

        await expect(
          service.linkTelegramChatByToken('tok', '777', 'victim_tg', now),
        ).rejects.toBeInstanceOf(LoginTakenException);
        // Токен гасится тем же сохранением, а его не было — ссылка жива, и
        // человек сможет привязаться, сменив хэндл.
        expect(repository.save).not.toHaveBeenCalled();
      });

      it('should_link_when_the_handle_is_already_its_own_key', async () => {
        const acc = buildAccount({
          id: 1,
          username: 'jane',
          telegramUsername: 'jane_tg',
        });
        phoneHeldBy(acc);
        repository.save.mockImplementation((data: Account) =>
          Promise.resolve(data),
        );

        const result = await service.linkTelegramChatByPhone(
          '+996509311322',
          '777',
          'Jane_TG',
        );

        expect(result.outcome).toBe('linked');
        expect(users.findByUsername).not.toHaveBeenCalled();
        expect(repository.find).toHaveBeenCalledTimes(1);
      });

      it('should_link_without_a_check_when_telegram_sends_no_handle', async () => {
        const acc = buildAccount({ id: 1, username: 'jane' });
        phoneHeldBy(acc);
        repository.save.mockImplementation((data: Account) =>
          Promise.resolve(data),
        );

        const result = await service.linkTelegramChatByPhone(
          '+996509311322',
          '777',
        );

        expect(result.outcome).toBe('linked');
        expect(users.findByUsername).not.toHaveBeenCalled();
        expect(acc.telegramChatId).toBe('777');
      });

      // Склейки, оставшиеся в данных до проверки: карточка, чей ключ уже делит
      // двойник, перепривязывается с тем же хэндлом — ключ не меняется, и
      // проверять нечего.
      it('should_relink_a_card_whose_key_a_legacy_twin_shares', async () => {
        const acc = buildAccount({
          id: 1,
          username: 'jane',
          telegramUsername: 'shared_tg',
        });
        repository.find.mockImplementation(({ where }: { where: unknown }) =>
          Promise.resolve(
            Array.isArray(where)
              ? [acc, buildAccount({ id: 2, telegramUsername: 'shared_tg' })]
              : [acc],
          ),
        );
        users.findByUsername.mockResolvedValue(activeLogin('shared_tg'));
        repository.save.mockImplementation((data: Account) =>
          Promise.resolve(data),
        );

        const result = await service.linkTelegramChatByPhone(
          '+996509311322',
          '777',
          'shared_tg',
        );

        expect(result.outcome).toBe('linked');
        expect(users.findByUsername).not.toHaveBeenCalled();
      });
    });

    describe('заведение карточки', () => {
      beforeEach(() => {
        repository.findOne.mockResolvedValue(null);
        repository.create.mockImplementation((data: Partial<Account>) => data);
        repository.save.mockImplementation((data: Account) =>
          Promise.resolve(buildAccount(data)),
        );
      });

      // Заявка с сайта с Instagram-логином, равным чужому Telegram-хэндлу:
      // `assertUsernameIsFree` его не видит, а `ensureLoginUser` на живой логин
      // молча ничего не делает — пароль заявителя лёг бы на логин жертвы.
      it('should_refuse_a_username_equal_to_the_telegram_key_of_another_card', async () => {
        loginKeyHeldBy(buildAccount({ id: 2, telegramUsername: 'v_tg' }));

        await expect(
          service.create({ username: 'V_TG', phone: '+996509311322' }),
        ).rejects.toBeInstanceOf(LoginTakenException);
        expect(repository.find).toHaveBeenCalledWith(loginKeyHoldersQuery);
        expect(users.findByUsername).toHaveBeenCalledWith('v_tg');
        expect(repository.manager.transaction).not.toHaveBeenCalled();
        expect(users.ensureLoginUser).not.toHaveBeenCalled();
      });

      it('should_refuse_a_username_equal_to_a_live_login_without_a_card', async () => {
        users.findByUsername.mockResolvedValue(activeLogin('admin'));

        await expect(
          service.create({ username: 'admin', phone: '+996509311322' }),
        ).rejects.toBeInstanceOf(LoginTakenException);
        expect(repository.manager.transaction).not.toHaveBeenCalled();
        expect(users.ensureLoginUser).not.toHaveBeenCalled();
      });

      it('should_check_the_telegram_handle_when_the_card_comes_with_one', async () => {
        users.findByUsername.mockResolvedValue(activeLogin('victim_tg'));

        await expect(
          service.create({
            username: 'newcomer',
            phone: '+996509311322',
            telegramUsername: 'victim_tg',
          }),
        ).rejects.toBeInstanceOf(LoginTakenException);
        expect(users.findByUsername).toHaveBeenCalledWith('victim_tg');
      });

      // Админские пути (`POST /accounts`, `/add`) по умолчанию перевыдают
      // отключённый логин удалённого человека — вернувшийся сотрудник.
      it('should_reissue_the_disabled_login_of_a_removed_employee', async () => {
        users.findByUsername.mockResolvedValue({
          ...activeLogin('gone'),
          disabledAt: new Date('2026-01-01T00:00:00Z'),
        });

        await service.create({ username: 'gone', phone: '+996509311322' });

        expect(users.ensureLoginUser).toHaveBeenCalledWith('gone');
      });

      // Одобрение публичной заявки перевыдачу запрещает: ожившая строка
      // `user` отдала бы заявителю задачи, чаты и push-подписки ушедшего.
      it('should_refuse_the_disabled_login_when_reissue_is_not_allowed', async () => {
        users.findByUsername.mockResolvedValue({
          ...activeLogin('gone'),
          disabledAt: new Date('2026-01-01T00:00:00Z'),
        });

        await expect(
          service.create(
            { username: 'gone', phone: '+996509311322' },
            undefined,
            { allowDisabledLogin: false },
          ),
        ).rejects.toBeInstanceOf(LoginTakenException);
        expect(repository.manager.transaction).not.toHaveBeenCalled();
        expect(users.ensureLoginUser).not.toHaveBeenCalled();
      });

      it('should_create_on_a_free_key_when_reissue_is_not_allowed', async () => {
        await service.create(
          { username: 'fresh', phone: '+996509311322' },
          undefined,
          { allowDisabledLogin: false },
        );

        expect(users.ensureLoginUser).toHaveBeenCalledWith('fresh');
      });

      it('should_answer_with_409_and_a_code', () => {
        const error = new LoginTakenException('v_tg');

        expect(error).toBeInstanceOf(ConflictException);
        expect(error.getResponse()).toEqual({
          statusCode: 409,
          code: 'LOGIN_TAKEN',
          message: 'Логин "v_tg" уже занят другим сотрудником',
        });
      });
    });

    describe('правка карточки', () => {
      it('should_refuse_renaming_to_a_taken_key_before_writing', async () => {
        repository.findOne.mockResolvedValueOnce(
          buildAccount({ id: 1, username: 'john' }),
        );
        users.findByUsername.mockResolvedValue(activeLogin('owner_tg'));

        await expect(
          service.update(1, { username: 'owner_tg' }),
        ).rejects.toBeInstanceOf(LoginTakenException);
        expect(repository.save).not.toHaveBeenCalled();
        expect(users.renameLogin).not.toHaveBeenCalled();
      });

      it('should_refuse_renaming_to_the_key_of_another_card', async () => {
        repository.findOne.mockResolvedValueOnce(
          buildAccount({ id: 1, username: 'john' }),
        );
        loginKeyHeldBy(buildAccount({ id: 2, telegramUsername: 'jane_tg' }));

        await expect(
          service.update(1, { username: 'jane_tg' }),
        ).rejects.toBeInstanceOf(LoginTakenException);
        expect(repository.save).not.toHaveBeenCalled();
      });

      it('should_not_check_when_the_card_has_telegram_and_the_key_stays', async () => {
        repository.findOne.mockResolvedValueOnce(
          buildAccount({
            id: 1,
            username: 'john',
            telegramUsername: 'john_tg',
          }),
        );
        repository.save.mockImplementation((data: Account) =>
          Promise.resolve(data),
        );

        const result = await service.update(1, { username: 'john.new' });

        expect(result.username).toBe('john.new');
        expect(users.findByUsername).not.toHaveBeenCalled();
      });

      // Склейка из старых данных: ключ карточки уже делит двойник, и логин под
      // ним есть. Правка ФИО, телефона, кабинета ключ не трогает и падать на
      // чужом двойнике не должна.
      it('should_edit_other_fields_of_a_card_whose_key_a_legacy_twin_shares', async () => {
        repository.findOne.mockResolvedValueOnce(
          buildAccount({ id: 1, username: 'john', telegramUsername: 'shared' }),
        );
        loginKeyHeldBy(buildAccount({ id: 2, telegramUsername: 'shared' }));
        users.findByUsername.mockResolvedValue(activeLogin('shared'));
        repository.save.mockImplementation((data: Account) =>
          Promise.resolve(data),
        );
        cabinets.exists.mockResolvedValue(true);

        const result = await service.update(1, {
          fullName: 'John Doe',
          phone: '+996700123456',
          cabinetId: 4,
        });

        expect(result.fullName).toBe('John Doe');
        expect(users.findByUsername).not.toHaveBeenCalled();
        expect(repository.find).not.toHaveBeenCalledWith(
          expect.objectContaining({ where: expect.any(Array) as unknown }),
        );
      });
    });
  });

  describe('findOne', () => {
    it('should_return_account_when_found', async () => {
      const account = buildAccount();
      repository.findOne.mockResolvedValue(account);

      await expect(service.findOne(1)).resolves.toBe(account);
    });

    it('should_throw_not_found_when_missing', async () => {
      repository.findOne.mockResolvedValue(null);

      await expect(service.findOne(99)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    // Пересадка меняет, чью переписку человек видит, — открытые вкладки чата
    // узнают об этом из события, а не после перезагрузки.
    it('should_seat_the_employee_and_announce_it_to_the_chat', async () => {
      const account = buildAccount({ username: 'john', cabinetId: null });
      repository.findOne.mockResolvedValueOnce(account);
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(data),
      );
      cabinets.exists.mockResolvedValue(true);

      const result = await service.update(1, { cabinetId: 4 });

      expect(result.cabinetId).toBe(4);
      expect(events.emit).toHaveBeenCalledWith(CHAT_MEMBER_CHANGED, {
        loginUsernames: ['john'],
      });
    });

    it('should_reject_a_cabinet_that_does_not_exist', async () => {
      repository.findOne.mockResolvedValueOnce(buildAccount());
      cabinets.exists.mockResolvedValue(false);

      await expect(service.update(1, { cabinetId: 99 })).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(repository.save).not.toHaveBeenCalled();
    });

    it('should_not_announce_anything_when_the_cabinet_stays_the_same', async () => {
      const account = buildAccount({ cabinetId: 4 });
      repository.findOne.mockResolvedValueOnce(account);
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(data),
      );

      await service.update(1, { fullName: 'John Doe' });

      expect(events.emit).not.toHaveBeenCalled();
    });

    it('should_refuse_changing_the_phone_to_one_of_another_active_employee', async () => {
      repository.findOne.mockResolvedValueOnce(buildAccount({ id: 1 }));
      repository.find.mockResolvedValue([buildAccount({ id: 2 })]);

      await expect(
        service.update(1, { phone: '+996700111222' }),
      ).rejects.toBeInstanceOf(PhoneTakenException);
      expect(repository.save).not.toHaveBeenCalled();
    });

    it('should_refuse_enabling_a_card_whose_phone_another_active_employee_has', async () => {
      repository.findOne.mockResolvedValueOnce(
        buildAccount({ id: 1, isActive: false }),
      );
      repository.find.mockResolvedValue([buildAccount({ id: 2 })]);

      await expect(
        service.update(1, { isActive: true }),
      ).rejects.toBeInstanceOf(PhoneTakenException);
      expect(repository.save).not.toHaveBeenCalled();
    });

    // Дубль уже лежит в данных — правка прочих полей не должна падать на том,
    // чего она не меняла.
    it('should_not_check_the_phone_when_neither_it_nor_the_status_changes', async () => {
      repository.findOne.mockResolvedValueOnce(buildAccount({ id: 1 }));
      repository.find.mockResolvedValue([buildAccount({ id: 2 })]);
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(data),
      );

      const result = await service.update(1, {
        fullName: 'John Doe',
        phone: '+996509311322',
        isActive: true,
      });

      expect(result.fullName).toBe('John Doe');
      expect(repository.find).not.toHaveBeenCalled();
    });

    it('should_keep_its_own_phone_free_for_itself', async () => {
      repository.findOne.mockResolvedValueOnce(
        buildAccount({ id: 1, isActive: false }),
      );
      repository.find.mockResolvedValue([buildAccount({ id: 1 })]);
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(data),
      );

      const result = await service.update(1, { isActive: true });

      expect(result.isActive).toBe(true);
    });

    it('should_apply_changed_fields', async () => {
      const account = buildAccount({ fullName: null, isActive: true });
      repository.findOne.mockResolvedValueOnce(account); // findOne(id)
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(data),
      );

      const result = await service.update(1, {
        fullName: 'John Doe',
        isActive: false,
      });

      expect(result.fullName).toBe('John Doe');
      expect(result.isActive).toBe(false);
    });

    it('should_update_the_contractor_flag_when_provided', async () => {
      const account = buildAccount();
      repository.findOne.mockResolvedValueOnce(account);
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(data),
      );

      const result = await service.update(1, {
        isContractor: true,
      });

      expect(result).toHaveProperty('isContractor', true);
    });

    it('should_reject_a_contractor_outside_the_central_office', async () => {
      const account = buildAccount({ pssiName: 'ПССИ Нарын' });
      repository.findOne.mockResolvedValueOnce(account);

      await expect(
        service.update(1, { isContractor: true }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repository.save).not.toHaveBeenCalled();
    });

    it('should_clear_the_flag_when_a_contractor_moves_to_a_district', async () => {
      const account = buildAccount({ isContractor: true });
      repository.findOne.mockResolvedValueOnce(account);
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(data),
      );

      const result = await service.update(1, { pssiName: 'ПССИ Нарын' });

      expect(result.isContractor).toBe(false);
    });

    // Перевод в другое подразделение или на другую должность — это переезд
    // на другое место дерева. Подбору сообщается, какое место карточка
    // занимает В БАЗЕ: от этого зависит, остаётся ли она на нём. Снятие
    // должности снимает и с дерева.
    it('should_move_the_account_to_the_position_matching_its_new_fields', async () => {
      const account = buildAccount({
        pssiName: 'ПССИ Нарын',
        position: 'Инспектор',
        positionId: 7,
      });
      repository.findOne.mockResolvedValue(account);
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(data),
      );
      resolvePosition.mockResolvedValue(9);

      const moved = await service.update(1, { pssiName: 'ПССИ Ош' });
      expect(resolvePosition).toHaveBeenCalledWith(
        positions,
        { positionId: 7 },
        'ПССИ Ош',
        'Инспектор',
      );
      expect(moved.positionId).toBe(9);

      resolvePosition.mockResolvedValue(null);
      const dropped = await service.update(1, { position: '' });
      expect(dropped.positionId).toBeNull();
    });

    it('should_update_phone_when_provided', async () => {
      const account = buildAccount({ phone: '+996509311322' });
      repository.findOne.mockResolvedValueOnce(account);
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(data),
      );

      const result = await service.update(1, { phone: '+996700123456' });

      expect(result.phone).toBe('+996700123456');
    });

    it('should_throw_conflict_when_renaming_to_taken_username', async () => {
      const account = buildAccount({ username: 'john' });
      repository.findOne
        .mockResolvedValueOnce(account) // findOne(id)
        .mockResolvedValueOnce(buildAccount({ id: 2, username: 'jane' })); // username check

      await expect(
        service.update(1, { username: 'jane' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('remove', () => {
    it('should_remove_existing_account', async () => {
      const account = buildAccount();
      repository.findOne.mockResolvedValue(account);
      repository.find.mockResolvedValue([]);
      repository.remove.mockResolvedValue(account);

      await service.remove(1);

      expect(repository.remove).toHaveBeenCalledWith(account);
    });

    // Иначе открытая сессия удалённого сотрудника продолжает работать: JWT
    // проверяет логин, а тот жив.
    it('should_disable_the_login_so_the_open_session_dies', async () => {
      const account = buildAccount({
        username: 'ivan',
        telegramUsername: null,
      });
      repository.findOne.mockResolvedValueOnce(account); // findOne(id)
      // findByLoginUsername → логин больше ничей
      repository.find.mockResolvedValue([]);
      repository.remove.mockResolvedValue(account);

      await service.remove(1);

      expect(users.disableLogin).toHaveBeenCalledWith('ivan');
      // Сокеты чата закрываются тем же событием, что и пересадка.
      expect(events.emit).toHaveBeenCalledWith(CHAT_MEMBER_CHANGED, {
        loginUsernames: ['ivan'],
      });
    });

    it('should_keep_the_login_when_another_account_still_uses_it', async () => {
      const account = buildAccount({
        username: 'ivan',
        telegramUsername: 'boss',
      });
      const other = buildAccount({
        id: 2,
        username: 'petr',
        telegramUsername: 'boss',
      });
      repository.findOne.mockResolvedValueOnce(account); // findOne(id)
      // findByLoginUsername → логин занят другим живым аккаунтом
      repository.find.mockResolvedValue([other]);
      repository.remove.mockResolvedValue(account);

      await service.remove(1);

      expect(users.disableLogin).not.toHaveBeenCalled();
    });
  });

  describe('findAllWithRoles', () => {
    it('should_default_to_user_and_apply_login_roles_by_username', async () => {
      repository.find.mockResolvedValue([
        buildAccount({ id: 1, username: 'nologin' }),
        buildAccount({
          id: 2,
          username: 'tg_person',
          telegramUsername: 'boss',
        }),
        buildAccount({ id: 3, username: 'iguser' }),
      ]);
      users.findAll.mockResolvedValue([
        { username: 'boss', role: 'admin' },
        { username: 'iguser', role: 'admin' },
      ]);

      const result = await service.findAllWithRoles(true);

      // No login → default 'user'.
      expect(result[0].role).toBe('user');
      // Matched by Telegram username → admin.
      expect(result[1].role).toBe('admin');
      // Matched by Instagram username (no Telegram) → admin.
      expect(result[2].role).toBe('admin');
    });
  });

  describe('setRole', () => {
    it('should_provision_login_by_instagram_username_when_no_telegram', async () => {
      repository.findOne.mockResolvedValue(
        buildAccount({ id: 7, username: 'ivan', telegramUsername: null }),
      );
      users.findByUsername.mockResolvedValue(null);

      const result = await service.setRole(7, 'admin', 1);

      expect(users.setRoleByUsername).toHaveBeenCalledWith('ivan', 'admin');
      expect(result.role).toBe('admin');
    });

    it('should_key_the_login_by_telegram_username_when_present', async () => {
      repository.findOne.mockResolvedValue(
        buildAccount({ id: 8, username: 'ivan', telegramUsername: 'ivan_tg' }),
      );
      users.findByUsername.mockResolvedValue(null);

      await service.setRole(8, 'user', 1);

      expect(users.setRoleByUsername).toHaveBeenCalledWith('ivan_tg', 'user');
    });

    it('should_block_changing_your_own_role', async () => {
      repository.findOne.mockResolvedValue(
        buildAccount({ id: 9, username: 'me' }),
      );
      users.findByUsername.mockResolvedValue({ id: 42, username: 'me' });

      await expect(service.setRole(9, 'user', 42)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(users.setRoleByUsername).not.toHaveBeenCalled();
    });

    // Страница «Пользователи» ходит именно сюда, а не в /users/:id/role, так
    // что запрет, поставленный только там, оставил бы этот путь открытым.
    it('should_ask_whether_the_target_is_the_owner_before_touching_the_role', async () => {
      repository.findOne.mockResolvedValue(
        buildAccount({ id: 7, username: 'ivan', telegramUsername: 'ivan_tg' }),
      );
      users.findByUsername.mockResolvedValue({ id: 3, username: 'ivan_tg' });
      users.assertNotOwnerByUsername.mockRejectedValue(
        new ForbiddenException('владелец'),
      );

      await expect(service.setRole(7, 'user', 42)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(users.assertNotOwnerByUsername).toHaveBeenCalledWith(
        'ivan_tg',
        'Изменить роль',
      );
      expect(users.setRoleByUsername).not.toHaveBeenCalled();
    });
  });

  describe('remove — владелец', () => {
    // Удаление сотрудника гасит его логин: для владельца это то же понижение,
    // просто через другую кнопку.
    it('should_refuse_to_delete_the_owner_and_keep_the_row', async () => {
      repository.findOne.mockResolvedValue(
        buildAccount({ id: 7, username: 'owner' }),
      );
      users.assertNotOwnerByUsername.mockRejectedValue(
        new ForbiddenException('владелец'),
      );

      await expect(service.remove(7)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(repository.remove).not.toHaveBeenCalled();
      expect(users.disableLogin).not.toHaveBeenCalled();
    });
  });

  describe('refreshSubscription', () => {
    it('should_persist_subscribed_status_from_instagram_check', async () => {
      const account = buildAccount({ username: 'john', isSubscribed: null });
      repository.findOne.mockResolvedValue(account);
      settings.get.mockReturnValue('ssi.gp.kg');
      instagram.isFollowerOf.mockResolvedValue(true);
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(data),
      );

      const result = await service.refreshSubscription(1);

      expect(instagram.isFollowerOf).toHaveBeenCalledWith('ssi.gp.kg', 'john');
      expect(result.isSubscribed).toBe(true);
      expect(result.subscriptionCheckedAt).toBeInstanceOf(Date);
    });

    it('should_persist_not_subscribed_when_check_is_false', async () => {
      repository.findOne.mockResolvedValue(buildAccount({ username: 'john' }));
      settings.get.mockReturnValue('ssi.gp.kg');
      instagram.isFollowerOf.mockResolvedValue(false);
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(data),
      );

      const result = await service.refreshSubscription(1);
      expect(result.isSubscribed).toBe(false);
    });

    it('should_throw_when_target_not_configured', async () => {
      repository.findOne.mockResolvedValue(buildAccount());
      settings.get.mockReturnValue('');

      await expect(service.refreshSubscription(1)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(instagram.isFollowerOf).not.toHaveBeenCalled();
    });
  });

  describe('ensureLogin provisioning (via create)', () => {
    // Телефон есть у каждой карточки — значит и логин нужен каждой: иначе
    // новому сотруднику без Telegram нельзя назначить роль до первого входа.
    it('should_provision_a_login_even_without_telegram', async () => {
      repository.findOne.mockResolvedValue(null);
      repository.create.mockImplementation((data: Partial<Account>) => data);
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(buildAccount({ ...data, telegramUsername: null })),
      );

      await service.create({ username: 'ivan', phone: '+996509311322' });

      // Keyed by the Instagram handle, since there is no Telegram username.
      expect(users.ensureLoginUser).toHaveBeenCalledWith('ivan');
    });

    it('should_key_the_login_by_telegram_handle_when_telegram_exists', async () => {
      repository.findOne.mockResolvedValue(null);
      repository.create.mockImplementation((data: Partial<Account>) => data);
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(buildAccount(data)),
      );

      await service.create({
        username: 'ivan',
        phone: '+996509311322',
        telegramUsername: 'ivan_tg',
      });

      expect(users.ensureLoginUser).toHaveBeenCalledWith('ivan_tg');
    });
  });

  describe('findLoginUsernameByPhone', () => {
    it('should_return_the_instagram_login_for_a_single_active_match', async () => {
      repository.find.mockResolvedValue([
        buildAccount({ username: 'ivan', telegramUsername: null }),
      ]);

      await expect(
        service.findLoginUsernameByPhone('+996509311322'),
      ).resolves.toBe('ivan');
      expect(repository.find).toHaveBeenCalledWith({
        where: { phone: '+996509311322', isActive: true },
      });
    });

    it('should_prefer_the_telegram_handle_as_the_login_username', async () => {
      repository.find.mockResolvedValue([
        buildAccount({ username: 'ivan', telegramUsername: 'ivan_tg' }),
      ]);

      await expect(
        service.findLoginUsernameByPhone('+996509311322'),
      ).resolves.toBe('ivan_tg');
    });

    // Номер только у выключенной карточки отбирается запросом: `isActive` в
    // условии, а не фильтр после выборки.
    it('should_return_null_when_no_active_account_matches', async () => {
      repository.find.mockResolvedValue([]);

      await expect(
        service.findLoginUsernameByPhone('+996509311322'),
      ).resolves.toBeNull();
    });

    // Войти в чужой профиль хуже, чем не войти.
    it('should_return_null_when_two_active_accounts_share_the_phone', async () => {
      repository.find.mockResolvedValue([
        buildAccount({ id: 1, username: 'a' }),
        buildAccount({ id: 2, username: 'b' }),
      ]);

      await expect(
        service.findLoginUsernameByPhone('+996509311322'),
      ).resolves.toBeNull();
    });
  });

  describe('hasActiveWithPhone', () => {
    it('should_ask_only_about_active_accounts', async () => {
      repository.exists.mockResolvedValue(true);

      await expect(service.hasActiveWithPhone('+996509311322')).resolves.toBe(
        true,
      );
      expect(repository.exists).toHaveBeenCalledWith({
        where: { phone: '+996509311322', isActive: true },
      });
    });
  });

  describe('findByLoginUsername', () => {
    it('should_resolve_by_telegram_username_first', async () => {
      const account = buildAccount({ telegramUsername: 'john_tg' });
      repository.find.mockResolvedValueOnce([account]);

      const result = await service.findByLoginUsername('John_TG');

      expect(repository.find).toHaveBeenCalledWith({
        where: { telegramUsername: 'john_tg' },
      });
      expect(result).toBe(account);
    });

    it('should_fall_back_to_instagram_only_when_telegram_is_null', async () => {
      const account = buildAccount({
        username: 'john',
        telegramUsername: null,
      });
      repository.find
        .mockResolvedValueOnce([]) // no telegram match
        .mockResolvedValueOnce([account]); // instagram + telegram IS NULL

      const result = await service.findByLoginUsername('john');

      // The fallback MUST guard on telegramUsername IS NULL so an account whose
      // Instagram coincides with this handle but whose real login is a different
      // Telegram handle is not mis-resolved.
      expect(repository.find).toHaveBeenLastCalledWith({
        where: { username: 'john', telegramUsername: IsNull() },
      });
      expect(result).toBe(account);
    });

    it('should_refuse_when_the_handle_points_at_two_accounts', async () => {
      // Так и случилось на проде: тестовая карточка села на чужой Telegram, и
      // персональная ссылка привязки уходила ей, а не владельцу профиля. Отказ
      // виден человеку и чинится; тихая подмена — нет.
      repository.find.mockResolvedValueOnce([
        buildAccount({ id: 7, telegramUsername: 'john_tg' }),
        buildAccount({ id: 52, telegramUsername: 'john_tg' }),
      ]);

      await expect(service.findByLoginUsername('john_tg')).resolves.toBeNull();
    });

    it('should_refuse_when_the_instagram_fallback_is_ambiguous_too', async () => {
      repository.find
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([
          buildAccount({ id: 1, username: 'john' }),
          buildAccount({ id: 2, username: 'john' }),
        ]);

      await expect(service.findByLoginUsername('john')).resolves.toBeNull();
    });

    it('should_return_null_when_nobody_matches', async () => {
      repository.find.mockResolvedValue([]);

      await expect(service.findByLoginUsername('ghost')).resolves.toBeNull();
    });
  });

  describe('getMyProfile', () => {
    it('should_enrich_with_hasAvatar_true_when_a_photo_is_set', async () => {
      repository.find.mockResolvedValueOnce([
        buildAccount({ telegramUsername: 'john_tg', avatarMime: 'image/jpeg' }),
      ]);

      const result = await service.getMyProfile('john_tg');

      expect(result?.hasAvatar).toBe(true);
    });

    it('should_report_hasAvatar_false_when_no_photo', async () => {
      repository.find.mockResolvedValueOnce([
        buildAccount({ telegramUsername: 'john_tg', avatarMime: null }),
      ]);

      const result = await service.getMyProfile('john_tg');

      expect(result?.hasAvatar).toBe(false);
    });

    it('should_return_null_when_the_login_has_no_account', async () => {
      repository.find.mockResolvedValue([]);
      await expect(service.getMyProfile('admin')).resolves.toBeNull();
    });
  });

  describe('своё фото', () => {
    // Аккаунт резолвится из логина сессии, а не приходит идентификатором: этим
    // маршрутом нельзя тронуть чужую карточку даже опечаткой в адресе.
    it('should_save_the_photo_to_the_account_behind_the_login', async () => {
      const account = buildAccount({ id: 42, telegramUsername: 'john_tg' });
      repository.find.mockResolvedValueOnce([account]);
      repository.findOne.mockResolvedValue(account);

      await service.setMyAvatar('john_tg', Buffer.from([1, 2]), 'image/jpeg');

      expect(account.avatarMime).toBe('image/jpeg');
      expect(repository.save).toHaveBeenCalledWith({
        ...account,
        cabinetId: undefined,
      });
    });

    it('should_clear_the_photo_of_the_account_behind_the_login', async () => {
      const account = buildAccount({
        id: 42,
        telegramUsername: 'john_tg',
        avatarMime: 'image/jpeg',
      });
      repository.find.mockResolvedValueOnce([account]);
      repository.findOne.mockResolvedValue(account);

      await service.removeMyAvatar('john_tg');

      expect(account.avatarMime).toBeNull();
      expect(account.avatar).toBeNull();
    });

    // Служебный логин без карточки: ставить фото некуда, и тихо ничего не
    // делать значило бы соврать интерфейсу об успехе.
    it('should_refuse_when_the_login_has_no_account', async () => {
      repository.find.mockResolvedValue([]);

      await expect(
        service.setMyAvatar('admin', Buffer.from([1]), 'image/jpeg'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repository.save).not.toHaveBeenCalled();
    });
  });

  describe('create — командировка', () => {
    it('сохраняет сотрудника, заведённого уже откомандированным', async () => {
      repository.findOne.mockResolvedValue(null);
      repository.find.mockResolvedValue([]);
      repository.create.mockImplementation(
        (a: Partial<Account>) => a as Account,
      );
      repository.save.mockImplementation((a: Account) => Promise.resolve(a));

      await service.create({
        username: 'newcomer',
        phone: '+996700111222',
        pssiName: 'Центральный аппарат',
        secondedTo: 'ПССИ Нарын',
        secondedFrom: '2026-09-10',
      });

      expect(repository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          secondedTo: 'ПССИ Нарын',
          secondedFrom: '2026-09-10',
        }),
      );
    });

    it('отвергает командировку без даты отъезда при создании', async () => {
      repository.findOne.mockResolvedValue(null);
      repository.find.mockResolvedValue([]);
      repository.create.mockImplementation(
        (a: Partial<Account>) => a as Account,
      );

      await expect(
        service.create({
          username: 'newcomer',
          phone: '+996700111222',
          secondedTo: 'ПССИ Нарын',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repository.save).not.toHaveBeenCalled();
    });
  });

  describe('updateMyProfile', () => {
    it('should_apply_only_safe_personal_fields', async () => {
      const account = buildAccount({ telegramUsername: 'john_tg' });
      repository.find.mockResolvedValueOnce([account]);
      repository.save.mockImplementation((a: Account) => Promise.resolve(a));

      await service.updateMyProfile('john_tg', {
        fullName: 'Иван Иванов',
        pssiName: 'Маркетинг',
        position: 'SMM',
        birthDate: '1990-06-15',
        phone: '+996700111222',
      });

      expect(repository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          fullName: 'Иван Иванов',
          pssiName: 'Маркетинг',
          position: 'SMM',
          birthDate: '1990-06-15',
          phone: '+996700111222',
          // Identity / permission fields are never touched by self-edit.
          username: 'john',
          telegramUsername: 'john_tg',
          isActive: true,
        }),
      );
    });

    it('should_refuse_a_phone_that_another_active_employee_has', async () => {
      const account = buildAccount({ id: 1, telegramUsername: 'john_tg' });
      repository.find
        .mockResolvedValueOnce([account])
        .mockResolvedValueOnce([buildAccount({ id: 2 })]);

      await expect(
        service.updateMyProfile('john_tg', { phone: '+996700111222' }),
      ).rejects.toBeInstanceOf(PhoneTakenException);
      expect(repository.save).not.toHaveBeenCalled();
    });

    // Командировку сотрудник оформляет себе сам — так решил заказчик: кадровик
    // не всегда рядом, а работать в другом районе человек начинает сегодня.
    it('сохраняет командировку, оформленную самим сотрудником', async () => {
      const account = buildAccount({ telegramUsername: 'john_tg' });
      repository.find.mockResolvedValueOnce([account]);
      repository.save.mockImplementation((a: Account) => Promise.resolve(a));

      await service.updateMyProfile('john_tg', {
        secondedTo: 'ПССИ Нарын',
        secondedFrom: '2026-09-10',
        secondedUntil: '2026-09-20',
      });

      expect(repository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          secondedTo: 'ПССИ Нарын',
          secondedFrom: '2026-09-10',
          secondedUntil: '2026-09-20',
        }),
      );
    });

    it('снимает командировку пустыми значениями', async () => {
      const account = buildAccount({
        telegramUsername: 'john_tg',
        secondedTo: 'ПССИ Нарын',
        secondedFrom: '2026-09-10',
        secondedUntil: '2026-09-20',
      });
      repository.find.mockResolvedValueOnce([account]);
      repository.save.mockImplementation((a: Account) => Promise.resolve(a));

      await service.updateMyProfile('john_tg', {
        secondedTo: null,
        secondedFrom: null,
        secondedUntil: null,
      });

      expect(repository.save).toHaveBeenCalledWith(
        expect.objectContaining({ secondedTo: null, secondedFrom: null }),
      );
    });

    // Даты без места ничего не описывают: возвращать некого и неоткуда.
    it('отвергает даты без места командировки', async () => {
      const account = buildAccount({ telegramUsername: 'john_tg' });
      repository.find.mockResolvedValueOnce([account]);

      await expect(
        service.updateMyProfile('john_tg', { secondedFrom: '2026-09-10' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repository.save).not.toHaveBeenCalled();
    });

    // Частичный PATCH присылает одну дату — судить о ней можно только вместе с
    // тем, что уже лежит в базе.
    it('отвергает возвращение раньше отъезда, зная сохранённую дату отъезда', async () => {
      const account = buildAccount({
        telegramUsername: 'john_tg',
        secondedTo: 'ПССИ Нарын',
        secondedFrom: '2026-09-20',
      });
      repository.find.mockResolvedValueOnce([account]);

      await expect(
        service.updateMyProfile('john_tg', { secondedUntil: '2026-09-10' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repository.save).not.toHaveBeenCalled();
    });

    it('не пускает командировку в собственное подразделение', async () => {
      const account = buildAccount({ telegramUsername: 'john_tg' });
      repository.find.mockResolvedValueOnce([account]);

      await expect(
        service.updateMyProfile('john_tg', {
          secondedTo: account.pssiName,
          secondedFrom: '2026-09-10',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repository.save).not.toHaveBeenCalled();
    });

    it('should_404_when_the_login_has_no_account', async () => {
      repository.find.mockResolvedValue([]);

      await expect(
        service.updateMyProfile('admin', { fullName: 'X' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repository.save).not.toHaveBeenCalled();
    });
  });
  describe('findByTelegramChatId', () => {
    it('should_return_the_single_matching_account', async () => {
      const account = buildAccount({ id: 7, telegramChatId: '100' });
      repository.find.mockResolvedValue([account]);

      await expect(service.findByTelegramChatId('100')).resolves.toBe(account);
    });

    it('should_return_null_when_nobody_matches', async () => {
      repository.find.mockResolvedValue([]);

      await expect(service.findByTelegramChatId('100')).resolves.toBeNull();
    });

    // Уникального индекса на telegramChatId нет: взять произвольного из двух
    // значило бы записать чужой платёж на случайного человека.
    it('should_refuse_an_ambiguous_chat_id_rather_than_pick_one', async () => {
      repository.find.mockResolvedValue([
        buildAccount({ id: 7, telegramChatId: '100' }),
        buildAccount({ id: 8, telegramChatId: '100' }),
      ]);

      await expect(service.findByTelegramChatId('100')).resolves.toBeNull();
    });
  });
});
