import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { User } from '../users/entities/user.entity';
import {
  ALL_PERMISSIONS,
  DEFAULT_MAILINGS,
  ROLES_MANAGE,
  findManageWithoutView,
  isGrantable,
  isMailing,
} from '../auth/permissions';
import { CreateRoleDto } from './dto/create-role.dto';
import { SetRolePermissionsDto } from './dto/set-role-permissions.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { RolePermission } from './entities/role-permission.entity';
import { Role } from './entities/role.entity';

// Роль вместе с тем, что нужно интерфейсу для показа и для защиты от глупостей:
// сколько людей на ней сидит (роль с людьми не удаляется) и какие права выданы.
export interface RoleView {
  id: number;
  code: string;
  name: string;
  isSystem: boolean;
  isSuperuser: boolean;
  isDefault: boolean;
  // Ждут ли от людей этой роли КПД. Интерфейсу нужно и для галочки в форме, и
  // чтобы объяснить, почему у человека нет отчёта.
  writesKpd: boolean;
  permissions: string[];
  memberCount: number;
}

// Разрешение на доступ, каким его видит guard. `isSuperuser` отвечает «да» на
// любое право, включая то, которое появится в каталоге завтра.
export interface RoleAccess {
  name: string;
  isSuperuser: boolean;
  permissions: ReadonlySet<string>;
}

// COUNT(*) приходит из Postgres строкой, а не числом — отсюда Number() ниже.
interface MemberCountRow {
  role: string;
  count: string;
}

const CODE_PATTERN = /^[a-z][a-z0-9_]{1,31}$/;

@Injectable()
export class RolesService {
  // Права спрашиваются на каждый авторизованный запрос, а строк здесь — десятки.
  // Держим их в памяти процесса и сбрасываем на любой записи; Redis для такого
  // объёма был бы лишней инфраструктурой.
  //
  // Два следствия, о которые легко споткнуться:
  //   1. Правка ролей напрямую в SQL кэш не сбрасывает — нужен перезапуск.
  //   2. Кэш процессный. Появится вторая реплика бэкенда — снятое право
  //      подействует только на той, что приняла запись; тогда сброс придётся
  //      вынести во внешнее хранилище. Сейчас реплика одна (docker-compose.yml).
  private cache: Map<string, RoleAccess> | null = null;

  constructor(
    @InjectRepository(Role)
    private readonly roles: Repository<Role>,
    @InjectRepository(RolePermission)
    private readonly rolePermissions: Repository<RolePermission>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
  ) {}

  async findAll(): Promise<RoleView[]> {
    const roles = await this.roles.find({
      relations: { permissions: true },
      order: { name: 'ASC' },
    });
    const counts = await this.memberCounts();
    return roles.map((role) => this.toView(role, counts.get(role.code) ?? 0));
  }

  // Доступ роли для guard'а. Отсутствие роли — не «нет прав», а поломанные
  // данные: внешний ключ user.role → role.code делает это невозможным, и если
  // такое случилось, тихо отвечать «403» значит прятать порчу базы.
  async accessFor(roleCode: string): Promise<RoleAccess> {
    const cache = await this.ensureCache();
    const access = cache.get(roleCode);
    if (!access) {
      throw new NotFoundException(
        `Роль "${roleCode}" не найдена, хотя на неё ссылается пользователь`,
      );
    }
    return access;
  }

  async defaultRoleCode(): Promise<string> {
    const role = await this.roles.findOne({ where: { isDefault: true } });
    if (!role) {
      throw new NotFoundException(
        'Не задана роль по умолчанию — новому логину нечего присвоить',
      );
    }
    return role.code;
  }

  /**
   * Коды ролей, от которых КПД не ждут.
   *
   * Отдаётся именно список «освобождённых», а не «обязанных»: обязаны почти все,
   * и пустой ответ здесь означает «поведение как раньше» — по нему вызывающий
   * может сразу пропустить всю дополнительную работу.
   */
  async roleCodesWithoutKpd(): Promise<string[]> {
    const roles = await this.roles.find({ where: { writesKpd: false } });
    return roles.map((role) => role.code);
  }

  async assertRoleExists(code: string): Promise<void> {
    const exists = await this.roles.exists({ where: { code } });
    if (!exists) {
      throw new BadRequestException(`Роль "${code}" не существует`);
    }
  }

