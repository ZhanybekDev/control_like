import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import { isSeconded } from '../accounts/lib/secondment';
import { todayIsoInAppZone } from '../common/time.constants';
import { OrgUnitMember } from './entities/org-unit-member.entity';
import type { AuthenticatedUser } from '../auth/auth.types';
import type {
  AddOrgUnitMembersDto,
  CreateOrgUnitDto,
  UpdateOrgUnitDto,
} from './dto/org-unit.dto';
import { OrgUnit, type OrgUnitKind } from './entities/org-unit.entity';
import {
  CANDIDATES_SQL,
  KNOWN_POSITIONS_SQL,
  KNOWN_SUBDIVISIONS_SQL,
  LOCK_ORG_UNITS_SQL,
  PERSON_CARD_SQL,
  SUBDIVISION_PEOPLE_SQL,
  TERRITORIAL_SQL,
  UNIT_ANCESTORS_SQL,
  UNIT_PEOPLE_SQL,
  UNITS_SQL,
} from './org-units.sql';

/** Обязанности как их хранить: без краевых пробелов, пустые — `null`. */
const dutiesOf = (value: string | null | undefined): string | null => {
  const text = value?.trim() ?? '';
  return text === '' ? null : text;
};

/** Перевод названия — то же правило: пустой — `null`. */
const labelOf = dutiesOf;

export interface OrgUnitView {
  id: number;
  name: string;
  labelRu: string | null;
  labelKy: string | null;
  kind: OrgUnitKind;
  positions: string[];
  subdivisions: string[];
  parentId: number | null;
  sortOrder: number;
  staffQuota: number | null;
  duties: string | null;
  ownCount: number;
  holderName: string | null;
}

export interface TerritorialUnit {
  id: number;
  name: string;
  regionId: number | null;
  regionName: string | null;
  count: number;
}

export interface OrgPerson {
  accountId: number;
  fullName: string | null;
  position: string | null;
  pssiName: string | null;
  hasAvatar: boolean;
  updatedAt: Date;
}

/** Человек блока и почему он в нём (причин может быть несколько). */
export interface OrgUnitPerson extends OrgPerson {
  byPosition: boolean;
  bySubdivision: boolean;
  /** Добавлен поимённо. */
  pinned: boolean;
}

/** Действующий сотрудник и в каких блоках он стоит. */
export interface OrgCandidate extends OrgPerson {
  unitIds: number[];
  unitNames: string[];
}

/** Блок, в котором стоит человек, — с переводами названия. */
export interface OrgPersonUnit {
  id: number;
  name: string;
  labelRu: string | null;
  labelKy: string | null;
}

/**
 * Карточка человека из оргструктуры — что о нём можно знать любому коллеге.
 *
 * Телефона (он же логин входа), Telegram, кабинета, сроков командировки и
 * служебных полей здесь нет: их видит только `accounts.view` через
 * `GET /accounts/:id`. Instagram — `null`, если сотрудник скрыл его от
 * коллег; командировка — только место на сегодня, `null`, если он у себя.
 */
export interface OrgPersonCard {
  id: number;
  fullName: string | null;
  position: string | null;
  pssiName: string;
  username: string | null;
  birthDate: string | null;
  secondedTo: string | null;
  hasAvatar: boolean;
  updatedAt: Date;
  units: OrgPersonUnit[];
}

interface PersonCardRow {
  id: number;
  fullName: string | null;
  position: string | null;
  pssiName: string;
  username: string;
  showsInstagram: boolean;
  birthDate: string | null;
  secondedTo: string | null;
  secondedFrom: string | null;
  secondedUntil: string | null;
  hasAvatar: boolean;
  updatedAt: Date;
  units: OrgPersonUnit[];
}

/**
 * Оргструктура из блоков-подразделений. В блоке — все с его должностями
 * (`positions`), все из его подразделений (`subdivisions`) и люди поимённо
 * (`org_unit_member`); человек может стоять в нескольких блоках. Люди ПССИ
 * ещё и внутри блока «Территориальные подразделения» по подразделению.
 */
