import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Raw, Repository } from 'typeorm';
import { InstagramService } from '../instagram/instagram.service';
import { SettingsService } from '../settings/settings.service';
import { RolesService } from '../roles/roles.service';
import { UsersService } from '../users/users.service';
import { UserRole } from '../users/entities/user.entity';
import { CreateAccountDto } from './dto/create-account.dto';
import { UpdateAccountDto } from './dto/update-account.dto';
import { UpdateMyProfileDto } from './dto/update-my-profile.dto';
import { Account, DEFAULT_PSSI_NAME } from './entities/account.entity';
import { todayIsoInAppZone } from '../common/time.constants';
import { secondmentProblem } from './lib/secondment.validator';
import { isSeconded } from './lib/secondment';
import { normalizeTelegramUsername } from '../common/telegram.constants';
import {
  LOGIN_TRIM_CHARACTERS,
  loginUsernameOf,
} from '../common/login-username';
import { LoginTakenException } from './login-taken.exception';
import { PhoneTakenException } from './phone-taken.exception';
import { OrgPosition } from '../org/entities/org-position.entity';
import { Cabinet } from '../cabinets/cabinet.entity';
import {
  LOCK_CABINET_TREE_SQL,
  writeCabinetAudit,
  type CabinetAuditActor,
} from '../cabinets/cabinet-access-audit';
import {
  CHAT_MEMBER_CHANGED,
  type ChatMemberChangedEvent,
} from '../common/domain-events';
import {
  isSeatTaken,
  resolvePositionId,
  type HeldPosition,
} from '../org/position-resolver';

// Settings key holding the Instagram account every login is expected to follow.
const SUBSCRIPTION_TARGET_KEY = 'subscription.target_username';

// An account plus the role of its app-login and whether it has an avatar photo.
// People with no login default to 'user' — everyone is a regular user until an
// admin promotes them.
export type AccountWithRole = Account & {
  role: UserRole;
  hasAvatar: boolean;
  isOwner: boolean;
};

/**
 * Что сотруднику можно знать о коллеге: имя, фото, день рождения и Instagram.
 * Телефон, Telegram, должность и статус подписки сюда не входят — их видит
 * только тот, у кого есть право `accounts.view`.
 */
export interface DirectoryEntry {
  id: number;
  fullName: string | null;
  /**
   * Instagram-логин — или `null`, если сотрудник скрыл его от коллег.
   *
   * Именно `null`, а не пустая строка: интерфейсу нужно отличить «скрыл» от
   * «не заполнен», иначе он напишет прочерк вместо объяснения. И скрытый логин
   * не приходит вовсе — прятать его в разметке было бы обманом, данные всё
   * равно лежали бы в браузере.
   */
  username: string | null;
  pssiName: string;
  /**
   * Куда сотрудник откомандирован сегодня, или `null`, если он у себя.
   *
   * Отдаётся уже посчитанным на сегодняшнюю дату: клиенту незачем знать сроки,
   * ему нужно понять, кто кому коллега, а срок он всё равно не проверит теми же
   * часами, что сервер.
   */
  secondedTo: string | null;
  birthDate: string | null;
  isActive: boolean;
  hasAvatar: boolean;
  // Метка кэша для аватара: без неё браузер показывал бы прежнее фото после
  // замены. Персональными данными не является.
  updatedAt: Date;
}

// An account plus its avatar flag — the shape the self-service profile endpoint
// returns (role comes from /users/me, not the account).
export type AccountWithAvatarFlag = Account & { hasAvatar: boolean };

/**
 * Чем кончилась привязка Telegram по номеру из «поделиться контактом».
 *
 * `not_found` и `ambiguous` различаются, потому что человеку нужен разный
 * ответ: в первом случае номера просто нет в карточке, во втором он записан у
 * нескольких действующих сотрудников — по нему же закрыт и вход, и это надо
 * исправлять в карточках, а не перепечатывать номер.
 */
export type TelegramPhoneLinkResult =
  | { outcome: 'linked'; account: Account }
  | { outcome: 'not_found' }
  | { outcome: 'ambiguous' };

/**
 * Можно ли заводимой карточке взять отключённый логин удалённого сотрудника.
 *
 * `ensureLoginUser` оживляет ту же строку `user` (тот же `user.id`), поэтому
 * новый владелец наследует всё, что на неё завязано: задачи, чаты,
 * уведомления и push-подписки прежнего человека (его устройства продолжат
 * получать уведомления). Это допустимо только там, где администратор сам
 * решает, кого заводит, — вернувшийся сотрудник через `POST /accounts` и `/add`.
 * Одобрение публичной заявки передаёт `false`: Instagram-логин в заявке не
 * подтверждён владением, и заявитель с логином ушедшего сотрудника получил бы
 * его идентичность.
 */
export interface CreateAccountOptions {
  allowDisabledLogin: boolean;
}

const ADMIN_CREATE_OPTIONS: CreateAccountOptions = { allowDisabledLogin: true };

// Действующая карточка по номеру: ровно одна, никакой, или несколько.
type ActivePhoneMatch =
  | { kind: 'one'; account: Account }
  | { kind: 'none' }
  | { kind: 'ambiguous' };