  async create(dto: CreateRoleDto): Promise<RoleView> {
    const code = dto.code.trim().toLowerCase();
    const name = dto.name.trim();
    if (!CODE_PATTERN.test(code)) {
      throw new BadRequestException(
        'Код роли: латинские буквы в нижнем регистре, цифры и подчёркивание, от 2 до 32 символов, начиная с буквы',
      );
    }
    if (await this.roles.exists({ where: { code } })) {
      throw new ConflictException(`Роль с кодом "${code}" уже есть`);
    }
    if (await this.roles.exists({ where: { name } })) {
      throw new ConflictException(`Роль с названием «${name}» уже есть`);
    }

    // Роль и её подписки — одна запись, а не две.
    //
    // Права новая роль не получает: их администратор выдаёт осознанно. Подписки
    // получает, иначе она молча перестанет получать письма — существующим ролям
    // то же самое расставила миграция SeedMailingSubscriptions. А раз роль без
    // подписок и есть тот самый отказ, наполовину созданной она остаться не
    // должна: упавшая вторая запись откатит первую, и администратор повторит
    // создание, а не упрётся в «роль с таким кодом уже есть».
    const saved = await this.roles.manager.transaction(async (manager) => {
      const created = await manager.save(Role, {
        code,
        name,
        isSystem: false,
        isSuperuser: false,
        isDefault: false,
        writesKpd: dto.writesKpd ?? true,
      });
      if (DEFAULT_MAILINGS.length > 0) {
        await manager.insert(
          RolePermission,
          DEFAULT_MAILINGS.map((permission) => ({
            roleId: created.id,
            permission,
          })),
        );
      }
      return created;
    });

    this.invalidate();
    const subscriptions = DEFAULT_MAILINGS.map((permission) =>
      this.rolePermissions.create({ roleId: saved.id, permission }),
    );
    return this.toView({ ...saved, permissions: subscriptions }, 0);
  }

  async update(id: number, dto: UpdateRoleDto): Promise<RoleView> {
    const role = await this.getOrThrow(id);
    const name = dto.name.trim();
    const duplicate = await this.roles.findOne({ where: { name } });
    if (duplicate && duplicate.id !== role.id) {
      throw new ConflictException(`Роль с названием «${name}» уже есть`);
    }
    role.name = name;
    // Отсутствие поля — «не трогать»: форма переименования шлёт одно название,
    // и читать её молчание как «снять галочку» значило бы менять то, чего никто
    // не просил.
    if (dto.writesKpd !== undefined) {
      role.writesKpd = dto.writesKpd;
    }
    await this.roles.save(role);
    this.invalidate();
    return this.findOneView(role.id);
  }

  async remove(id: number): Promise<void> {
    const role = await this.getOrThrow(id);
    if (role.isSystem) {
      throw new ConflictException(
        `Роль «${role.name}» системная: на ней держится вход в приложение, удалить её нельзя`,
      );
    }
    const members = await this.users.count({ where: { role: role.code } });
    if (members > 0) {
      throw new ConflictException(
        `На роли «${role.name}» ${members} чел. Сначала переведите их на другую роль`,
      );
    }
    await this.roles.delete(role.id);
    this.invalidate();
  }

  async setPermissions(
    id: number,
    dto: SetRolePermissionsDto,
  ): Promise<RoleView> {
    const role = await this.getOrThrow(id);
    const requested = [...new Set(dto.permissions)];

    // Полный доступ — про ВОЗМОЖНОСТИ, и отдельные права такой роли не нужны:
    // она отвечает «да» на любое. Но подписка на рассылку не возможность, а
    // выбор — получать письмо или нет. Запрет распространялся бы и на неё, и
    // администратор не смог бы подписать себя ни на что: дни рождения и сбор
    // на подарок он получает сейчас, и отнять их молча нельзя.
    if (role.isSuperuser && requested.some((code) => !isMailing(code))) {
      throw new BadRequestException(
        `У роли «${role.name}» полный доступ по определению — отдельные права ей не выдаются и не снимаются. Подписки на рассылки настраиваются и у неё.`,
      );
    }

    const unknown = requested.filter((permission) => !isGrantable(permission));
    if (unknown.length > 0) {
      throw new BadRequestException(
        `Неизвестные права или рассылки: ${unknown.join(', ')}. Допустимые перечислены в GET /api/roles/permissions`,
      );
    }
    const orphanManage = findManageWithoutView(requested);
    if (orphanManage.length > 0) {
      throw new BadRequestException(
        `Нельзя дать «изменение» без «просмотра»: ${orphanManage.join(', ')}`,
      );
    }
    // Третий путь к тому же обрыву, что и смена роли сотрудника: роль теряет
    // право раздавать доступы. Если она была последней способной, вернуть
    // право станет некому.
    //
    // `permissions` не загружены — считаем, что право было: пропустить проверку
    // из-за незагруженной связи хуже, чем лишний раз её выполнить.
    const hadRolesManage =
      role.permissions === undefined ||
      role.permissions.some((row) => row.permission === ROLES_MANAGE);
    if (hadRolesManage && !requested.includes(ROLES_MANAGE)) {
      await this.assertSomebodyElseManagesRoles(role.code);
    }

    // Полная замена набора в одной транзакции: частично применённые права —
    // это дыра, которая живёт до следующего сохранения.
    await this.roles.manager.transaction(async (manager) => {
      await manager.delete(RolePermission, { roleId: role.id });
      if (requested.length > 0) {
        await manager.insert(
          RolePermission,
          requested.map((permission) => ({ roleId: role.id, permission })),
        );
      }
    });
    this.invalidate();
    return this.findOneView(role.id);
  }

