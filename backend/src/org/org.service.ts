import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import type { AuthenticatedUser } from '../auth/auth.types';
import { isUniqueViolation } from '../common/db.constants';
import { todayIsoInAppZone } from '../common/time.constants';
import type { CreatePositionDto } from './dto/create-position.dto';
import type { OrgNode, OrgUnplaced } from './dto/org-node.dto';
import { OrgPosition } from './entities/org-position.entity';
import {
  ALL_NODES_SQL,
  ANCESTORS_SQL,
  CHILDREN_SQL,
  NODE_BY_ID_SQL,
  UNPLACED_SQL,
} from './org.sql';
import { positionKey } from './position-resolver';

/**
 * Право, по которому в узле дерева показывается роль логина.
 *
 * Роль — это допуск, а не кадровый атрибут (см. docs/ROLES.md): знать, кто
 * администратор, а кто кадровик, коллеге незачем, а тому, кто раздаёт доступы,
 * нужно. Решает сервер: спрятанное в разметке всё равно доехало бы в браузер.
 */
const ROLE_VISIBLE_PERMISSION = 'accounts.view';

export function canSeeRole(actor: AuthenticatedUser): boolean {
  return (
    actor.isSuperuser || actor.permissions.includes(ROLE_VISIBLE_PERMISSION)
  );
}

/**
 * Дерево должностей: кто кому подчиняется — по местам, а не по людям.
 *
 * Узел — должность в подразделении, человек лишь занимает её. Поэтому здесь
 * два разных вопроса: «кому подчиняется должность» (это и есть структура,
 * её меняет кадровик) и «кто на должности стоит» (это карточка сотрудника,
 * и меняется она там — `AccountsService` сам прикрепляет карточку к узлу).
 */
@Injectable()
export class OrgService {
  private readonly logger = new Logger(OrgService.name);

  constructor(
    @InjectRepository(OrgPosition)
    private readonly positions: Repository<OrgPosition>,
    @InjectRepository(Account)
    private readonly accounts: Repository<Account>,
  ) {}

  /**
   * Всё дерево разом — плоским списком, собирает его клиент.
   *
   * Плоским, а не вложенным: должности в JSON с вложенностью весят столько же,
   * но клиенту всё равно нужна карта «id → узел», чтобы раскрывать ветки и
   * строить хлебные крошки. Отдать дерево значило бы заставить его развернуть
   * вложенность обратно в карту.
   */
  tree(includeInactive: boolean, withRole: boolean): Promise<OrgNode[]> {
    return this.query(ALL_NODES_SQL, [
      todayIsoInAppZone(),
      withRole,
      includeInactive,
    ]);
  }

  /** Подчинённые должности узла; без `parentId` — корни дерева. */
  children(
    parentId: number | undefined,
    includeInactive: boolean,
    withRole: boolean,
  ): Promise<OrgNode[]> {
    return this.query(CHILDREN_SQL, [
      todayIsoInAppZone(),
      withRole,
      includeInactive,
      parentId ?? null,
    ]);
  }

  /**
   * Одна должность по идентификатору — ответ на смену вышестоящей и на
   * создание. Держатели считаются как в дереве по умолчанию — только
   * действующие, иначе узел в ответе разошёлся бы с тем, что рядом на экране.
   */
  async node(id: number, withRole: boolean): Promise<OrgNode> {
    const rows = await this.query(NODE_BY_ID_SQL, [
      todayIsoInAppZone(),
      withRole,
      false,
      id,
    ]);
    if (rows.length === 0) {
      throw new NotFoundException('Должность не найдена');
    }
    return rows[0];
  }

  /** Сотрудники, которых в дереве нет: должность в карточке не проставлена. */
  unplaced(): Promise<OrgUnplaced[]> {
    return this.accounts.query<OrgUnplaced[]>(UNPLACED_SQL);
  }

  /**
   * Смена вышестоящей должности.
   *
   * Три отказа, и все три разные по смыслу, поэтому и коды разные: нет такой
   * должности (404), сама себе вышестоящая (400), круг в иерархии (409).
   * Свести их к одному «нельзя» значило бы оставить кадровика гадать, что
   * именно он сделал не так.
   */
  async setParent(
    positionId: number,
    parentId: number | null,
    actor: AuthenticatedUser,
  ): Promise<OrgNode> {
    const position = await this.positions.findOne({
      where: { id: positionId },
      select: { id: true, title: true, pssiName: true, parentId: true },
    });
    if (!position) {
      throw new NotFoundException('Должность не найдена');
    }

    if (parentId !== null) {
      await this.assertCanHang(positionId, parentId);
    }

    await this.positions.update({ id: positionId }, { parentId });
    // Кто кому переподчинил должность — вопрос, который задают спустя недели.
    this.logger.log(
      `Вышестоящая должность для «${position.title}» (${position.pssiName}, #${positionId}): ` +
        `#${position.parentId ?? 'нет'} → #${parentId ?? 'нет'}; ` +
        `сменил ${actor.username} (#${actor.id})`,
    );

    return this.node(positionId, canSeeRole(actor));
  }