// 24 байта → 48 hex-символов: столько же, сколько у токена заявки, и это
// укладывается в лимит payload'а Telegram (64 символа).
const TELEGRAM_LINK_TOKEN_BYTES = 24;
// Получаса хватает дойти до бота и нажать «Старт», но ссылка не остаётся в
// переписке действующей навсегда.
const TELEGRAM_LINK_TOKEN_TTL_MS = 30 * 60 * 1000;

@Injectable()
export class AccountsService {
  private readonly logger = new Logger(AccountsService.name);

  constructor(
    @InjectRepository(Account)
    private readonly accountsRepository: Repository<Account>,
    @InjectRepository(OrgPosition)
    private readonly positions: Repository<OrgPosition>,
    @InjectRepository(Cabinet)
    private readonly cabinets: Repository<Cabinet>,
    private readonly instagram: InstagramService,
    private readonly settings: SettingsService,
    private readonly users: UsersService,
    private readonly roles: RolesService,
    private readonly events: EventEmitter2,
  ) {}

  // Кабинет проверяется до записи: несуществующий id иначе упал бы нарушением
  // внешнего ключа — пятисоткой без объяснения.
  private async assertCabinetExists(cabinetId: number): Promise<void> {
    const exists = await this.cabinets.exists({ where: { id: cabinetId } });
    if (!exists) {
      throw new BadRequestException(`Кабинет #${cabinetId} не найден`);
    }
  }

  // Доступ к чату зависит от кабинета: открытые вкладки человека должны
  // переключиться на новый кабинет сразу, а не после перезагрузки.
  private announceChatMember(...loginUsernames: string[]): void {
    const event: ChatMemberChangedEvent = {
      loginUsernames: [...new Set(loginUsernames.filter(Boolean))],
    };
    this.events.emit(CHAT_MEMBER_CHANGED, event);
  }

  private normalizeUsername(username: string): string {
    return username.trim().toLowerCase();
  }

  // Логин заводится каждой карточке (лениво, идемпотентно), ключ — по
  // `loginUsernameFor` (Telegram-хэндл, иначе Instagram-логин). Условия нет:
  // телефон, по которому входят, обязателен у каждой карточки, значит и логин
  // нужен каждой — иначе новому сотруднику без Telegram нельзя назначить роль
  // до его первого входа.
  private async ensureLogin(account: Account): Promise<void> {
    await this.users.ensureLoginUser(this.loginUsernameFor(account));
  }

  // То же, но когда ключ логина мог измениться (проставили/сменили Telegram).
  // Переносим существующий логин, а не заводим второй: иначе выбранный человеком
  // пароль и его роль остались бы на осиротевшей записи.
  private async syncLogin(
    account: Account,
    previousLogin: string,
  ): Promise<void> {
    const current = this.loginUsernameFor(account);
    if (current === previousLogin) {
      await this.ensureLogin(account);
      return;
    }
    await this.users.renameLogin(previousLogin, current);
  }

  // The login username a person's role is keyed by: their Telegram username when
  // present, otherwise their Instagram login (so people without Telegram can
  // still be assigned a role — a login is provisioned under that name).
  private loginUsernameFor(account: Account): string {
    return loginUsernameOf(account);
  }

  // Accounts enriched with their app-login role for the admin table. One users
  // query builds the username→role map; anyone without a login is a 'user'.
  /**
   * Справочник коллег для всех авторизованных: ровно то, что сотруднику можно
   * знать о сотруднике.
   *
   * Колонки перечислены в `select`, а не отрезаны от сущности после выборки.
   * Разница принципиальная: отрезать — значит однажды не заметить новое поле и
   * отдать его; `select` не достаёт лишнего даже из базы, и новая колонка в
   * `Account` сюда сама не попадёт.
   *
   * `pssiName` и `isActive` входят не для показа: по ним лента дней рождения
   * отбирает коллег своего подразделения и пропускает выключенных.
   */
  async directory(): Promise<DirectoryEntry[]> {
    const rows = await this.accountsRepository.find({
      select: {
        id: true,
        fullName: true,
        username: true,
        showsInstagram: true,
        pssiName: true,
        // Командировка входит сюда не для показа: по фактическому месту лента
        // дней рождения и календарь решают, кто кому коллега. Колонки
        // перечислены явно, и без этой строки поля бы не приехали.
        secondedTo: true,
        secondedFrom: true,
        secondedUntil: true,
        birthDate: true,
        isActive: true,
        avatarMime: true,
        updatedAt: true,
      },
      order: { fullName: 'ASC' },
    });

    const today = todayIsoInAppZone();

    return rows.map((row) => ({
      id: row.id,
      fullName: row.fullName,
      username: row.showsInstagram ? row.username : null,
      pssiName: row.pssiName,
      secondedTo: isSeconded(row, today) ? row.secondedTo : null,
      birthDate: row.birthDate,
      isActive: row.isActive,
      hasAvatar: Boolean(row.avatarMime),
      updatedAt: row.updatedAt,
    }));
  }