@Injectable()
export class OrgUnitsService {
  private readonly logger = new Logger(OrgUnitsService.name);

  constructor(
    @InjectRepository(OrgUnit) private readonly units: Repository<OrgUnit>,
  ) {}

  async list(): Promise<OrgUnitView[]> {
    const rows = await this.units.query<OrgUnitView[]>(UNITS_SQL);
    return rows.map((row) => ({
      ...row,
      parentId: row.parentId === null ? null : Number(row.parentId),
    }));
  }

  territorial(): Promise<TerritorialUnit[]> {
    return this.units.query<TerritorialUnit[]>(TERRITORIAL_SQL);
  }

  async people(unitId: number): Promise<OrgUnitPerson[]> {
    await this.mustExist(this.units.manager, unitId);
    return this.units.query<OrgUnitPerson[]>(UNIT_PEOPLE_SQL, [unitId]);
  }

  subdivisionPeople(subdivisionId: number): Promise<OrgUnitPerson[]> {
    return this.units.query<OrgUnitPerson[]>(SUBDIVISION_PEOPLE_SQL, [
      subdivisionId,
    ]);
  }

  /**
   * Карточка действующего сотрудника. Ответ собирается поле за полем, а не
   * копией строки: признак `showsInstagram` и сроки командировки нужны только
   * для решения и наружу не уходят.
   */
  async personCard(accountId: number): Promise<OrgPersonCard> {
    const [row] = await this.units.query<PersonCardRow[]>(PERSON_CARD_SQL, [
      accountId,
    ]);
    if (!row) throw new NotFoundException('Сотрудник не найден или уволен');
    return {
      id: row.id,
      fullName: row.fullName,
      position: row.position,
      pssiName: row.pssiName,
      username: row.showsInstagram ? row.username : null,
      birthDate: row.birthDate,
      secondedTo: isSeconded(row, todayIsoInAppZone()) ? row.secondedTo : null,
      hasAvatar: row.hasAvatar,
      updatedAt: row.updatedAt,
      units: row.units,
    };
  }

  async candidates(): Promise<OrgCandidate[]> {
    const rows = await this.units.query<OrgCandidate[]>(CANDIDATES_SQL);
    return rows.map((row) => ({ ...row, unitIds: row.unitIds.map(Number) }));
  }

  async create(
    dto: CreateOrgUnitDto,
    actor: AuthenticatedUser,
  ): Promise<OrgUnitView[]> {
    const created = await this.units.manager.transaction(async (manager) => {
      await manager.query(LOCK_ORG_UNITS_SQL);
      if (dto.parentId !== null) await this.assertParent(manager, dto.parentId);
      const positions = await this.knownPositions(manager, dto.positions ?? []);
      const subdivisions = await this.knownSubdivisions(
        manager,
        dto.subdivisions ?? [],
      );
      const last = await manager
        .createQueryBuilder(OrgUnit, 'u')
        .select('COALESCE(MAX(u.sortOrder), -1)', 'max')
        .where(
          dto.parentId === null ? 'u.parentId IS NULL' : 'u.parentId = :parent',
          { parent: dto.parentId },
        )
        .getRawOne<{ max: number }>();
      return manager.save(
        manager.create(OrgUnit, {
          name: dto.name,
          kind: dto.kind,
          positions,
          subdivisions,
          parentId: dto.parentId,
          staffQuota: dto.staffQuota ?? null,
          duties: dutiesOf(dto.duties),
          labelRu: labelOf(dto.labelRu),
          labelKy: labelOf(dto.labelKy),
          sortOrder: Number(last?.max ?? -1) + 1,
        }),
      );
    });
    this.logger.log(
      `Блок «${created.name}» #${created.id} заведён под #${created.parentId ?? 'вершина'}; ${actor.username}`,
    );
    return this.list();
  }