  /**
   * Новая должность — вакантная, ради структуры.
   *
   * Занятые появляются сами из карточек; этот путь — для мест, на которых пока
   * никого. Такая же пара «подразделение + название» уже есть — 409: вторая
   * строка с тем же ключом всё равно не пройдёт уникальность, а кадровику
   * надо сказать, что должность уже заведена, а не «что-то пошло не так».
   */
  async create(
    dto: CreatePositionDto,
    actor: AuthenticatedUser,
  ): Promise<OrgNode> {
    const key = positionKey(dto.pssiName, dto.title);
    if (key === null) {
      throw new BadRequestException('Название должности обязательно');
    }
    const parentId = dto.parentId ?? null;
    if (parentId !== null) {
      const parent = await this.positions.findOne({
        where: { id: parentId },
        select: { id: true },
      });
      if (!parent)
        throw new NotFoundException('Вышестоящая должность не найдена');
    }

    let created: OrgPosition;
    try {
      created = await this.positions.save(
        this.positions.create({ ...key, parentId }),
      );
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      throw new ConflictException(
        `Должность «${key.title}» в подразделении «${key.pssiName}» уже есть`,
      );
    }
    this.logger.log(
      `Должность «${key.title}» (${key.pssiName}) заведена как #${created.id}` +
        ` под #${parentId ?? 'корень'}; завёл ${actor.username} (#${actor.id})`,
    );
    return this.node(created.id, canSeeRole(actor));
  }

  /**
   * Удаление должности — только пустой и без подчинённых.
   *
   * Занятую удалять нельзя даже с `SET NULL`: люди молча выпали бы из дерева,
   * а кадровик узнал бы об этом из списка «без должности» спустя время.
   * С подчинёнными — тоже: ветка стала бы россыпью корней. Оба случая — 409:
   * это не ошибка запроса, а состояние, которое сначала надо разобрать.
   */
  async remove(positionId: number, actor: AuthenticatedUser): Promise<void> {
    const position = await this.positions.findOne({
      where: { id: positionId },
      select: { id: true, title: true, pssiName: true },
    });
    if (!position) {
      throw new NotFoundException('Должность не найдена');
    }
    // Включая выключенных: их карточки всё ещё ссылаются на должность, и
    // после возвращения на работу человек должен оказаться на своём месте.
    const holders = await this.accounts.count({ where: { positionId } });
    if (holders > 0) {
      throw new ConflictException(
        'На должности стоят сотрудники — сначала переведите их',
      );
    }
    const children = await this.positions.count({
      where: { parentId: positionId },
    });
    if (children > 0) {
      throw new ConflictException(
        'У должности есть подчинённые должности — сначала переподчините их',
      );
    }

    await this.positions.delete({ id: positionId });
    this.logger.log(
      `Должность «${position.title}» (${position.pssiName}, #${positionId}) удалена; ` +
        `удалил ${actor.username} (#${actor.id})`,
    );
  }

  /**
   * Цепочка вверх от должности, включая её саму.
   *
   * Один запрос на любую глубину. Порядок не гарантируется и не нужен: оба
   * вопроса к этой цепочке — «есть ли в ней такая-то».
   */
  async ancestorsOf(positionId: number): Promise<number[]> {
    const rows = await this.positions.query<{ id: number }[]>(ANCESTORS_SQL, [
      positionId,
    ]);
    return rows.map((row) => Number(row.id));
  }

  /**
   * Стоит ли сотрудник `candidateId` выше сотрудника `accountId` по иерархии.
   *
   * По должностям: должность первого — среди вышестоящих у должности второго.
   * Строго выше: коллеги на одной должности друг другу не начальники, иначе
   * «оповестить» превратилось бы в «написать соседу по столу». Тот, кто в
   * дереве не стоит, ни над кем не стоит и ни под кем — обе стороны обязаны
   * иметь должность.
   */
  async isAncestor(candidateId: number, accountId: number): Promise<boolean> {
    if (candidateId === accountId) return false;
    const [candidate, subject] = await Promise.all([
      this.positionOf(candidateId),
      this.positionOf(accountId),
    ]);
    if (candidate === null || subject === null || candidate === subject) {
      return false;
    }
    const chain = await this.ancestorsOf(subject);
    return chain.includes(candidate);
  }

  /** Должность сотрудника; `null` — не проставлена или сотрудника нет. */
  async positionOf(accountId: number): Promise<number | null> {
    const account = await this.accounts.findOne({
      where: { id: accountId },
      select: { id: true, positionId: true },
    });
    return account?.positionId ?? null;
  }

  /**
   * Можно ли подвесить должность под `parentId`: та есть, это не она сама и
   * круг не замкнётся. Круг ищется вверх от НАЗНАЧАЕМОЙ вышестоящей: если по
   * цепочке её начальников встретится сама должность, связь замкнёт кольцо, и
   * дерево перестанет быть деревом. Проверка обязана быть здесь, а не в
   * интерфейсе: тот же маршрут дёргают из скриптов.
   */
  private async assertCanHang(
    positionId: number,
    parentId: number,
  ): Promise<void> {
    if (parentId === positionId) {
      throw new BadRequestException('Должность не может подчиняться сама себе');
    }
    const parent = await this.positions.findOne({
      where: { id: parentId },
      select: { id: true },
    });
    if (!parent) {
      throw new NotFoundException('Вышестоящая должность не найдена');
    }
    const ancestors = await this.ancestorsOf(parentId);
    if (ancestors.includes(positionId)) {
      throw new ConflictException(
        'Нельзя подчинить должность её же подчинённой — получился бы круг',
      );
    }
  }

  private query(sql: string, parameters: unknown[]): Promise<OrgNode[]> {
    return this.positions.query<OrgNode[]>(sql, parameters);
  }
}