  // Аккаунты вместе с ролью их логина.
  async findAllWithRoles(): Promise<AccountWithRole[]> {
    const accounts = await this.findAll();
    const loginByUsername = new Map(
      (await this.users.findAll()).map((user) => [user.username, user]),
    );
    return accounts.map((account) => {
      const login =
        (account.telegramUsername
          ? loginByUsername.get(account.telegramUsername)
          : undefined) ?? loginByUsername.get(account.username);
      return {
        ...account,
        role: login?.role ?? 'user',
        // Интерфейс обязан знать про владельца заранее: иначе выпадающий список
        // ролей выглядел бы рабочим ровно до отказа сервера.
        isOwner: login?.isOwner ?? false,
        hasAvatar: Boolean(account.avatarMime),
      };
    });
  }

  // Stores (or replaces) an account's avatar photo.
  async setAvatar(id: number, buffer: Buffer, mime: string): Promise<void> {
    const account = await this.findOne(id);
    account.avatar = buffer;
    account.avatarMime = mime;
    await this.saveWithoutCabinet(account);
  }

  /**
   * Своё фото: сотрудник ставит его сам.
   *
   * Аккаунт резолвится из логина сессии, а не приходит идентификатором, — этим
   * маршрутом нельзя тронуть чужую карточку даже опечаткой в адресе.
   */
  async setMyAvatar(
    login: string,
    buffer: Buffer,
    mime: string,
  ): Promise<void> {
    await this.setAvatar(await this.ownAccountId(login), buffer, mime);
  }

  async removeMyAvatar(login: string): Promise<void> {
    await this.removeAvatar(await this.ownAccountId(login));
  }

  // Логин без привязанного аккаунта — это служебная учётка вроде `admin`:
  // карточки у неё нет, и ставить фото некуда. Отказ явный, а не тихий.
  private async ownAccountId(login: string): Promise<number> {
    const account = await this.findByLoginUsername(login);
    if (!account) {
      throw new NotFoundException('Профиль не привязан к аккаунту');
    }
    return account.id;
  }

  // Clears an account's avatar photo (falls back to initials).
  async removeAvatar(id: number): Promise<void> {
    const account = await this.findOne(id);
    account.avatar = null;
    account.avatarMime = null;
    await this.saveWithoutCabinet(account);
  }

  // Reads an account's avatar bytes for the serve endpoint; null when unset.
  // The blob is select:false, so it must be requested explicitly.
  async getAvatar(
    id: number,
  ): Promise<{ buffer: Buffer; mime: string } | null> {
    const account = await this.accountsRepository
      .createQueryBuilder('account')
      .addSelect('account.avatar')
      .where('account.id = :id', { id })
      .getOne();
    if (!account?.avatar || !account.avatarMime) return null;
    return { buffer: account.avatar, mime: account.avatarMime };
  }

  // Assigns a role to the person behind an account, provisioning their login on
  // first promotion. Blocks changing your own role (mirrors the users endpoint),
  // so an admin can't demote themselves and lock everyone out.
  async setRole(
    accountId: number,
    role: UserRole,
    actingUserId: number,
  ): Promise<AccountWithRole> {
    const account = await this.findOne(accountId);
    const loginUsername = this.loginUsernameFor(account);
    const existingLogin = await this.users.findByUsername(loginUsername);
    if (existingLogin && existingLogin.id === actingUserId) {
      throw new BadRequestException('Нельзя изменить свою роль');
    }
    await this.users.assertNotOwnerByUsername(loginUsername, 'Изменить роль');
    await this.roles.assertRoleExists(role);
    if (existingLogin) {
      await this.roles.assertNotLastRoleManager(existingLogin.id);
    }
    await this.users.setRoleByUsername(loginUsername, role);
    // Владельца сюда не пускает проверка выше, поэтому изменённый логин заведомо
    // не его.
    return {
      ...account,
      role,
      isOwner: false,
      hasAvatar: Boolean(account.avatarMime),
    };
  }

  async create(
    dto: CreateAccountDto,
    actor?: CabinetAuditActor,
    options: CreateAccountOptions = ADMIN_CREATE_OPTIONS,
  ): Promise<Account> {
    const username = this.normalizeUsername(dto.username);
    const pssiName = dto.pssiName ?? DEFAULT_PSSI_NAME;
    if (dto.isContractor === true && pssiName !== DEFAULT_PSSI_NAME) {
      throw new BadRequestException(
        'Контрактником может быть только сотрудник Центрального аппарата',
      );
    }
    await this.assertUsernameIsFree(username);
    // Живой логин или чужая карточка — помеха всегда; отключённый логин —
    // только если вызывающий не разрешил перевыдачу (`CreateAccountOptions`).
    await this.assertLoginKeyFree(
      loginUsernameOf({
        username,
        telegramUsername: dto.telegramUsername ?? null,
      }),
      { allowDisabledLogin: options.allowDisabledLogin },
    );
    const isActive = dto.isActive ?? true;
    if (isActive) {
      await this.assertPhoneIsFree(dto.phone);
    }
    if (dto.cabinetId !== undefined && dto.cabinetId !== null) {
      await this.assertCabinetExists(dto.cabinetId);
    }

    const account = this.accountsRepository.create({
      username,
      fullName: dto.fullName ?? null,
      pssiName,
      position: dto.position ?? null,
      birthDate: dto.birthDate ?? null,
      telegramUsername: dto.telegramUsername ?? null,
      phone: dto.phone,
      isActive,
      isContractor: dto.isContractor ?? false,
      cabinetId: dto.cabinetId ?? null,
    });
    // Сотрудника заводят и уже откомандированным — принять поля и потерять их
    // молча значило бы ответить «создан» на запрос, который выполнен наполовину.
    this.applySecondment(account, dto);
    // Новая карточка места ещё не занимает.
    const saved = await this.saveOnPosition(account, null, {
      actor,
      operation: 'create',
    });
    // Новый аккаунт — прежнего логина нет, переносить нечего.
    await this.ensureLogin(saved);
    if (saved.cabinetId !== null) {
      this.announceChatMember(this.loginUsernameFor(saved));
    }
    return saved;
  }

