import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { IsNull } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import { User } from './entities/user.entity';
import { UsersService } from './users.service';
import { RolesService } from '../roles/roles.service';
import { BCRYPT_ROUNDS } from '../common/password-hash.constants';
import {
  encryptAccountPassword,
  decryptAccountPassword,
} from '../common/account-password';

// `compare` и `hash` обёрнуты в mock с настоящей реализацией: свойства
// пространства имён модуля не переопределить через `jest.spyOn`, а считать
// вызовы bcrypt и подменять сбой хеширования нужно.
jest.mock('bcrypt', () => {
  const actual = jest.requireActual<typeof import('bcrypt')>('bcrypt');
  const compare = jest.fn<Promise<boolean>, [string | Buffer, string]>();
  compare.mockImplementation((data, encrypted) =>
    actual.compare(data, encrypted),
  );
  const hash = jest.fn<Promise<string>, [string | Buffer, string | number]>();
  hash.mockImplementation((data, saltOrRounds) =>
    actual.hash(data, saltOrRounds),
  );
  return { ...actual, compare, hash };
});

describe('UsersService', () => {
  let service: UsersService;
  let repo: {
    find: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    delete: jest.Mock;
    update: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let accountRepo: { find: jest.Mock; findOne: jest.Mock };

  beforeEach(async () => {
    repo = {
      find: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn((data: Partial<User>) => data),
      save: jest.fn((data: Partial<User>) =>
        Promise.resolve({ id: 1, ...data }),
      ),
      delete: jest.fn(),
      update: jest.fn(),
      createQueryBuilder: jest.fn(),
    };
    accountRepo = { find: jest.fn().mockResolvedValue([]), findOne: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: RolesService,
          useValue: {
            assertRoleExists: jest.fn().mockResolvedValue(undefined),
            assertNotLastRoleManager: jest.fn().mockResolvedValue(undefined),
            defaultRoleCode: jest.fn().mockResolvedValue('user'),
          },
        },
        { provide: getRepositoryToken(User), useValue: repo },
        { provide: getRepositoryToken(Account), useValue: accountRepo },
      ],
    }).compile();

    service = module.get(UsersService);
  });

  describe('findAssignable', () => {
    it('should_decorate_logins_with_the_account_full_name', async () => {
      repo.find.mockResolvedValue([
        { id: 1, username: 'ivan_tg' },
        { id: 2, username: 'petrov' },
        { id: 3, username: 'admin' },
      ]);
      accountRepo.find.mockResolvedValue([
        // Matched to its login by the Telegram handle.
        {
          username: 'ivanov_ig',
          telegramUsername: 'ivan_tg',
          fullName: 'Иван Иванов',
        },
        // Matched by the Instagram username (no Telegram).
        { username: 'petrov', telegramUsername: null, fullName: 'Пётр Петров' },
      ]);

      const result = await service.findAssignable();

      // The narrow user select keeps role/passwordHash/mustChangePassword out of
      // a response every authenticated user can read; disabled logins (deleted
      // employees) are not offered as assignees at all.
      expect(repo.find).toHaveBeenCalledWith({
        select: { id: true, username: true },
        where: { disabledAt: IsNull() },
      });

      const nameById = new Map(result.map((r) => [r.id, r.fullName]));
      expect(nameById.get(1)).toBe('Иван Иванов');
      expect(nameById.get(2)).toBe('Пётр Петров');
      // 'admin' has no account → null, so the UI falls back to the login.
      expect(nameById.get(3)).toBeNull();
    });

    it('should_order_by_the_shown_name', async () => {
      repo.find.mockResolvedValue([
        { id: 1, username: 'zzz' },
        { id: 2, username: 'aaa' },
      ]);
      accountRepo.find.mockResolvedValue([
        { username: 'zzz', telegramUsername: null, fullName: 'Яков' },
        { username: 'aaa', telegramUsername: null, fullName: 'Артур' },
      ]);

      const result = await service.findAssignable();

      const shown = result.map((r) => r.fullName ?? r.username);
      expect(shown).toEqual(
        [...shown].sort((a, b) => a.localeCompare(b, 'ru')),
      );
    });
  });

  describe('create', () => {
    it('should_normalize_username_hash_password_and_persist_when_free', async () => {
      repo.findOne.mockResolvedValue(null);

      // The create/save mocks echo the entity back, so the returned user carries
      // exactly what the service built — assert on that instead of mock.calls.
      const user = await service.create({
        username: '  Ivan  ',
        password: 'secret123',
        role: 'user',
      });

      expect(repo.findOne).toHaveBeenCalledWith({
        where: { username: 'ivan' },
      });
      expect(user.username).toBe('ivan');
      expect(user.role).toBe('user');
      expect(user.passwordHash).not.toBe('secret123');
      await expect(
        bcrypt.compare('secret123', user.passwordHash),
      ).resolves.toBe(true);
      expect(user.id).toBe(1);
    });

    it('should_throw_conflict_when_username_taken', async () => {
      repo.findOne.mockResolvedValue({ id: 9, username: 'ivan' });

      await expect(
        service.create({
          username: 'ivan',
          password: 'secret123',
          role: 'user',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(repo.save).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('should_delete_when_user_exists', async () => {
      repo.delete.mockResolvedValue({ affected: 1 });

      await expect(service.remove(5)).resolves.toBeUndefined();
      expect(repo.delete).toHaveBeenCalledWith(5);
    });

    it('should_throw_not_found_when_user_missing', async () => {
      repo.delete.mockResolvedValue({ affected: 0 });

      await expect(service.remove(5)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('findAll', () => {
    it('should_list_users_oldest_first', async () => {
      repo.find.mockResolvedValue([{ id: 1 }]);

      const users = await service.findAll();

      expect(repo.find).toHaveBeenCalledWith({ order: { createdAt: 'ASC' } });
      expect(users).toHaveLength(1);
    });
  });

  describe('ensureLoginUser', () => {
    it('should_create_a_default_login_when_none_exists', async () => {
      repo.findOne.mockResolvedValue(null);
      let saved: Partial<User> | undefined;
      repo.save.mockImplementation((data: Partial<User>) => {
        saved = data;
        return Promise.resolve(data);
      });

      await service.ensureLoginUser('  Ivan_TG  ');

      expect(repo.findOne).toHaveBeenCalledWith({
        where: { username: 'ivan_tg' },
      });
      expect(saved?.username).toBe('ivan_tg');
      expect(saved?.role).toBe('user');
      expect(saved?.mustChangePassword).toBe(true);
      await expect(
        bcrypt.compare('123456', saved?.passwordHash ?? ''),
      ).resolves.toBe(true);
    });

    it('should_do_nothing_when_a_login_already_exists', async () => {
      repo.findOne.mockResolvedValue({
        id: 5,
        username: 'ivan_tg',
        disabledAt: null,
      });

      await service.ensureLoginUser('ivan_tg');

      expect(repo.save).not.toHaveBeenCalled();
      expect(repo.update).not.toHaveBeenCalled();
    });

    // Отключённый логин принадлежал удалённому человеку. Тот же ключ может
    // достаться другому — унаследовать чужой пароль и роль он не должен, а
    // остаться навсегда запертым тем более.
    it('should_reissue_a_disabled_login_from_scratch', async () => {
      repo.findOne.mockResolvedValue({
        id: 5,
        username: 'ivan_tg',
        role: 'admin',
        disabledAt: new Date('2026-08-12T00:00:00.000Z'),
      });

      await service.ensureLoginUser('ivan_tg');

      const [criteria, patch] = repo.update.mock.calls[0] as [
        { id: number },
        Partial<User>,
      ];
      expect(criteria).toEqual({ id: 5 });
      expect(patch.disabledAt).toBeNull();
      expect(patch.role).toBe('user');
      expect(patch.mustChangePassword).toBe(true);
      await expect(
        bcrypt.compare('123456', patch.passwordHash ?? ''),
      ).resolves.toBe(true);
    });

    it('should_do_nothing_for_an_empty_username', async () => {
      await service.ensureLoginUser('   ');

      expect(repo.findOne).not.toHaveBeenCalled();
      expect(repo.save).not.toHaveBeenCalled();
    });
  });

  // Пароль человек выбирает при подаче заявки; при одобрении готовый хэш
  // переносится на логин, и мастер первого входа ему уже не показывается.
  // Каждый отказ входа стоит ровно одну проверку bcrypt с хешем тех же раундов:
  // по времени ответа не видно ни «номер не заведён», ни «логин не заводился —
  // пароль временный».
  describe('проверка пароля при входе', () => {
    const ROUNDS_PREFIX = `$2b$${String(BCRYPT_ROUNDS).padStart(2, '0')}$`;
    const compare = bcrypt.compare as unknown as jest.Mock;
    let findWithPassword: jest.SpyInstance;
    let ensureLogin: jest.SpyInstance;

    const activeUser = async (password: string): Promise<User> =>
      ({
        id: 7,
        username: 'ivan',
        role: 'user',
        mustChangePassword: false,
        disabledAt: null,
        passwordHash: await bcrypt.hash(password, 4),
      }) as User;

    beforeEach(() => {
      compare.mockClear();
      findWithPassword = jest.spyOn(service, 'findByUsernameWithPassword');
      ensureLogin = jest
        .spyOn(service, 'ensureLoginUser')
        .mockResolvedValue(undefined);
    });

    const comparedHash = (call: number): string =>
      (compare.mock.calls[call] as [string, string])[1];

    it('should_spend_one_compare_against_a_same_rounds_hash', async () => {
      await service.spendPasswordCheck('anything');

      expect(compare).toHaveBeenCalledTimes(1);
      expect(comparedHash(0).startsWith(ROUNDS_PREFIX)).toBe(true);
    });

    // Сбой хеширования временного пароля не должен застревать в кеше: иначе
    // каждый вход без логина падал бы до перезапуска процесса.
    it('should_retry_hashing_the_temporary_password_after_a_failure', async () => {
      const hash = bcrypt.hash as unknown as jest.Mock;
      hash.mockRejectedValueOnce(new Error('bcrypt unavailable'));

      await expect(service.spendPasswordCheck('anything')).rejects.toThrow(
        'bcrypt unavailable',
      );
      await expect(
        service.spendPasswordCheck('anything'),
      ).resolves.toBeUndefined();

      expect(compare).toHaveBeenCalledTimes(1);
      expect(comparedHash(0).startsWith(ROUNDS_PREFIX)).toBe(true);
    });

    it('should_return_the_user_when_the_password_matches', async () => {
      const user = await activeUser('right');
      findWithPassword.mockResolvedValue(user);

      await expect(service.verifyLoginPassword('ivan', 'right')).resolves.toBe(
        user,
      );
      expect(compare).toHaveBeenCalledTimes(1);
      expect(ensureLogin).not.toHaveBeenCalled();
    });

    it('should_refuse_a_wrong_password_with_one_compare', async () => {
      findWithPassword.mockResolvedValue(await activeUser('right'));

      await expect(
        service.verifyLoginPassword('ivan', 'wrong'),
      ).resolves.toBeNull();
      expect(compare).toHaveBeenCalledTimes(1);
    });

    // Логин ещё не заведён: прежде он заводился до проверки, и свежий хеш
    // удваивал время отказа. Теперь отказ — одна проверка и ничего не пишется.
    it('should_refuse_a_missing_login_with_one_compare_and_no_provisioning', async () => {
      findWithPassword.mockResolvedValue(null);

      await expect(
        service.verifyLoginPassword('ivan', 'wrong'),
      ).resolves.toBeNull();
      expect(compare).toHaveBeenCalledTimes(1);
      expect(comparedHash(0).startsWith(ROUNDS_PREFIX)).toBe(true);
      expect(ensureLogin).not.toHaveBeenCalled();
    });

    // Неудачная попытка не должна сбрасывать отключённому логину пароль и роль.
    it('should_refuse_a_disabled_login_without_reviving_it', async () => {
      findWithPassword.mockResolvedValue({
        ...(await activeUser('old-password')),
        disabledAt: new Date('2026-08-12T00:00:00.000Z'),
      });

      await expect(
        service.verifyLoginPassword('ivan', 'old-password'),
      ).resolves.toBeNull();
      expect(compare).toHaveBeenCalledTimes(1);
      expect(ensureLogin).not.toHaveBeenCalled();
    });

    it('should_provision_a_missing_login_after_the_temporary_password', async () => {
      const provisioned = {
        ...(await activeUser('123456')),
        mustChangePassword: true,
      };
      findWithPassword
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(provisioned);

      await expect(service.verifyLoginPassword('ivan', '123456')).resolves.toBe(
        provisioned,
      );
      expect(ensureLogin).toHaveBeenCalledWith('ivan');
      expect(compare).toHaveBeenCalledTimes(1);
    });
  });

  describe('revealAccountPassword', () => {
    it('returns the current encrypted password for the account login', async () => {
      accountRepo.findOne.mockResolvedValue({
        id: 3,
        username: 'ivan',
        telegramUsername: null,
      });
      const builder = {
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue({
          passwordCipher: encryptAccountPassword('my-password'),
          disabledAt: null,
        }),
      };
      repo.createQueryBuilder.mockReturnValue(builder);
      await expect(service.revealAccountPassword(3)).resolves.toEqual({
        password: 'my-password',
      });
      expect(builder.where).toHaveBeenCalledWith('user.username = :username', {
        username: 'ivan',
      });
    });

    it('does not invent a password for an older login', async () => {
      accountRepo.findOne.mockResolvedValue({
        id: 3,
        username: 'ivan',
        telegramUsername: null,
      });
      const builder = {
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getOne: jest
          .fn()
          .mockResolvedValue({ passwordCipher: null, disabledAt: null }),
      };
      repo.createQueryBuilder.mockReturnValue(builder);
      await expect(service.revealAccountPassword(3)).resolves.toEqual({
        password: null,
      });
    });
  });

  describe('applyChosenPassword', () => {
    it('preserves the encrypted password chosen during registration', async () => {
      repo.findOne.mockResolvedValue({ id: 7 });
      const encrypted = encryptAccountPassword('my-password');
      await service.applyChosenPassword('ivan', '$2b$10$hash', encrypted);
      const [, patch] = repo.update.mock.calls[0] as [number, Partial<User>];
      expect(decryptAccountPassword(patch.passwordCipher!)).toBe('my-password');
      expect(patch.mustChangePassword).toBe(false);
    });
    it('should_set_the_hash_and_stop_demanding_a_change', async () => {
      repo.findOne.mockResolvedValue({ id: 7, username: 'ivan_tg' });

      await service.applyChosenPassword('  Ivan_TG  ', '$2b$10$hash');

      expect(repo.findOne).toHaveBeenCalledWith({
        where: { username: 'ivan_tg' },
      });
      expect(repo.update).toHaveBeenCalledWith(7, {
        passwordHash: '$2b$10$hash',
        passwordCipher: null,
        mustChangePassword: false,
      });
    });

    // Логин заводится прямо перед этим вызовом. Нет его — порядок в одобрении
    // сломан, и молча оставить человека с общим временным паролем хуже.
    it('should_refuse_when_the_login_does_not_exist', async () => {
      repo.findOne.mockResolvedValue(null);

      await expect(
        service.applyChosenPassword('ivan_tg', '$2b$10$hash'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repo.update).not.toHaveBeenCalled();
    });
  });

  describe('disableLogin', () => {
    it('should_stamp_the_login_as_disabled', async () => {
      await service.disableLogin('  Ivan_TG  ');

      const [criteria, patch] = repo.update.mock.calls[0] as [
        { username: string },
        { disabledAt: Date },
      ];
      expect(criteria).toEqual({ username: 'ivan_tg' });
      expect(patch.disabledAt).toBeInstanceOf(Date);
    });

    // У сотрудника, который ни разу не входил, логина может не быть — удалять
    // такого нормально.
    it('should_not_fail_when_the_person_never_had_a_login', async () => {
      repo.update.mockResolvedValue({ affected: 0 });

      await expect(service.disableLogin('ghost')).resolves.toBeUndefined();
    });
  });

  describe('setRoleByUsername', () => {
    it('should_update_the_role_when_the_login_exists', async () => {
      repo.findOne.mockResolvedValue({ id: 3, username: 'ivan', role: 'user' });
      repo.save.mockImplementation((u: Partial<User>) => Promise.resolve(u));

      const result = await service.setRoleByUsername('  Ivan  ', 'admin');

      expect(repo.findOne).toHaveBeenCalledWith({
        where: { username: 'ivan' },
      });
      expect(result.role).toBe('admin');
    });

    it('should_provision_a_default_login_with_the_role_when_none_exists', async () => {
      repo.findOne.mockResolvedValue(null);
      let saved: Partial<User> | undefined;
      repo.save.mockImplementation((data: Partial<User>) => {
        saved = data;
        return Promise.resolve(data);
      });

      await service.setRoleByUsername('newbie', 'admin');

      expect(saved?.username).toBe('newbie');
      expect(saved?.role).toBe('admin');
      expect(saved?.mustChangePassword).toBe(true);
      await expect(
        bcrypt.compare('123456', saved?.passwordHash ?? ''),
      ).resolves.toBe(true);
    });
  });

  // Логин зовётся Telegram-хэндлом, а без него — Instagram-логином. Значит
  // проставленный Telegram МЕНЯЕТ ключ, и логин надо переносить, а не заводить
  // второй: иначе выбранный человеком пароль и его роль остаются на сироте.
  describe('renameLogin', () => {
    it('should_move_the_login_keeping_its_password_and_role', async () => {
      repo.findOne
        .mockResolvedValueOnce({ id: 3, username: 'ivan.kg', role: 'admin' })
        .mockResolvedValueOnce(null);

      await service.renameLogin('ivan.kg', 'Ivan_TG');

      expect(repo.update).toHaveBeenCalledWith(
        { id: 3 },
        { username: 'ivan_tg' },
      );
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('should_provision_a_login_when_the_old_key_had_none', async () => {
      repo.findOne.mockResolvedValue(null);
      let saved: Partial<User> | undefined;
      repo.save.mockImplementation((data: Partial<User>) => {
        saved = data;
        return Promise.resolve(data);
      });

      await service.renameLogin('ivan.kg', 'ivan_tg');

      expect(saved?.username).toBe('ivan_tg');
      expect(saved?.mustChangePassword).toBe(true);
    });

    it('should_refuse_when_the_new_key_is_already_taken', async () => {
      repo.findOne
        .mockResolvedValueOnce({ id: 3, username: 'ivan.kg' })
        .mockResolvedValueOnce({ id: 9, username: 'ivan_tg' });

      await expect(
        service.renameLogin('ivan.kg', 'ivan_tg'),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(repo.update).not.toHaveBeenCalled();
    });

    // Проверка и запись не в одной транзакции: гонка обязана дать тот же 409,
    // что и обычная проверка, а не сырое нарушение индекса пятисоткой.
    it('should_turn_a_racing_unique_violation_into_the_same_conflict', async () => {
      repo.findOne
        .mockResolvedValueOnce({ id: 3, username: 'ivan.kg' })
        .mockResolvedValueOnce(null);
      repo.update.mockRejectedValue({ code: '23505' });

      await expect(
        service.renameLogin('ivan.kg', 'ivan_tg'),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('should_do_nothing_when_the_key_is_unchanged', async () => {
      await service.renameLogin('ivan_tg', 'Ivan_TG');

      expect(repo.findOne).not.toHaveBeenCalled();
      expect(repo.update).not.toHaveBeenCalled();
    });
  });

  describe('changeOwnPassword', () => {
    const stubUser = async (plain: string, mustChangePassword = false) => {
      const passwordHash = await bcrypt.hash(plain, 10);
      repo.createQueryBuilder.mockReturnValue({
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getOne: jest
          .fn()
          .mockResolvedValue({ id: 7, passwordHash, mustChangePassword }),
      });
    };

    it('should_verify_the_current_password_and_clear_the_flag_for_a_voluntary_change', async () => {
      await stubUser('oldsecret');
      let args: [number, Partial<User>] | undefined;
      repo.update.mockImplementation((id: number, patch: Partial<User>) => {
        args = [id, patch];
        return Promise.resolve({});
      });

      await service.changeOwnPassword(7, 'oldsecret', 'newsecret');

      expect(args?.[0]).toBe(7);
      expect(args?.[1].mustChangePassword).toBe(false);
      await expect(
        bcrypt.compare('newsecret', args?.[1].passwordHash ?? ''),
      ).resolves.toBe(true);
    });

    it('should_reject_a_wrong_current_password_on_a_voluntary_change', async () => {
      await stubUser('oldsecret');

      await expect(
        service.changeOwnPassword(7, 'WRONG', 'newsecret'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('should_skip_the_current_password_for_a_forced_first_login_change', async () => {
      await stubUser('temp123', true);
      let args: [number, Partial<User>] | undefined;
      repo.update.mockImplementation((id: number, patch: Partial<User>) => {
        args = [id, patch];
        return Promise.resolve({});
      });

      // No current password supplied — allowed because mustChangePassword is set.
      await service.changeOwnPassword(7, undefined, 'newsecret');

      expect(args?.[0]).toBe(7);
      expect(args?.[1].mustChangePassword).toBe(false);
      await expect(
        bcrypt.compare('newsecret', args?.[1].passwordHash ?? ''),
      ).resolves.toBe(true);
    });
  });

  describe('changeAccountPassword', () => {
    it('should_set_the_selected_accounts_password_and_clear_the_change_flag', async () => {
      accountRepo.findOne.mockResolvedValue({
        id: 12,
        username: 'ivan_ig',
        telegramUsername: 'ivan_tg',
      });
      repo.findOne.mockResolvedValue({
        id: 7,
        username: 'ivan_tg',
        disabledAt: null,
      });
      let patch: Partial<User> | undefined;
      repo.update.mockImplementation((_id: number, next: Partial<User>) => {
        patch = next;
        return Promise.resolve({});
      });

      await service.changeAccountPassword(12, 'newsecret');

      expect(repo.update).toHaveBeenCalledWith(7, expect.any(Object));
      expect(patch?.mustChangePassword).toBe(false);
      expect(decryptAccountPassword(patch?.passwordCipher ?? '')).toBe(
        'newsecret',
      );
      await expect(
        bcrypt.compare('newsecret', patch?.passwordHash ?? ''),
      ).resolves.toBe(true);
    });

    it('should_reject_an_account_without_an_active_login', async () => {
      accountRepo.findOne.mockResolvedValue({
        id: 12,
        username: 'ivan_ig',
        telegramUsername: null,
      });
      repo.findOne.mockResolvedValue(null);

      await expect(
        service.changeAccountPassword(12, 'newsecret'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repo.update).not.toHaveBeenCalled();
    });
  });

  describe('changeRole', () => {
    it('should_update_the_role_when_the_user_exists', async () => {
      repo.findOne.mockResolvedValue({ id: 3, username: 'ivan', role: 'user' });
      repo.save.mockImplementation((u: Partial<User>) => Promise.resolve(u));

      const result = await service.changeRole(3, 'admin');

      expect(result.role).toBe('admin');
    });

    it('should_throw_not_found_when_the_user_is_missing', async () => {
      repo.findOne.mockResolvedValue(null);

      await expect(service.changeRole(9, 'admin')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    // Роль `admin` делает администраторов равными, а равные разжалуют друг
    // друга. Владелец — единственный, кого не понижает никто: ни коллега по
    // роли, ни он сам (свою роль и так менять нельзя).
    it('should_refuse_to_change_the_owner_role', async () => {
      repo.findOne.mockResolvedValue({
        id: 2,
        username: 'owner',
        role: 'admin',
        isOwner: true,
      });

      await expect(service.changeRole(2, 'user')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(repo.save).not.toHaveBeenCalled();
    });
  });

  describe('владелец системы', () => {
    it('should_refuse_to_delete_the_owner', async () => {
      repo.findOne.mockResolvedValue({
        id: 2,
        username: 'owner',
        isOwner: true,
      });

      await expect(service.remove(2)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(repo.delete).not.toHaveBeenCalled();
    });

    // Удаление сотрудника гасит его логин — тот же обрыв доступа, только с
    // другой стороны, поэтому запрет обязан ловить и обращение по имени логина.
    it('should_refuse_by_login_name_too', async () => {
      repo.findOne.mockResolvedValue({
        id: 2,
        username: 'owner',
        isOwner: true,
      });

      await expect(
        service.assertNotOwnerByUsername('Owner', 'Удалить этого человека'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('should_let_everyone_else_through', async () => {
      repo.findOne.mockResolvedValue({
        id: 5,
        username: 'ivan',
        isOwner: false,
      });

      await expect(
        service.assertNotOwnerByUsername('ivan', 'Изменить роль'),
      ).resolves.toBeUndefined();
      await expect(
        service.assertNotOwner(5, 'Изменить роль'),
      ).resolves.toBeUndefined();
    });

    // Человек без логина владельцем быть не может, и лишнего запроса в базу
    // такой случай не стоит.
    it('should_treat_a_missing_login_as_not_the_owner', async () => {
      await expect(
        service.assertNotOwnerByUsername('  ', 'Изменить роль'),
      ).resolves.toBeUndefined();
      expect(repo.findOne).not.toHaveBeenCalled();
    });
  });
});
