import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { CreatePositionDto } from './dto/create-position.dto';
import type { NudgeResponse } from './dto/nudge-response.dto';
import { OrgChildrenQuery } from './dto/org-children.query';
import { OrgMetricsQuery, type OrgNodeMetrics } from './dto/org-metrics.query';
import type { OrgNode, OrgUnplaced, OrgSecondment } from './dto/org-node.dto';
import { OrgSecondmentsQuery } from './dto/org-secondments.query';
import { SetParentDto } from './dto/set-parent.dto';
import { OrgMetricsService } from './org-metrics.service';
import { OrgNudgeService } from './org-nudge.service';
import { OrgService, canSeeRole } from './org.service';

/**
 * Оргструктура: какая должность какой подчиняется и кто на них стоит.
 *
 * Само дерево — должности, имена, фото — открыто любому авторизованному: по
 * нему в организации ориентируются, и прятать его не от кого. Всё, что сверх
 * этого, закрыто поимённо:
 *   `org.view`   — метрики задач по отделам,
 *   `org.manage` — должности: завести, подвесить, удалить; список «без должности»,
 *   `org.notify` — личное сообщение руководителю в Telegram.
 *
 * Порядок маршрутов важен: `@Get(':id')` здесь нет вовсе, и заводить его нельзя
 * — он проглотил бы `children`, `metrics` и `unplaced`. Узел по идентификатору
 * отдаётся ответом на смену вышестоящей должности и на создание, отдельного
 * маршрута ему не нужно.
 */
@Controller('org')
export class OrgController {
  constructor(
    private readonly org: OrgService,
    private readonly metrics: OrgMetricsService,
    private readonly nudges: OrgNudgeService,
  ) {}

  /** Всё дерево разом — для онбординга: людей десятки, и лениться тут не на чем. */
  @Get('tree')
  tree(@CurrentUser() actor: AuthenticatedUser): Promise<OrgNode[]> {
    return this.org.tree(canSeeRole(actor));
  }

  @Get('secondments')
  secondments(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: OrgSecondmentsQuery,
  ): Promise<OrgSecondment[]> {
    return this.org.secondments(query.month, actor);
  }

  /** Подчинённые должности узла; без `parentId` — корни дерева. */
  @Get('children')
  children(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: OrgChildrenQuery,
  ): Promise<OrgNode[]> {
    return this.org.children(query.parentId, canSeeRole(actor));
  }

  /**
   * Метрики задач по узлам за месяц.
   *
   * Отдельный маршрут, а не поле в узле: форма ответа не должна зависеть от
   * прав спросившего — это место, где однажды забудут ветку и отдадут лишнее.
   */
  @RequirePermission('org.view')
  @Get('metrics')
  metricsFor(@Query() query: OrgMetricsQuery): Promise<OrgNodeMetrics[]> {
    return this.metrics.forNodes(
      query.nodeIds,
      query.month,
      query.includeSecondments === 'true',
    );
  }

  /**
   * Сотрудники, которых в дереве нет: должность в карточке не проставлена.
   * Кадровику — чтобы дерево не выглядело полным, когда это не так.
   */
  @RequirePermission('org.manage')
  @Get('unplaced')
  unplaced(): Promise<OrgUnplaced[]> {
    return this.org.unplaced();
  }

  /** Завести вакантную должность — ради структуры, занятые появляются сами. */
  @RequirePermission('org.manage')
  @Post('positions')
  create(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreatePositionDto,
  ): Promise<OrgNode> {
    return this.org.create(dto, actor);
  }

  /** Сменить вышестоящую должность. `parentId: null` делает её корнем. */
  @RequirePermission('org.manage')
  @Patch('positions/:id/parent')
  setParent(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SetParentDto,
  ): Promise<OrgNode> {
    return this.org.setParent(id, dto.parentId, actor);
  }

  /** Удалить пустую должность без подчинённых. */
  @RequirePermission('org.manage')
  @Delete('positions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    return this.org.remove(id, actor);
  }

  /**
   * Написать руководителю в Telegram про задачи его направления.
   *
   * Адресат — человек, а не должность: сообщение уходит в личный чат, а
   * вакантной должности писать некому.
   */
  @RequirePermission('org.notify')
  @Post('holders/:accountId/nudge')
  @HttpCode(HttpStatus.OK)
  nudge(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('accountId', ParseIntPipe) accountId: number,
  ): Promise<NudgeResponse> {
    return this.nudges.nudge(accountId, actor);
  }
}