  findAll(): Promise<Account[]> {
    return this.accountsRepository.find({ order: { createdAt: 'DESC' } });
  }

  async findOne(id: number): Promise<Account> {
    const account = await this.accountsRepository.findOne({ where: { id } });
    if (!account) {
      throw new NotFoundException(`Account #${id} not found`);
    }
    return account;
  }

  findByUsername(username: string): Promise<Account | null> {
    return this.accountsRepository.findOne({
      where: { username: this.normalizeUsername(username) },
    });
  }

  // Resolves the account a login belongs to — the reverse of `loginUsernameFor`
  // (telegramUsername ?? username). Telegram takes precedence; the Instagram
  // fallback is guarded by `telegramUsername IS NULL` so an account whose
  // Instagram login coincides with this handle but whose Telegram is a different
  // handle (its real login) is NOT mis-resolved.
  //
  // Fail-closed на нескольких совпадениях, тем же правилом, что и вход по
  // номеру. `telegramUsername` уникальным не объявлен, и `findOne` брал
  // первый попавшийся — то есть при двойнике система молча работала не с тем
  // человеком. На проде так и вышло: тестовая карточка села на чужой Telegram, и
  // персональная ссылка привязки уходила ей, а не владельцу профиля. Отказ здесь
  // виден («профиль не привязан») и чинится, а тихая подмена — нет.
  async findByLoginUsername(login: string): Promise<Account | null> {
    const handle = login.trim().toLowerCase();
    const byTelegram = await this.accountsRepository.find({
      where: { telegramUsername: handle },
    });
    if (byTelegram.length > 1) {
      this.logger.error(
        `Логин «${handle}» указывает на несколько аккаунтов (${byTelegram
          .map((account) => account.id)
          .join(', ')}) — разрешить нельзя, нужен разбор вручную`,
      );
      return null;
    }
    if (byTelegram.length === 1) {
      return byTelegram[0];
    }

    const byUsername = await this.accountsRepository.find({
      where: { username: handle, telegramUsername: IsNull() },
    });
    return byUsername.length === 1 ? byUsername[0] : null;
  }

  /**
   * Логин сотрудника, который входит по номеру телефона.
   *
   * Только действующие карточки и ровно одно совпадение, иначе `null`. У
   * вернувшегося сотрудника рядом с новой карточкой остаётся выключенная старая
   * с тем же номером — без отбора по `isActive` он не вошёл бы вовсе. Две
   * действующие на один номер — отказ, а не выбор наугад: войти в чужой профиль
   * хуже, чем не войти. Уникального индекса на `phone` нет (дубли уже есть в
   * данных), поэтому однозначность проверяется здесь.
   */
  async findLoginUsernameByPhone(phone: string): Promise<string | null> {
    const match = await this.findSingleActiveByPhone(phone);
    return match.kind === 'one' ? this.loginUsernameFor(match.account) : null;
  }

  /**
   * Единственная действующая карточка с этим номером — общее правило для всех
   * путей, где номер опознаёт человека (вход, привязка Telegram контактом).
   *
   * Номер — ключ входа, поэтому пути обязаны отвечать одинаково: иначе бот
   * привязал бы Telegram к карточке, под которой человек не может войти, или
   * отказал вернувшемуся сотруднику, которого вход пускает.
   */
  private async findSingleActiveByPhone(
    phone: string,
  ): Promise<ActivePhoneMatch> {
    const matches = await this.accountsRepository.find({
      where: { phone, isActive: true },
    });
    if (matches.length === 1) return { kind: 'one', account: matches[0] };
    if (matches.length === 0) return { kind: 'none' };
    this.logger.warn(
      `Один номер записан у нескольких действующих карточек (${matches
        .map((account) => account.id)
        .join(
          ', ',
        )}) — вход и привязка Telegram по нему закрыты до исправления карточек`,
    );
    return { kind: 'ambiguous' };
  }

  /**
   * Есть ли действующий сотрудник с этим номером.
   *
   * Для повторной заявки на регистрацию: здесь хватает одного совпадения —
   * человека с таким номером уже завели, второй карточки ему не нужно, даже
   * если номер по ошибке записан дважды.
   */
  hasActiveWithPhone(phone: string): Promise<boolean> {
    return this.accountsRepository.exists({
      where: { phone, isActive: true },
    });
  }

