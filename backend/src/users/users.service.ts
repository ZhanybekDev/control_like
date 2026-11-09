import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import {
  decryptAccountPassword,
  encryptAccountPassword,
} from '../common/account-password';
import { Account } from '../accounts/entities/account.entity';
import { isUniqueViolation } from '../common/db.constants';
import { loginUsernameOf } from '../common/login-username';
import { BCRYPT_ROUNDS } from '../common/password-hash.constants';
import { RolesService } from '../roles/roles.service';
import { CreateUserDto } from './dto/create-user.dto';
import { User, UserRole } from './entities/user.entity';

// A person a task can be handed to or recorded as coming from: their login id
// plus a display name — the account's full name, falling back to the login when
// no account or name is on file. Read-only projection; nothing else leaks.
export interface AssignablePerson {
  id: number;
  username: string;
  fullName: string | null;
}

// Чем закончилась смена пароля из бота. Отдельный тип, потому что ответ человеку
// в чате различается по каждой ветке, а исключения тут не подходят: команда бота
// — не HTTP-запрос.
export type TelegramPasswordChange =
  | { outcome: 'changed'; login: string }
  | { outcome: 'account-not-found' }
  | { outcome: 'no-login' };

// Shared starting password for auto-provisioned logins; they must change it on
// first login.
const DEFAULT_PASSWORD = '123456';

