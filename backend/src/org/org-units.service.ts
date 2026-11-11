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
import type { AuthenticatedUser } from '../auth/auth.types';
import type {
  AddOrgUnitMembersDto,
  CreateOrgUnitDto,
  UpdateOrgUnitDto,
} from './dto/org-unit.dto';
import { OrgUnit, type OrgUnitKind } from './entities/org-unit.entity';
import {
  CANDIDATES_SQL,
  CENTRAL_OFFICE,
  KNOWN_POSITIONS_SQL,
  LOCK_ORG_UNITS_SQL,
  SUBDIVISION_PEOPLE_SQL,
  TERRITORIAL_SQL,
  UNIT_ANCESTORS_SQL,
  UNIT_PEOPLE_SQL,
  UNITS_SQL,
} from './org-units.sql';

export interface OrgUnitView {
  id: number;
  name: string;
  kind: OrgUnitKind;
  positions: string[];
  parentId: number | null;
  sortOrder: number;
  staffQuota: number | null;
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
  /** Закреплён вручную, а не стоит по должности. */
  pinned: boolean;
}

export interface OrgCandidate extends OrgPerson {
  /** Где стоит сейчас — по закреплению или по должности; `null` — нигде. */
  orgUnitId: number | null;
  orgUnitName: string | null;
  /** У скольких блоков его должность: 0 — ни у одного, 2+ — спорная. */
  titleUnits: number;
}

/**
 * Оргструктура из блоков-подразделений. Люди Центрального аппарата стоят в
 * блоках по должности (`org_unit.positions`), спорные — по закреплению
 * (`account.orgUnitId`); люди ПССИ — внутри блока «Территориальные
 * подразделения» по своему подразделению.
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

  async people(unitId: number): Promise<OrgPerson[]> {
    await this.mustExist(this.units.manager, unitId);
    return this.units.query<OrgPerson[]>(UNIT_PEOPLE_SQL, [unitId]);
  }

  subdivisionPeople(subdivisionId: number): Promise<OrgPerson[]> {
    return this.units.query<OrgPerson[]>(SUBDIVISION_PEOPLE_SQL, [
      subdivisionId,
    ]);
  }

  candidates(): Promise<OrgCandidate[]> {
    return this.units.query<OrgCandidate[]>(CANDIDATES_SQL);
  }

  async create(
    dto: CreateOrgUnitDto,
    actor: AuthenticatedUser,
  ): Promise<OrgUnitView[]> {
    const created = await this.units.manager.transaction(async (manager) => {
      await manager.query(LOCK_ORG_UNITS_SQL);
      if (dto.parentId !== null) await this.assertParent(manager, dto.parentId);
      const positions = await this.knownPositions(manager, dto.positions ?? []);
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
          parentId: dto.parentId,
          staffQuota: dto.staffQuota ?? null,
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
      if (dto.positions !== undefined && unit.kind === 'territorial') {
        throw new BadRequestException(
          'Люди ПССИ стоят по подразделению, должности этому блоку не задаются',
        );
      }
      const positions =
        dto.positions === undefined
          ? undefined
          : await this.knownPositions(manager, dto.positions);
      await manager.update(
        OrgUnit,
        { id: unit.id },
        {
          ...(dto.name === undefined ? {} : { name: dto.name }),
          ...(dto.kind === undefined ? {} : { kind: dto.kind }),
          ...(positions === undefined ? {} : { positions }),
          ...(dto.parentId === undefined ? {} : { parentId: dto.parentId }),
          ...(dto.sortOrder === undefined ? {} : { sortOrder: dto.sortOrder }),
          ...(dto.staffQuota === undefined
            ? {}
            : { staffQuota: dto.staffQuota }),
        },
      );
    });
    this.logger.log(`Блок #${unitId} изменён; ${actor.username}`);
    return this.list();
  }

  /**
   * Удаление — только блока без подчинённых блоков (иначе 409: ветка
   * рассыпалась бы). Люди уходят вместе с блоком: стоявшие по должности —
   * потому что блока с их должностью больше нет, закреплённые — закрепление
   * снимает `ON DELETE SET NULL`.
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
   * Закрепить людей в блоке — исключение для спорной должности (она есть у
   * нескольких блоков). Закреплённый в другом блоке переезжает.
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
      const found = await manager.find(Account, {
        where: { id: In(dto.accountIds) },
        select: { id: true, pssiName: true, isActive: true },
      });
      if (found.length !== new Set(dto.accountIds).size) {
        throw new NotFoundException('Сотрудник не найден');
      }
      if (found.some((account) => account.pssiName !== CENTRAL_OFFICE)) {
        throw new BadRequestException(
          'В блоки ставятся сотрудники Центрального аппарата',
        );
      }
      await manager.update(
        Account,
        { id: In(dto.accountIds) },
        { orgUnitId: unit.id },
      );
    });
    this.logger.log(
      `В блок #${unitId} посажены #${dto.accountIds.join(', #')}; ${actor.username}`,
    );
  }

  async removeMember(
    unitId: number,
    accountId: number,
    actor: AuthenticatedUser,
  ): Promise<void> {
    const result = await this.units.manager.update(
      Account,
      { id: accountId, orgUnitId: unitId },
      { orgUnitId: null },
    );
    if (!result.affected) {
      throw new NotFoundException(
        'Человек не закреплён в блоке — он стоит в нём по должности: уберите должность из блока или смените её в карточке',
      );
    }
    this.logger.log(
      `Из блока #${unitId} откреплён #${accountId}; ${actor.username}`,
    );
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