  // Resolves an incoming Telegram DM back to the employee who sent it.
  //
  // `telegramChatId` is a bigint column typed as string here ("Stored as string
  // (bigint)"), while grammY hands us `ctx.chat.id` as a number — so callers pass
  // String(chatId) and this compares like with like.
  //
  // There is no unique index on the column, so 0 or ≥2 matches resolve to null
  // rather than picking one arbitrarily: filing somebody's payment against a
  // random colleague is worse than refusing. Same fail-closed shape as
  // `findLoginUsernameByPhone`.
  async findByTelegramChatId(chatId: string): Promise<Account | null> {
    const matches = await this.accountsRepository.find({
      where: { telegramChatId: chatId },
    });
    return matches.length === 1 ? matches[0] : null;
  }

  /**
   * Действующий сотрудник по чату Telegram — для входа в Mini App.
   *
   * Отличие от `findByTelegramChatId` — только живые карточки: у вернувшегося
   * сотрудника рядом с новой карточкой остаётся старая с тем же чатом, и без
   * отбора он не вошёл бы вовсе. Две живые на один чат — по-прежнему отказ, а
   * не выбор наугад: войти под чужим логином хуже, чем не войти.
   */
  async findActiveByTelegramChatId(chatId: string): Promise<Account | null> {
    const matches = await this.accountsRepository.find({
      where: { telegramChatId: chatId, isActive: true },
    });
    return matches.length === 1 ? matches[0] : null;
  }

  // The caller's own account for the about-me page, enriched with `hasAvatar`
  // (the raw entity has no such flag, and the avatar component gates on it).
  // Null when the login has no linked account (e.g. a bare admin login).
  async getMyProfile(login: string): Promise<AccountWithAvatarFlag | null> {
    const account = await this.findByLoginUsername(login);
    if (!account) {
      return null;
    }
    return { ...account, hasAvatar: Boolean(account.avatarMime) };
  }

  /**
   * Переносит поля командировки из запроса в карточку и проверяет её целиком.
   *
   * Проверка идёт по итоговому состоянию, а не по присланным полям: частичный
   * `PATCH` может прислать одну дату возврата, не повторяя ни места, ни даты
   * отъезда, и понять, сходится ли она, можно только вместе с уже сохранённым.
   */
  private applySecondment(
    account: Account,
    dto: {
      secondedTo?: string | null;
      secondedFrom?: string | null;
      secondedUntil?: string | null;
    },
  ): void {
    if (dto.secondedTo !== undefined) account.secondedTo = dto.secondedTo;
    if (dto.secondedFrom !== undefined) account.secondedFrom = dto.secondedFrom;
    if (dto.secondedUntil !== undefined) {
      account.secondedUntil = dto.secondedUntil;
    }

    const problem = secondmentProblem(account);
    if (problem !== null) throw new BadRequestException(problem);
  }

  // Applies a user's edits to their OWN profile. Restricted to safe personal
  // fields (identity, role and active status are untouched), so no login
  // re-mapping is ever needed.
  async updateMyProfile(
    login: string,
    dto: UpdateMyProfileDto,
  ): Promise<Account> {
    const account = await this.findByLoginUsername(login);
    if (!account) {
      throw new NotFoundException('Профиль не привязан к аккаунту');
    }
    const held: HeldPosition | null =
      account.positionId === null ? null : { positionId: account.positionId };
    if (dto.fullName !== undefined) {
      account.fullName = dto.fullName;
    }
    if (dto.pssiName !== undefined) {
      account.pssiName = dto.pssiName;
    }
    if (dto.position !== undefined) {
      account.position = dto.position;
    }
    if (dto.birthDate !== undefined) {
      account.birthDate = dto.birthDate;
    }
    if (dto.phone !== undefined) {
      if (account.isActive && dto.phone !== account.phone) {
        await this.assertPhoneIsFree(dto.phone, account.id);
      }
      account.phone = dto.phone;
    }
    if (dto.showsInstagram !== undefined) {
      account.showsInstagram = dto.showsInstagram;
    }
    if (dto.language !== undefined) {
      account.language = dto.language;
    }
    this.applySecondment(account, dto);
    return this.saveOnPosition(account, held);
  }

  /**
   * Привязка Telegram к карточке, которую вызывающий уже знает.
   *
   * Для одобрения заявки: чат пойман в хендшейке, карточка только что
   * заведена, и искать её заново по Instagram-логину незачем. Поиск по логину
   * как способ привязки удалён: логины Instagram публичны, и по ним кто угодно
   * привязал бы свой Telegram к чужой карточке.
   *
   * Переносит только chat id, без хэндла: хэндл карточка получает при
   * заведении, где ключ логина проверяется до любой записи. Хэндл здесь сменил
   * бы ключ уже ПОСЛЕ `create` — отказ оставил бы заведённую карточку при
   * неодобренной заявке.
   */
  linkTelegramChatToAccount(
    account: Account,
    chatId: string,
  ): Promise<Account> {
    return this.linkTelegramChat(account, chatId);
  }