@Injectable()
export class UsersService implements OnModuleInit {
  // Хеш временного пароля считается один раз на процесс и живёт только в памяти —
  // для сравнения; в базу он не пишется (у каждого логина свой хеш со своей
  // солью). Прогревается при старте модуля, чтобы первая после запуска попытка
  // входа не стоила лишнего хеширования.
  private defaultPasswordHashOnce: Promise<string> | null = null;

  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @InjectRepository(Account)
    private readonly accounts: Repository<Account>,
    private readonly roles: RolesService,
  ) {}

  // passwordHash is `select: false`, so it must be requested explicitly.
  // Returns null when no user matches — caller decides how to react.
  findByUsernameWithPassword(username: string): Promise<User | null> {
    return this.users
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.username = :username', { username })
      .getOne();
  }

  async onModuleInit(): Promise<void> {
    await this.defaultPasswordHash();
  }

  /**
   * Пользователь логина, если пароль подходит, иначе `null`. Каждый отказ стоит
   * ровно одну проверку bcrypt — по времени отказа не видно, заведён ли логин.
   *
   * Логина ещё нет (карточка заведена до того, как логины стали создаваться при
   * записи) или он отключён — пускает только общий временный пароль, и лишь после
   * его проверки логин заводится (оживает) через `ensureLoginUser`. Заводить
   * логин до проверки нельзя: свежий хеш — вторая операция bcrypt на этом пути, и
   * по удвоенному времени отказа было бы видно «логин не заводился — пароль
   * временный»; к тому же неудачная попытка сбрасывала бы отключённому логину
   * пароль и роль.
   */
  async verifyLoginPassword(
    loginUsername: string,
    password: string,
  ): Promise<User | null> {
    const user = await this.findByUsernameWithPassword(loginUsername);
    if (user !== null && user.disabledAt === null) {
      const matches = await bcrypt.compare(password, user.passwordHash);
      return matches ? user : null;
    }

    const isDefaultPassword = await bcrypt.compare(
      password,
      await this.defaultPasswordHash(),
    );
    if (!isDefaultPassword) return null;
    await this.ensureLoginUser(loginUsername);
    return this.findByUsernameWithPassword(loginUsername);
  }

  /**
   * Проверка пароля той же стоимости, что и настоящая, без результата — для
   * отказа, когда номер не привёл ни к какому логину. Иначе такой отказ
   * приходил бы на порядок быстрее отказа по неверному паролю, и по времени
   * ответа было бы видно, чей номер заведён.
   */
  async spendPasswordCheck(password: string): Promise<void> {
    await bcrypt.compare(password, await this.defaultPasswordHash());
  }

  // Неудавшееся хеширование не кешируется: иначе каждый вход без логина
  // отвечал бы 500 до перезапуска процесса, а так следующий вызов повторит.
  private defaultPasswordHash(): Promise<string> {
    this.defaultPasswordHashOnce ??= bcrypt
      .hash(DEFAULT_PASSWORD, BCRYPT_ROUNDS)
      .catch((error: unknown) => {
        this.defaultPasswordHashOnce = null;
        throw error;
      });
    return this.defaultPasswordHashOnce;
  }

  async revealAccountPassword(
    accountId: number,
  ): Promise<{ password: string | null }> {
    const account = await this.accounts.findOne({ where: { id: accountId } });
    if (!account) throw new NotFoundException('Сотрудник не найден');
    const user = await this.users
      .createQueryBuilder('user')
      .addSelect('user.passwordCipher')
      .where('user.username = :username', {
        username: loginUsernameOf(account),
      })
      .getOne();
    return {
      password:
        user?.passwordCipher && user.disabledAt === null
          ? decryptAccountPassword(user.passwordCipher)
          : null,
    };
  }

  async changeAccountPassword(
    accountId: number,
    newPassword: string,
  ): Promise<void> {
    const account = await this.accounts.findOne({ where: { id: accountId } });
    if (!account) {
      throw new NotFoundException('Сотрудник не найден');
    }

    const username = loginUsernameOf(account);
    const user = await this.users.findOne({ where: { username } });
    if (!user || user.disabledAt !== null) {
      throw new NotFoundException('Активный логин сотрудника не найден');
    }

    await this.users.update(user.id, {
      passwordHash: await bcrypt.hash(newPassword, BCRYPT_ROUNDS),
      passwordCipher: encryptAccountPassword(newPassword),
      mustChangePassword: false,
    });
  }

  findById(id: number): Promise<User | null> {
    return this.users.findOne({ where: { id } });
  }

  findByUsername(username: string): Promise<User | null> {
    return this.users.findOne({
      where: { username: username.trim().toLowerCase() },
    });
  }

  // Oldest first, so the seeded admin stays at the top of the list.
  findAll(): Promise<User[]> {
    return this.users.find({ order: { createdAt: 'ASC' } });
  }

  // Everyone a task can be handed to or recorded as coming from, each with a
  // display name. The task board renders `fullName` (falling back to the login),
  // so nothing beyond id/username/fullName about a person reaches other users.
  // Ordered by the shown name so the dropdown reads naturally.
  async findAssignable(): Promise<AssignablePerson[]> {
    const [users, accounts] = await Promise.all([
      // Отключённые логины — удалённые сотрудники: раздавать им задачи нельзя.
      this.users.find({
        select: { id: true, username: true },
        where: { disabledAt: IsNull() },
      }),
      // Full name lives on the account, keyed to a login by
      // `telegramUsername ?? username` (mirrors AccountsService.loginUsernameFor).
      this.accounts.find({
        select: { username: true, telegramUsername: true, fullName: true },
      }),
    ]);

    const fullNameByLogin = new Map<string, string>();
    for (const account of accounts) {
      if (!account.fullName) continue;
      const login = (account.telegramUsername ?? account.username)
        .trim()
        .toLowerCase();
      if (!fullNameByLogin.has(login)) {
        fullNameByLogin.set(login, account.fullName);
      }
    }

    return users
      .map((user) => ({
        id: user.id,
        username: user.username,
        fullName: fullNameByLogin.get(user.username) ?? null,
      }))
      .sort((a, b) =>
        (a.fullName ?? a.username).localeCompare(
          b.fullName ?? b.username,
          'ru',
        ),
      );
  }

  async create(dto: CreateUserDto): Promise<User> {
    await this.roles.assertRoleExists(dto.role);
    const username = dto.username.trim().toLowerCase();
    const existing = await this.users.findOne({ where: { username } });
    if (existing) {
      throw new ConflictException(`Пользователь "${username}" уже существует`);
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    const user = this.users.create({
      username,
      passwordHash,
      passwordCipher: encryptAccountPassword(dto.password),
      role: dto.role,
    });
    return this.users.save(user);
  }

  // Владельца не понижают и не удаляют. Проверка стоит в сервисе, а не в
  // контроллере: до этой строки ведут два разных маршрута (`/users/:id` и
  // `/accounts/:id`), и защита, поставленная у одного входа, оставила бы
  // открытым второй.
  //
  // Причина отказа называется прямо. Разжаловать владельца — не ошибка ввода, а
  // осмысленное действие, которое система не выполнит; молчаливое «403» здесь
  // выглядело бы поломкой прав.
  async assertNotOwner(userId: number, action: string): Promise<void> {
    const user = await this.users.findOne({ where: { id: userId } });
    this.refuseIfOwner(user, action);
  }

  // Тот же запрет со стороны аккаунтов: там человек известен по ключу логина, а
  // не по id. Логина может не быть вовсе — тогда и владельцем он не является.
  async assertNotOwnerByUsername(
    loginUsername: string,
    action: string,
  ): Promise<void> {
    const username = loginUsername.trim().toLowerCase();
    if (!username) return;
    const user = await this.users.findOne({ where: { username } });
    this.refuseIfOwner(user, action);
  }

  private refuseIfOwner(user: User | null, action: string): void {
    if (!user?.isOwner) return;
    throw new ForbiddenException(
      `${action} нельзя: это владелец системы. Такой доступ не снимается из интерфейса — ни другим администратором, ни им самим.`,
    );
  }

  // Владелец в базе один, и знать его нужно интерфейсу: иначе список ролей
  // выглядел бы рабочим ровно до отказа сервера.
  async ownerUsername(): Promise<string | null> {
    const owner = await this.users.findOne({ where: { isOwner: true } });
    return owner?.username ?? null;
  }

  async remove(id: number): Promise<void> {
    await this.assertNotOwner(id, 'Удалить эту учётную запись');
    const result = await this.users.delete(id);
    if (result.affected === 0) {
      throw new NotFoundException(`Пользователь #${id} не найден`);
    }
  }

  async changeRole(id: number, role: UserRole): Promise<User> {
    const user = await this.findById(id);
    if (!user) {
      throw new NotFoundException(`Пользователь #${id} не найден`);
    }
    await this.assertNotOwner(id, 'Изменить роль');
    await this.roles.assertRoleExists(role);
    // Снятие роли с последнего человека, который может раздавать доступы,
    // оставило бы приложение без администратора — и вернуть право было бы
    // некому.
    await this.roles.assertNotLastRoleManager(user.id);
    user.role = role;
    return this.users.save(user);
  }

  // Отключает логин удалённого сотрудника: сессия умирает на следующем запросе
  // (JwtStrategy), вход прежним паролем перестаёт работать. Строка остаётся —
  // на неё ссылаются задачи и предложения (см. комментарий к `disabledAt`).
  // Логина может не быть вовсе (карточку завели до того, как логин стали
  // заводить при записи, и человек ни разу не входил) — это норма.
  async disableLogin(loginUsername: string): Promise<void> {
    const username = loginUsername.trim().toLowerCase();
    if (!username) return;
    await this.users.update({ username }, { disabledAt: new Date() });
  }

  // Ensures a login exists under the given login username (a person's Telegram
  // handle, or their Instagram handle). Idempotent: a new login
  // gets the shared default password and must change it on first login; if one
  // already exists and is active, nothing happens. Empty input is a no-op.
  //
  // Отключённый логин перевыдаётся с нуля: он принадлежал удалённому человеку, а
  // тот же ключ (Instagram- или Telegram-хэндл) может достаться другому. Оставь
  // мы пароль и роль — новичок входил бы чужим паролем и наследовал бы, например,
  // админскую роль предшественника.
  async ensureLoginUser(loginUsername: string): Promise<void> {
    const username = loginUsername.trim().toLowerCase();
    if (!username) return;

    const existing = await this.users.findOne({ where: { username } });
    if (existing && existing.disabledAt === null) return;
    if (existing) {
      await this.users.update(
        { id: existing.id },
        {
          passwordHash: await bcrypt.hash(DEFAULT_PASSWORD, BCRYPT_ROUNDS),
          passwordCipher: encryptAccountPassword(DEFAULT_PASSWORD),
          role: await this.roles.defaultRoleCode(),
          mustChangePassword: true,
          disabledAt: null,
        },
      );
      return;
    }

    const passwordHash = await bcrypt.hash(DEFAULT_PASSWORD, BCRYPT_ROUNDS);
    const user = this.users.create({
      username,
      passwordHash,
      role: await this.roles.defaultRoleCode(),
      passwordCipher: encryptAccountPassword(DEFAULT_PASSWORD),
      mustChangePassword: true,
    });
    try {
      await this.users.save(user);
    } catch (error) {
      // A concurrent provision won the race — the login now exists, which is
      // exactly the desired end state.
      if (!isUniqueViolation(error)) throw error;
    }
  }

  // Переносит логин на новый ключ, сохраняя пароль, роль и mustChangePassword.
  //
  // Логин человека называется его Telegram-хэндлом, а если его нет — Instagram-
  // логином (`loginUsernameFor`). Значит, проставленный Telegram МЕНЯЕТ ключ. Без
  // переноса `ensureLogin` просто создавал бы второй логин с паролем по
  // умолчанию, а прежний — с выбранным человеком паролем и его ролью — оставался
  // бы сиротой: сотрудник переставал заходить своим паролем, админ терял роль.
  async renameLogin(from: string, to: string): Promise<void> {
    const oldName = from.trim().toLowerCase();
    const newName = to.trim().toLowerCase();
    if (!oldName || !newName || oldName === newName) return;

    const existing = await this.users.findOne({ where: { username: oldName } });
    if (!existing) {
      // Логина под прежним ключом не было — переносить нечего, просто заводим.
      await this.ensureLoginUser(newName);
      return;
    }

    const conflict = new ConflictException(
      `Логин "${newName}" уже занят другим пользователем`,
    );

    const taken = await this.users.findOne({ where: { username: newName } });
    if (taken) {
      throw conflict;
    }

    try {
      await this.users.update({ id: existing.id }, { username: newName });
    } catch (error) {
      // Проверка и запись не в одной транзакции: два человека, одновременно
      // взявшие один хэндл, оба проходят findOne. Проигравший должен получить
      // тот же 409, а не сырое нарушение уникальности пятисоткой.
      if (isUniqueViolation(error)) throw conflict;
      throw error;
    }
  }

  // Sets a login's role by its username, provisioning the login first if it
  // doesn't exist yet (shared default password, must be changed on first login).
  // Used when an admin assigns a role to a tracked person who never logged in.
  async setRoleByUsername(rawUsername: string, role: UserRole): Promise<User> {
    await this.roles.assertRoleExists(role);
    const username = rawUsername.trim().toLowerCase();
    const existing = await this.users.findOne({ where: { username } });
    if (existing) {
      existing.role = role;
      return this.users.save(existing);
    }

    const passwordHash = await bcrypt.hash(DEFAULT_PASSWORD, BCRYPT_ROUNDS);
    const user = this.users.create({
      username,
      passwordHash,
      role,
      passwordCipher: encryptAccountPassword(DEFAULT_PASSWORD),
      mustChangePassword: true,
    });
    return this.users.save(user);
  }

  // Sets a new password for the given user and clears the must-change flag.
  // A voluntary change requires the current password and verifies it, so a
  // left-open session can't silently take over the account. A forced first-login
  // change (mustChangePassword) skips that check — the user just authenticated
  // with the temporary password, so they only pick the new one.
  async changeOwnPassword(
    userId: number,
    currentPassword: string | undefined,
    newPassword: string,
  ): Promise<void> {
    const user = await this.users
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.id = :id', { id: userId })
      .getOne();
    if (!user) {
      throw new NotFoundException(`Пользователь #${userId} не найден`);
    }

    if (!user.mustChangePassword) {
      if (!currentPassword) {
        throw new BadRequestException('Укажите текущий пароль');
      }
      const matches = await bcrypt.compare(currentPassword, user.passwordHash);
      if (!matches) {
        throw new BadRequestException('Текущий пароль указан неверно');
      }
    }

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    await this.users.update(userId, {
      passwordHash,
      passwordCipher: encryptAccountPassword(newPassword),
      mustChangePassword: false,
    });
  }

  /**
   * Пароль, выбранный человеком при подаче заявки, — на его логин.
   *
   * Хэш приходит готовым: пароль назвали задолго до одобрения, и держать его до
   * этого момента в открытом виде было бы нечем оправдать. Поэтому здесь не
   * `hash`, а перенос — bcrypt-строка самодостаточна и проверяется как своя.
   *
   * `mustChangePassword` снимается: менять пароль, который человек только что
   * придумал сам, не за чем — мастер первого входа для него открываться не
   * должен вовсе.
   */
  async applyChosenPassword(
    loginUsername: string,
    passwordHash: string,
    passwordCipher: string | null = null,
  ): Promise<void> {
    const username = loginUsername.trim().toLowerCase();
    const user = await this.users.findOne({ where: { username } });
    if (!user) {
      // Логин заводит `ensureLoginUser` прямо перед этим вызовом. Нет его —
      // значит порядок в одобрении сломан, и молча оставить человека с общим
      // временным паролем хуже, чем сказать об этом вслух.
      throw new NotFoundException(`Логин "${username}" не найден`);
    }
    await this.users.update(user.id, {
      passwordHash,
      passwordCipher,
      mustChangePassword: false,
    });
  }

  /**
   * Смена пароля из личного чата с ботом.
   *
   * Старый пароль не спрашивается, и это осознанно: команда существует ровно для
   * тех, кто пароль забыл. Личность подтверждает канал — `telegramChatId`
   * проставляется только при привязке через бота, значит написать может лишь тот,
   * кто владеет этим Telegram-аккаунтом. Это тот самый side-channel, которого
   * требуют рекомендации по восстановлению пароля: он отделён от пути входа
   * (веб, номер телефона + пароль).
   *
   * Результат — объект, а не исключение: у команды бота нет HTTP-кода, зато есть
   * человек по ту сторону, которому надо ответить понятной фразой. Причины
   * различаются, потому что здесь их различать безопасно: разговор уже идёт с
   * подтверждённым владельцем чата, и «перечисления аккаунтов» тут не возникает.
   */
  async changePasswordFromTelegram(
    chatId: string,
    newPassword: string,
  ): Promise<TelegramPasswordChange> {
    // Тот же fail-closed, что и в `findByTelegramChatId`: уникального индекса на
    // колонке нет, и при двух совпадениях сменить пароль «кому-нибудь из них»
    // хуже, чем отказать.
    const accounts = await this.accounts.find({
      where: { telegramChatId: chatId },
    });
    if (accounts.length !== 1) {
      return { outcome: 'account-not-found' };
    }

    const login = loginUsernameOf(accounts[0]);
    const user = await this.users.findOne({ where: { username: login } });
    if (!user || user.disabledAt !== null) {
      return { outcome: 'no-login' };
    }

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    await this.users.update(user.id, {
      passwordHash,
      passwordCipher: encryptAccountPassword(newPassword),
      // Пароль человек выбрал сам — требовать сменить его при входе не за что.
      mustChangePassword: false,
    });
    return { outcome: 'changed', login };
  }
}
