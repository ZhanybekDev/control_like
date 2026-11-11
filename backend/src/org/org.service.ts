import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import type { AuthenticatedUser } from '../auth/auth.types';
import { isUniqueViolation } from '../common/db.constants';
import { todayIsoInAppZone } from '../common/time.constants';
import type { CreatePositionDto } from './dto/create-position.dto';
import type { OrgNode, OrgUnplaced, OrgSecondment } from './dto/org-node.dto';
import { OrgPosition } from './entities/org-position.entity';
import {
  ALL_NODES_SQL,
  ANCESTORS_SQL,
  CHILDREN_SQL,
  LOCK_ORG_TREE_SQL,
  LOCK_POSITION_SQL,
  NODE_BY_ID_SQL,
  UNPLACED_SQL,
} from './org.sql';
import { monthRange, secondmentPeriod } from './month-range';
import { ORG_SECONDMENTS_SQL } from './org-secondments.sql';
import { TASK_STATUS_ACCEPTED } from './org.sql';
import { DIRECTOR_TITLE, positionKey } from './position-resolver';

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
 * Узел — должность в подразделении, человек лишь занимает её, и не больше
 * одного на место. Поэтому здесь два разных вопроса: «кому подчиняется
 * должность» (это и есть структура, её меняет кадровик) и «кто на должности
 * стоит» (это карточка сотрудника, и меняется она там — `AccountsService` сам
 * сажает карточку на место).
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

  async secondments(
    month: string | undefined,
    actor: AuthenticatedUser,
  ): Promise<OrgSecondment[]> {
    const { first, last } = secondmentPeriod(month);
    const range = month === undefined ? null : monthRange(month);
    const withMetrics =
      range !== null &&
      (actor.isSuperuser || actor.permissions.includes('org.view'));
    return this.positions.query<OrgSecondment[]>(ORG_SECONDMENTS_SQL, [
      first,
      last,
      canSeeRole(actor),
      range?.start ?? null,
      range?.end ?? null,
      withMetrics,
      TASK_STATUS_ACCEPTED,
    ]);
  }

  /**
   * Всё дерево разом — плоским списком, собирает его клиент.
   *
   * Плоским, а не вложенным: должности в JSON с вложенностью весят столько же,
   * но клиенту всё равно нужна карта «id → узел», чтобы раскрывать ветки и
   * строить хлебные крошки. Отдать дерево значило бы заставить его развернуть
   * вложенность обратно в карту.
   */
  tree(withRole: boolean): Promise<OrgNode[]> {
    return this.query(ALL_NODES_SQL, [todayIsoInAppZone(), withRole]);
  }

  /** Подчинённые должности узла; без `parentId` — корни дерева. */
  children(
    parentId: number | undefined,
    withRole: boolean,
  ): Promise<OrgNode[]> {
    return this.query(CHILDREN_SQL, [
      todayIsoInAppZone(),
      withRole,
      parentId ?? null,
    ]);
  }

  /** Одна должность по идентификатору — ответ на смену вышестоящей и на создание. */
  async node(id: number, withRole: boolean): Promise<OrgNode> {
    const rows = await this.query(NODE_BY_ID_SQL, [
      todayIsoInAppZone(),
      withRole,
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
    // Проверка круга и запись — в одной транзакции под общим замком дерева
    // (`LOCK_ORG_TREE_SQL`). Порознь они ацикличности не держат: два
    // переподчинения, проверенные каждое по своей половине дерева, вместе
    // замыкают кольцо, и обе ветки пропадают с экрана — рекурсивные запросы
    // отбрасывают кольцевые строки по `NOT isCycle`.
    const position = await this.positions.manager.transaction(
      async (manager) => {
        await manager.query(LOCK_ORG_TREE_SQL);
        const current = await manager.findOne(OrgPosition, {
          where: { id: positionId },
          select: { id: true, title: true, pssiName: true, parentId: true },
        });
        if (!current) {
          throw new NotFoundException('Должность не найдена');
        }

        if (parentId !== null) {
          await this.assertCanHang(manager, positionId, parentId);
        }

        await manager.update(OrgPosition, { id: positionId }, { parentId });
        return current;
      },
    );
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
   * никого: под начальника, которого ещё не наняли, или второе место
   * специалиста рядом с занятым. Место персональное, поэтому одинаковых
   * названий в одном подразделении может быть сколько угодно — столько,
   * сколько людей на них планируется.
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

    const directorTaken = new ConflictException(
      'Должность «Директор» уже есть — она может быть только одна',
    );
    if (
      key.title === DIRECTOR_TITLE &&
      (await this.positions.exists({ where: { title: DIRECTOR_TITLE } }))
    ) {
      throw directorTaken;
    }

    // Проверка выше — ради понятного ответа; от гонки двух запросов держит
    // индекс `UQ_org_position_director`, и его отказ — тот же 409.
    const created = await this.positions
      .save(this.positions.create({ ...key, parentId }))
      .catch((error: unknown) => {
        if (key.title === DIRECTOR_TITLE && isUniqueViolation(error)) {
          throw directorTaken;
        }
        throw error;
      });
    this.logger.log(
      `Должность «${key.title}» (${key.pssiName}) заведена как #${created.id}` +
        ` под #${parentId ?? 'корень'}; завёл ${actor.username} (#${actor.id})`,
    );
    return this.node(created.id, canSeeRole(actor));
  }

  /**
   * Удаление должности — только вакантной и без подчинённых.
   *
   * Занятую удалять нельзя даже с `SET NULL`: человек молча выпал бы из дерева,
   * а кадровик узнал бы об этом из списка «без должности» спустя время.
   * С подчинёнными — тоже: ветка стала бы россыпью корней. Оба случая — 409:
   * это не ошибка запроса, а состояние, которое сначала надо разобрать.
   */
  async remove(positionId: number, actor: AuthenticatedUser): Promise<void> {
    // Проверки и удаление — в одной транзакции, должность на время взята под
    // замок (`LOCK_POSITION_SQL`). Порознь они пропускают ровно тот случай,
    // ради которого написаны: сотрудник, севший на место между проверкой и
    // удалением, молча слетел бы с него по `ON DELETE SET NULL`.
    const position = await this.positions.manager.transaction(
      async (manager) => {
        const [locked] = await manager.query<
          { id: number; title: string; pssiName: string }[]
        >(LOCK_POSITION_SQL, [positionId]);
        if (locked === undefined) {
          throw new NotFoundException('Должность не найдена');
        }
        // Включая выключенного: его карточка всё ещё ссылается на должность, и
        // после возвращения на работу человек должен оказаться на своём месте.
        const holders = await manager.count(Account, { where: { positionId } });
        if (holders > 0) {
          throw new ConflictException(
            'На должности стоит сотрудник — сначала переведите его',
          );
        }
        const children = await manager.count(OrgPosition, {
          where: { parentId: positionId },
        });
        if (children > 0) {
          throw new ConflictException(
            'У должности есть подчинённые должности — сначала переподчините их',
          );
        }

        await manager.delete(OrgPosition, { id: positionId });
        return locked;
      },
    );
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
   * Строго выше: сам себе человек не начальник, иначе «оповестить»
   * превратилось бы в «написать себе». Тот, кто в дереве не стоит, ни над
   * кем не стоит и ни под кем — обе стороны обязаны иметь должность.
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
    manager: EntityManager,
    positionId: number,
    parentId: number,
  ): Promise<void> {
    if (parentId === positionId) {
      throw new BadRequestException('Должность не может подчиняться сама себе');
    }
    const parent = await manager.findOne(OrgPosition, {
      where: { id: parentId },
      select: { id: true },
    });
    if (!parent) {
      throw new NotFoundException('Вышестоящая должность не найдена');
    }
    // Тем же соединением, что и замок: цепочка, прочитанная мимо транзакции,
    // о взятом замке ничего не знает.
    const rows = await manager.query<{ id: number }[]>(ANCESTORS_SQL, [
      parentId,
    ]);
    if (rows.map((row) => Number(row.id)).includes(positionId)) {
      throw new ConflictException(
        'Нельзя подчинить должность её же подчинённой — получился бы круг',
      );
    }
  }

  private query(sql: string, parameters: unknown[]): Promise<OrgNode[]> {
    return this.positions.query<OrgNode[]>(sql, parameters);
  }
}