  /**
   * Привязка Telegram по номеру телефона.
   *
   * Номер приходит кнопкой «поделиться контактом», то есть без ввода руками.
   * Спрашивать сверх этого Instagram-логин — лишний шаг, на котором ошибаются в
   * написании.
   *
   * Ищется тем же правилом, что и вход (`findSingleActiveByPhone`): только
   * среди действующих карточек и ровно одна. Выключенная старая карточка
   * вернувшегося сотрудника не мешает привязке к новой, а при двух действующих
   * на один номер привязки нет — выбрать наугад значит отдать чужой профиль.
   */
  async linkTelegramChatByPhone(
    phone: string,
    chatId: string,
    telegramUsername?: string,
  ): Promise<TelegramPhoneLinkResult> {
    const match = await this.findSingleActiveByPhone(phone);
    if (match.kind === 'none') return { outcome: 'not_found' };
    if (match.kind === 'ambiguous') return { outcome: 'ambiguous' };
    return {
      outcome: 'linked',
      account: await this.linkTelegramChat(
        match.account,
        chatId,
        telegramUsername,
      ),
    };
  }

  /**
   * Одноразовая ссылка «привязать Telegram» для авторизованного сотрудника.
   *
   * Человек уже вошёл в систему — значит система знает, кто он, и спрашивать об
   * этом ещё раз (номером, а раньше и логином Instagram) незачем: токен в
   * ссылке отвечает на вопрос «кого привязывать» сам.
   *
   * Живой токен переиспользуется, а не выдаётся заново на каждый показ формы:
   * иначе открытая во второй вкладке страница обесценивала бы ссылку из первой.
   */
  async issueTelegramLinkToken(
    loginUsername: string,
    now = new Date(),
  ): Promise<string | null> {
    const account = await this.findByLoginUsername(loginUsername);
    if (!account) return null;

    const alive =
      account.telegramLinkToken !== null &&
      account.telegramLinkTokenExpiresAt !== null &&
      account.telegramLinkTokenExpiresAt > now;
    if (alive) return account.telegramLinkToken;

    account.telegramLinkToken = randomBytes(TELEGRAM_LINK_TOKEN_BYTES).toString(
      'hex',
    );
    account.telegramLinkTokenExpiresAt = new Date(
      now.getTime() + TELEGRAM_LINK_TOKEN_TTL_MS,
    );
    await this.saveWithoutCabinet(account);
    return account.telegramLinkToken;
  }

  /**
   * Привязка по токену из ссылки. `null` — токен неизвестен или просрочен.
   *
   * Токен гасится тем же сохранением: ссылка одноразовая, иначе она осталась бы
   * в переписке действующим ключом к чужому профилю.
   */
  async linkTelegramChatByToken(
    token: string,
    chatId: string,
    telegramUsername?: string,
    now = new Date(),
  ): Promise<Account | null> {
    const account = await this.accountsRepository.findOne({
      where: { telegramLinkToken: token },
    });
    if (
      !account ||
      account.telegramLinkTokenExpiresAt === null ||
      account.telegramLinkTokenExpiresAt <= now
    ) {
      return null;
    }

    account.telegramLinkToken = null;
    account.telegramLinkTokenExpiresAt = null;
    return this.linkTelegramChat(account, chatId, telegramUsername);
  }

  private async linkTelegramChat(
    account: Account,
    chatId: string,
    telegramUsername?: string,
  ): Promise<Account> {
    // Ключ логина считается ДО правок: в него входит `telegramUsername`.
    const previousLogin = this.loginUsernameFor(account);
    const nextTelegramUsername = telegramUsername
      ? normalizeTelegramUsername(telegramUsername)
      : account.telegramUsername;
    const nextLogin = loginUsernameOf({
      username: account.username,
      telegramUsername: nextTelegramUsername,
    });
    // Проверка — до любой записи: `renameLogin` отказал бы уже после
    // сохранения карточки, и она осталась бы с чужим ключом, а одноразовый
    // токен — погашенным. Хэндл, совпавший с чужим ключом, не «отбрасывается»
    // молча: человеку объясняют, что сменить (NO FALLBACKS).
    if (nextLogin !== previousLogin) {
      await this.assertLoginKeyFree(nextLogin, {
        exceptAccountId: account.id,
        allowDisabledLogin: false,
      });
    }
    account.telegramChatId = chatId;
    account.telegramUsername = nextTelegramUsername;
    const saved = await this.saveWithoutCabinet(account);
    await this.syncLogin(saved, previousLogin);
    return saved;
  }

