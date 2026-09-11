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
import { todayIsoInAppZone } from '../common/time.constants';
import type { OrgNode } from './dto/org-node.dto';
import {
  ALL_NODES_SQL,
  ANCESTORS_SQL,
  CHILDREN_SQL,
  NODE_BY_ID_SQL,
} from './org.sql';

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

@Injectable()
export class OrgService {
  private readonly logger = new Logger(OrgService.name);

  constructor(
    @InjectRepository(Account)
    private readonly accounts: Repository<Account>,
  ) {}

  /**
   * Всё дерево разом — плоским списком, собирает его клиент.
   *
   * Плоским, а не вложенным: сорок человек в JSON с вложенностью весят столько
   * же, но клиенту всё равно нужна карта «id → узел», чтобы раскрывать ветки и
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

  /** Прямые подчинённые узла; без `parentId` — корни дерева. */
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
   * Один узел по идентификатору — ответ на смену руководителя.
   *
   * Сам сотрудник отдаётся независимо от того, выключен он или нет: его
   * спрашивают по идентификатору, то есть уже зная, кто нужен. А подчинённые
   * считаются как в дереве по умолчанию — только действующие, иначе число на
   * кнопке разошлось бы с тем, что она разворачивает.
   */
  async node(id: number, withRole: boolean): Promise<OrgNode> {
    const rows = await this.query(NODE_BY_ID_SQL, [
      todayIsoInAppZone(),
      withRole,
      false,
      id,
    ]);
    if (rows.length === 0) {
      throw new NotFoundException('Сотрудник не найден');
    }
    return rows[0];
  }

  /**
   * Смена руководителя.
   *
   * Три отказа, и все три разные по смыслу, поэтому и коды разные: нет такого
   * сотрудника (404), сам себе руководитель (400), круг в иерархии (409).
   * Свести их к одному «нельзя» значило бы оставить кадровика гадать, что
   * именно он сделал не так.
   */
  async setManager(
    employeeId: number,
    managerId: number | null,
    actor: AuthenticatedUser,
  ): Promise<OrgNode> {
    const employee = await this.accounts.findOne({
      where: { id: employeeId },
      select: { id: true, fullName: true, managerId: true },
    });
    if (!employee) {
      throw new NotFoundException('Сотрудник не найден');
    }

    if (managerId !== null) {
      if (managerId === employeeId) {
        throw new BadRequestException(
          'Сотрудник не может быть руководителем сам себе',
        );
      }
      const manager = await this.accounts.findOne({
        where: { id: managerId },
        select: { id: true, fullName: true },
      });
      if (!manager) {
        throw new NotFoundException('Руководитель не найден');
      }
      // Круг ищется вверх от НАЗНАЧАЕМОГО руководителя: если по цепочке его
      // начальников встретится сам сотрудник, связь замкнёт кольцо, и дерево
      // перестанет быть деревом. Проверка обязана быть здесь, а не в интерфейсе:
      // тот же маршрут дёргают из бота и из скриптов.
      const ancestors = await this.ancestorsOf(managerId);
      if (ancestors.includes(employeeId)) {
        throw new ConflictException(
          'Нельзя назначить руководителем собственного подчинённого',
        );
      }
    }

    await this.accounts.update({ id: employeeId }, { managerId });
    // Кто кому сменил начальника — вопрос, который задают спустя недели.
    this.logger.log(
      `Руководитель сотрудника #${employeeId} (${employee.fullName ?? 'без имени'}): ` +
        `#${employee.managerId ?? 'нет'} → #${managerId ?? 'нет'}; ` +
        `сменил ${actor.username} (#${actor.id})`,
    );

    return this.node(employeeId, canSeeRole(actor));
  }

  /**
   * Цепочка вверх от узла, включая его самого.
   *
   * Один запрос на любую глубину. Порядок не гарантируется и не нужен: оба
   * вопроса к этой цепочке — «есть ли в ней такой-то».
   */
  async ancestorsOf(id: number): Promise<number[]> {
    const rows = await this.accounts.query<{ id: number }[]>(ANCESTORS_SQL, [
      id,
    ]);
    return rows.map((row) => row.id);
  }

  /**
   * Стоит ли `candidateId` выше `nodeId` по иерархии.
   *
   * Строго выше: сам себе предком человек не считается, иначе «оповестить»
   * превратилось бы в «написать самому себе».
   */
  async isAncestor(candidateId: number, nodeId: number): Promise<boolean> {
    if (candidateId === nodeId) return false;
    const chain = await this.ancestorsOf(nodeId);
    return chain.includes(candidateId);
  }

  private query(sql: string, parameters: unknown[]): Promise<OrgNode[]> {
    return this.accounts.query<OrgNode[]>(sql, parameters);
  }
}