  async update(
    unitId: number,
    dto: UpdateOrgUnitDto,
    actor: AuthenticatedUser,
  ): Promise<OrgUnitView[]> {
    await this.units.manager.transaction(async (manager) => {
      await manager.query(LOCK_ORG_UNITS_SQL);
      const unit = await this.mustExist(manager, unitId);
      if (dto.parentId !== undefined && dto.parentId !== null) {
        if (dto.parentId === unit.id) {
          throw new BadRequestException(
            'Блок не может подчиняться самому себе',
          );
        }
        await this.assertParent(manager, dto.parentId);
        const chain = await manager.query<{ id: number }[]>(
          UNIT_ANCESTORS_SQL,
          [dto.parentId],
        );
        if (chain.some((row) => Number(row.id) === unit.id)) {
          throw new ConflictException(
            'Так получится круг: вышестоящий блок сам стоит под этим',
          );
        }
      }
      if (dto.kind !== undefined && unit.kind === 'territorial') {
        throw new BadRequestException(
          'Вид блока территориальных подразделений не меняется',
        );
      }
      if (
        (dto.positions !== undefined || dto.subdivisions !== undefined) &&
        unit.kind === 'territorial'
      ) {
        throw new BadRequestException(
          'Люди ПССИ стоят здесь по подразделению сами — состав этому блоку не задаётся',
        );
      }
      const positions =
        dto.positions === undefined
          ? undefined
          : await this.knownPositions(manager, dto.positions);
      const subdivisions =
        dto.subdivisions === undefined
          ? undefined
          : await this.knownSubdivisions(manager, dto.subdivisions);
      await manager.update(
        OrgUnit,
        { id: unit.id },
        {
          ...(dto.name === undefined ? {} : { name: dto.name }),
          ...(dto.kind === undefined ? {} : { kind: dto.kind }),
          ...(positions === undefined ? {} : { positions }),
          ...(subdivisions === undefined ? {} : { subdivisions }),
          ...(dto.parentId === undefined ? {} : { parentId: dto.parentId }),
          ...(dto.sortOrder === undefined ? {} : { sortOrder: dto.sortOrder }),
          ...(dto.staffQuota === undefined
            ? {}
            : { staffQuota: dto.staffQuota }),
          ...(dto.duties === undefined ? {} : { duties: dutiesOf(dto.duties) }),
          ...(dto.labelRu === undefined
            ? {}
            : { labelRu: labelOf(dto.labelRu) }),
          ...(dto.labelKy === undefined
            ? {}
            : { labelKy: labelOf(dto.labelKy) }),
        },
      );
    });
    this.logger.log(`Блок #${unitId} изменён; ${actor.username}`);
    return this.list();
  }

  /**
   * Удаление — только блока без подчинённых блоков (иначе 409: ветка
   * рассыпалась бы). Люди уходят вместе с блоком: добавленных поимённо
   * убирает `ON DELETE CASCADE` у `org_unit_member`.
   */
  async remove(
    unitId: number,
    actor: AuthenticatedUser,
  ): Promise<OrgUnitView[]> {
    await this.units.manager.transaction(async (manager) => {
      await manager.query(LOCK_ORG_UNITS_SQL);
      const unit = await this.mustExist(manager, unitId);
      if (await manager.exists(OrgUnit, { where: { parentId: unit.id } })) {
        throw new ConflictException(
          'У блока есть подчинённые блоки — сначала перенесите или удалите их',
        );
      }
      await manager.delete(OrgUnit, { id: unit.id });
    });
    this.logger.log(`Блок #${unitId} удалён; ${actor.username}`);
    return this.list();
  }