  async update(
    id: number,
    dto: UpdateAccountDto,
    actor?: CabinetAuditActor,
  ): Promise<Account> {
    const account = await this.findOne(id);
    // Ключ логина считается ДО правок: и Telegram, и Instagram-логин входят в
    // него, поэтому смена любого из них должна переносить логин, а не плодить.
    const previousLogin = this.loginUsernameFor(account);
    // Место в дереве — тоже ДО правок: это то, что карточка занимает в базе,
    // и от него решается, остаётся ли она на нём.
    const held: HeldPosition | null =
      account.positionId === null ? null : { positionId: account.positionId };

    if (dto.username !== undefined) {
      const username = this.normalizeUsername(dto.username);
      if (username !== account.username) {
        await this.assertUsernameIsFree(username);
      }
      account.username = username;
    }
    // Только при смене ключа: карточка, чей ключ уже делит двойник из старых
    // данных, иначе не правилась бы вовсе — ни ФИО, ни телефон.
    const nextLogin = this.loginUsernameFor(account);
    if (nextLogin !== previousLogin) {
      await this.assertLoginKeyFree(nextLogin, {
        exceptAccountId: account.id,
        allowDisabledLogin: false,
      });
    }
    if (dto.fullName !== undefined) {
      account.fullName = dto.fullName;
    }
    if (dto.pssiName !== undefined) {
      account.pssiName = dto.pssiName;
    }
    if (dto.position !== undefined) {
      account.position = dto.position;
    }
    if (dto.birthDate !== undefined) {
      account.birthDate = dto.birthDate;
    }
    // Номер проверяется, только когда карточка станет действующей с другим
    // номером или её включают: правка прочих полей карточки, у которой номер
    // уже совпадает с чужим, не должна падать на том, чего она не меняла.
    const nextPhone = dto.phone ?? account.phone;
    const nextActive = dto.isActive ?? account.isActive;
    const phoneChanged = nextPhone !== account.phone;
    const becomesActive = nextActive && !account.isActive;
    if (nextActive && (phoneChanged || becomesActive)) {
      await this.assertPhoneIsFree(nextPhone, account.id);
    }
    account.phone = nextPhone;
    account.isActive = nextActive;
    if (dto.isContractor === true && account.pssiName !== DEFAULT_PSSI_NAME) {
      throw new BadRequestException(
        'Контрактником может быть только сотрудник Центрального аппарата',
      );
    }
    if (account.pssiName !== DEFAULT_PSSI_NAME) {
      account.isContractor = false;
    } else if (dto.isContractor !== undefined) {
      account.isContractor = dto.isContractor;
    }
    if (dto.cabinetId !== undefined) {
      if (dto.cabinetId !== null) {
        await this.assertCabinetExists(dto.cabinetId);
      }
      account.cabinetId = dto.cabinetId;
    }
    this.applySecondment(account, dto);

    const saved = await this.saveOnPosition(
      account,
      held,
      dto.cabinetId === undefined ? undefined : { actor, operation: 'update' },
    );
    await this.syncLogin(saved, previousLogin);
    if (dto.cabinetId !== undefined) {
      this.announceChatMember(this.loginUsernameFor(saved));
    }
    return saved;
  }

  /**
   * Запись карточки вместе с её местом в оргструктуре.
   *
   * Место следует из карточки: подразделение плюс должность. Оно подбирается
   * перед каждой записью этих полей — так узел дерева появляется сам, а не
   * заводится кадровиком отдельно, и текст должности в карточке не может
   * разойтись с названием узла. Пустая должность снимает человека с дерева.
   *
   * Между подбором свободного места и записью есть окно: две карточки с одной
   * должностью, заведённые одновременно, находят одно и то же место, и вторая
   * упирается в индекс «одно место — один человек». Тогда место подбирается
   * заново — то уже занято, найдётся следующее свободное или заведётся новое.
   * Одного повтора хватает: занять место может лишь тот, кто искал его в то же
   * окно, а после повтора оно уже занято и в поиск не попадает.
   *
   * Подбор и запись — в одной транзакции: подбор может ЗАВЕСТИ должность, и
   * порознь неудачная запись карточки (занятый логин) оставила бы
   * в дереве вакантную должность, которую никто не заводил и о которой никому
   * не сообщили. Откат уносит её вместе с собой.
   */
  private async saveOnPosition(
    account: Account,
    held: HeldPosition | null,
    audit?: {
      actor: CabinetAuditActor | undefined;
      operation: 'create' | 'update';
    },
  ): Promise<Account> {
    try {
      return await this.placeAndSave(account, held, audit);
    } catch (error) {
      if (!isSeatTaken(error)) throw error;
      return this.placeAndSave(account, held, audit);
    }
  }

  private placeAndSave(
    account: Account,
    held: HeldPosition | null,
    audit?: {
      actor: CabinetAuditActor | undefined;
      operation: 'create' | 'update';
    },
  ): Promise<Account> {
    return this.accountsRepository.manager.transaction(async (manager) => {
      if (audit) await manager.query(LOCK_CABINET_TREE_SQL);
      const previous =
        audit?.operation === 'update' && account.id
          ? await manager.findOne(Account, {
              where: { id: account.id },
              lock: { mode: 'pessimistic_write' },
            })
          : null;
      if (audit?.operation === 'update' && !previous) {
        throw new NotFoundException(`Account #${account.id} not found`);
      }
      if (
        audit &&
        account.cabinetId !== null &&
        !(await manager.exists(Cabinet, { where: { id: account.cabinetId } }))
      ) {
        throw new BadRequestException('Кабинет не найден');
      }
      account.positionId = await resolvePositionId(
        manager.getRepository(OrgPosition),
        held,
        account.pssiName,
        account.position,
      );
      const saved = await manager.save(Account, {
        ...account,
        cabinetId: audit ? account.cabinetId : undefined,
      });
      if (audit)
        await writeCabinetAudit(
          manager,
          audit.actor,
          'membership',
          {
            id: saved.id,
            username: account.username,
            fullName: account.fullName,
          },
          previous?.cabinetId ?? null,
          account.cabinetId,
          audit.operation,
        );
      return manager.findOneByOrFail(Account, { id: saved.id });
    });
  }

  private async saveWithoutCabinet(account: Account): Promise<Account> {
    await this.accountsRepository.save({ ...account, cabinetId: undefined });
    return this.findOne(account.id);
  }