  private async findOneView(id: number): Promise<RoleView> {
    const role = await this.roles.findOne({
      where: { id },
      relations: { permissions: true },
    });
    if (!role) {
      throw new NotFoundException(`Роль #${id} не найдена`);
    }
    const counts = await this.memberCounts();
    return this.toView(role, counts.get(role.code) ?? 0);
  }

  private async getOrThrow(id: number): Promise<Role> {
    const role = await this.roles.findOne({
      where: { id },
      relations: { permissions: true },
    });
    if (!role) {
      throw new NotFoundException(`Роль #${id} не найдена`);
    }
    return role;
  }

  private async memberCounts(): Promise<Map<string, number>> {
    const rows: MemberCountRow[] = await this.users
      .createQueryBuilder('user')
      .select('user.role', 'role')
      .addSelect('COUNT(*)', 'count')
      .where('user.disabledAt IS NULL')
      .groupBy('user.role')
      .getRawMany<MemberCountRow>();
    return new Map(rows.map((row) => [row.role, Number(row.count)]));
  }

  private toView(
    role: Role & { permissions?: RolePermission[] },
    memberCount: number,
  ): RoleView {
    const granted = (role.permissions ?? []).map((row) => row.permission);
    return {
      id: role.id,
      code: role.code,
      name: role.name,
      isSystem: role.isSystem,
      isSuperuser: role.isSuperuser,
      isDefault: role.isDefault,
      writesKpd: role.writesKpd,
      // Полный доступ синтезирует ПРАВА, но не подписки: последние у любой роли
      // читаются из базы. Иначе страница показала бы администратору каждую
      // рассылку отмеченной, а приходить они не будут — интерфейс соврал бы.
      permissions: (role.isSuperuser
        ? [...ALL_PERMISSIONS, ...granted.filter((code) => isMailing(code))]
        : granted
      ).sort(),
      memberCount,
    };
  }

  private async ensureCache(): Promise<Map<string, RoleAccess>> {
    if (this.cache) {
      return this.cache;
    }
    const roles = await this.roles.find({ relations: { permissions: true } });
    const cache = new Map<string, RoleAccess>();
    for (const role of roles) {
      cache.set(role.code, {
        name: role.name,
        isSuperuser: role.isSuperuser,
        permissions: new Set(role.permissions.map((row) => row.permission)),
      });
    }
    this.cache = cache;
    return cache;
  }

  private invalidate(): void {
    this.cache = null;
  }

  // Коды ролей, чьи носители умеют раздавать доступы. `excludedRoleCode` —
  // роль, которая прямо сейчас это право теряет: считаем по состоянию ПОСЛЕ
  // изменения, иначе проверка всегда находила бы саму себя и ничего не ловила.
  private async roleCodesThatManageRoles(
    excludedRoleCode: string | null = null,
  ): Promise<string[]> {
    const roles = await this.roles.find({ relations: { permissions: true } });
    return roles
      .filter(
        (role) =>
          role.code !== excludedRoleCode &&
          (role.isSuperuser ||
            role.permissions.some((row) => row.permission === ROLES_MANAGE)),
      )
      .map((role) => role.code);
  }

  // Снятие `roles.manage` с роли: убеждаемся, что кто-то другой раздавать
  // доступы всё ещё может.
  private async assertSomebodyElseManagesRoles(
    losingRoleCode: string,
  ): Promise<void> {
    const capable = await this.roleCodesThatManageRoles(losingRoleCode);
    if (capable.length === 0) {
      throw new ConflictException(
        'Это последняя роль, которая может управлять ролями — сняв с неё это право, вернуть его будет некому',
      );
    }
    const holders = await this.users.count({
      where: capable.map((code) => ({ role: code, disabledAt: IsNull() })),
    });
    if (holders === 0) {
      throw new ConflictException(
        'Это единственная роль с живыми носителями, способная управлять ролями — сняв с неё это право, вернуть его будет некому',
      );
    }
  }

  // Роль, потеряв это право, оставила бы приложение без единого человека,
  // способного раздавать доступы. Проверяется и при смене роли сотрудника, и
  // при снятии права — вернуть его было бы уже некому.
  async assertNotLastRoleManager(excludedUserId: number | null): Promise<void> {
    const capable = await this.roleCodesThatManageRoles();
    if (capable.length === 0) {
      throw new ConflictException(
        'Ни у одной роли не осталось права управлять ролями',
      );
    }
    const holders = await this.users
      .createQueryBuilder('user')
      .where('user.role IN (:...codes)', { codes: capable })
      .andWhere('user.disabledAt IS NULL')
      .andWhere(
        excludedUserId === null ? '1 = 1' : 'user.id != :excludedUserId',
        { excludedUserId: excludedUserId ?? 0 },
      )
      .getCount();
    if (holders === 0) {
      throw new ConflictException(
        'Это последний человек, который может управлять ролями — иначе доступы станет некому раздавать',
      );
    }
  }
}