  /**
   * Добавить людей поимённо — «кого-то конкретного». Человек может уже
   * стоять в другом блоке: он будет в обоих. Повтор — не ошибка.
   */
  async addMembers(
    unitId: number,
    dto: AddOrgUnitMembersDto,
    actor: AuthenticatedUser,
  ): Promise<void> {
    await this.units.manager.transaction(async (manager) => {
      const unit = await this.mustExist(manager, unitId);
      if (unit.kind === 'territorial') {
        throw new BadRequestException(
          'Люди ПССИ попадают сюда сами — по подразделению в карточке',
        );
      }
      const ids = [...new Set(dto.accountIds)];
      const found = await manager.count(Account, {
        where: { id: In(ids), isActive: true },
      });
      if (found !== ids.length) {
        throw new NotFoundException('Сотрудник не найден или уволен');
      }
      await manager
        .createQueryBuilder()
        .insert()
        .into(OrgUnitMember)
        .values(ids.map((accountId) => ({ unitId: unit.id, accountId })))
        .orIgnore()
        .execute();
    });
    this.logger.log(
      `В блок #${unitId} добавлены поимённо #${dto.accountIds.join(', #')}; ${actor.username}`,
    );
  }

  async removeMember(
    unitId: number,
    accountId: number,
    actor: AuthenticatedUser,
  ): Promise<void> {
    const result = await this.units.manager.delete(OrgUnitMember, {
      unitId,
      accountId,
    });
    if (!result.affected) {
      throw new NotFoundException(
        'Человек не добавлен поимённо — он в блоке по должности или подразделению: уберите их из состава блока',
      );
    }
    this.logger.log(
      `Из блока #${unitId} убран #${accountId}; ${actor.username}`,
    );
  }

  /** Подразделения блока — только из справочника «Конфигурация → Подразделение». */
  private async knownSubdivisions(
    manager: EntityManager,
    subdivisions: readonly string[],
  ): Promise<string[]> {
    const unique = [...new Set(subdivisions)];
    if (unique.length === 0) return [];
    const rows = await manager.query<{ value: string }[]>(
      KNOWN_SUBDIVISIONS_SQL,
      [unique],
    );
    const known = new Set(rows.map((row) => row.value));
    const unknown = unique.filter((name) => !known.has(name));
    if (unknown.length > 0) {
      throw new BadRequestException(
        `Нет в справочнике подразделений: ${unknown.join(', ')}`,
      );
    }
    return unique.sort((a, b) => a.localeCompare(b, 'ru'));
  }

  /**
   * Должности блока — только из справочника «Конфигурация → Должность»:
   * иначе опечатка завела бы блоку должность, которой нет ни у кого.
   */
  private async knownPositions(
    manager: EntityManager,
    positions: readonly string[],
  ): Promise<string[]> {
    const unique = [...new Set(positions)];
    if (unique.length === 0) return [];
    const rows = await manager.query<{ value: string }[]>(KNOWN_POSITIONS_SQL, [
      unique,
    ]);
    const known = new Set(rows.map((row) => row.value));
    const unknown = unique.filter((title) => !known.has(title));
    if (unknown.length > 0) {
      throw new BadRequestException(
        `Нет в справочнике должностей: ${unknown.join(', ')}`,
      );
    }
    return unique.sort((a, b) => a.localeCompare(b, 'ru'));
  }

  private async mustExist(
    manager: EntityManager,
    unitId: number,
  ): Promise<OrgUnit> {
    const unit = await manager.findOne(OrgUnit, { where: { id: unitId } });
    if (!unit) throw new NotFoundException('Блок не найден');
    return unit;
  }

  private async assertParent(
    manager: EntityManager,
    parentId: number,
  ): Promise<void> {
    const parent = await manager.findOne(OrgUnit, { where: { id: parentId } });
    if (!parent) throw new NotFoundException('Вышестоящий блок не найден');
    if (parent.kind === 'territorial') {
      throw new BadRequestException(
        'Под территориальными подразделениями блоки не заводятся — там ПССИ',
      );
    }
  }
}