  // Удаление сотрудника обязано отзывать доступ: открытая сессия должна умереть,
  // прежний пароль — перестать пускать. Одной строки `account` для этого мало —
  // сессию держит логин (`user`), и JwtStrategy пускает, пока тот жив. Поэтому
  // логин отключается следом; удалить его нельзя — на него каскадом завязаны
  // задачи, в том числе выданные этим человеком ДРУГИМ (см. User.disabledAt).
  async remove(id: number, actor?: CabinetAuditActor): Promise<void> {
    const account = await this.accountsRepository.manager.transaction(
      async (manager) => {
        await manager.query(LOCK_CABINET_TREE_SQL);
        const account = await manager.findOne(Account, {
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });
        if (!account) throw new NotFoundException(`Account #${id} not found`);
        await this.users.assertNotOwnerByUsername(
          this.loginUsernameFor(account),
          'Удалить этого человека',
        );
        await writeCabinetAudit(
          manager,
          actor,
          'membership',
          { id, username: account.username, fullName: account.fullName },
          account.cabinetId,
          null,
          'delete',
        );
        await manager.remove(account);
        return account;
      },
    );
    const login = this.loginUsernameFor(account);
    // Ключ логина — `telegramUsername ?? username`, а Telegram-хэндл уникальным
    // не объявлен: если на тот же логин смотрит ещё один живой аккаунт, отключать
    // нельзя — заперли бы другого человека.
    const stillInUse = await this.findByLoginUsername(login);
    if (!stillInUse) {
      await this.users.disableLogin(login);
    }
    this.announceChatMember(login);
  }

  // Re-checks whether this one account follows the subscription target and
  // persists the result. Point-wise (one Instagram request) so statuses can be
  // refreshed card-by-card without a bulk sweep.
  async refreshSubscription(id: number): Promise<Account> {
    const account = await this.findOne(id);
    const target = this.settings.get(SUBSCRIPTION_TARGET_KEY)?.trim();
    if (!target) {
      throw new ServiceUnavailableException(
        'Целевой аккаунт для проверки подписки не настроен',
      );
    }
    account.isSubscribed = await this.instagram.isFollowerOf(
      target,
      account.username,
    );
    account.subscriptionCheckedAt = new Date();
    return this.saveWithoutCabinet(account);
  }

  private async assertUsernameIsFree(username: string): Promise<void> {
    const existing = await this.findByUsername(username);
    if (existing) {
      throw new ConflictException(`Account "${username}" already exists`);
    }
  }

  /**
   * Ключ логина свободен: нет ни логина с таким именем, ни другой карточки с
   * этим ключом.
   *
   * `assertUsernameIsFree` сравнивает только Instagram-логины карточек и не
   * видит ни чужой Telegram-хэндл, ни логин без карточки (сидовый `admin`), а
   * `ensureLoginUser` на существующий логин молча ничего не делает — карточка
   * садилась на чужой логин. Карточки ищутся все, включая выключенные: их
   * логин живой (`remove` отключает логин, только удаляя карточку). Сравнение
   * — `lower(btrim(…, LOGIN_TRIM_CHARACTERS))`: старые строки могли остаться
   * ненормализованными, а набор срезаемых символов тот же, что у JS `trim()` в
   * `loginUsernameOf` (голый `btrim` снял бы только пробелы).
   *
   * `allowDisabledLogin` — только для заведения карточки: там отключённый логин
   * удалённого человека перевыдаётся с нуля. Перенос логина (`renameLogin`)
   * отказывает и на отключённый, поэтому привязка и правка — тоже.
   */
  private async assertLoginKeyFree(
    key: string,
    opts: { exceptAccountId?: number; allowDisabledLogin: boolean },
  ): Promise<void> {
    const login = await this.users.findByUsername(key);
    if (login && (!opts.allowDisabledLogin || login.disabledAt === null)) {
      throw new LoginTakenException(key);
    }
    const sameKey = () =>
      Raw((column) => `lower(btrim(${column}, :loginTrimChars)) = :loginKey`, {
        loginKey: key,
        loginTrimChars: LOGIN_TRIM_CHARACTERS,
      });
    const holders = await this.accountsRepository.find({
      select: { id: true },
      where: [
        { telegramUsername: sameKey() },
        { username: sameKey(), telegramUsername: IsNull() },
      ],
    });
    if (holders.some((holder) => holder.id !== opts.exceptAccountId)) {
      throw new LoginTakenException(key);
    }
  }

  // Номер — ключ входа, и вход пускает только по единственному совпадению среди
  // действующих карточек. Второй действующий с тем же номером запер бы обоих,
  // поэтому запись отказывает заранее. Уникального индекса нет намеренно: дубли
  // уже есть в данных, а миграция, падающая на них, уронила бы выкатку.
  // `exceptId` — карточка, которую правят: свой номер ей не помеха.
  private async assertPhoneIsFree(
    phone: string,
    exceptId?: number,
  ): Promise<void> {
    const holders = await this.accountsRepository.find({
      select: { id: true },
      where: { phone, isActive: true },
    });
    if (holders.some((holder) => holder.id !== exceptId)) {
      throw new PhoneTakenException();
    }
  }
}
