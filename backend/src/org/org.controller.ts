import {
  Body,
  Controller,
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
import type { NudgeResponse } from './dto/nudge-response.dto';
import { OrgChildrenQuery, OrgTreeQuery } from './dto/org-children.query';
import { OrgMetricsQuery, type OrgNodeMetrics } from './dto/org-metrics.query';
import type { OrgNode } from './dto/org-node.dto';
import { SetManagerDto } from './dto/set-manager.dto';
import { OrgMetricsService } from './org-metrics.service';
import { OrgNudgeService } from './org-nudge.service';
import { OrgService, canSeeRole } from './org.service';

/**
 * Оргструктура: кто кому подчиняется.
 *
 * Само дерево — имена, фото, должности, подразделения — открыто любому
 * авторизованному: по нему в организации ориентируются, и прятать его не от
 * кого. Всё, что сверх этого, закрыто поимённо:
 *   `org.view`   — метрики задач по отделам,
 *   `org.manage` — смена руководителя,
 *   `org.notify` — личное сообщение руководителю в Telegram.
 *
 * Порядок маршрутов важен: `@Get(':id')` здесь нет вовсе, и заводить его нельзя
 * — он проглотил бы `children` и `metrics`. Узел по идентификатору отдаётся
 * ответом на смену руководителя, отдельного маршрута ему не нужно.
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
  tree(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: OrgTreeQuery,
  ): Promise<OrgNode[]> {
    return this.org.tree(query.includeInactive ?? false, canSeeRole(actor));
  }

  /** Прямые подчинённые узла; без `parentId` — корни дерева. */
  @Get('children')
  children(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: OrgChildrenQuery,
  ): Promise<OrgNode[]> {
    return this.org.children(
      query.parentId,
      query.includeInactive ?? false,
      canSeeRole(actor),
    );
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
    return this.metrics.forNodes(query.nodeIds, query.month);
  }

  /** Сменить руководителя сотрудника. `managerId: null` делает его корнем. */
  @RequirePermission('org.manage')
  @Patch(':id/manager')
  setManager(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SetManagerDto,
  ): Promise<OrgNode> {
    return this.org.setManager(id, dto.managerId, actor);
  }

  /** Написать руководителю в Telegram про задачи его направления. */
  @RequirePermission('org.notify')
  @Post(':id/nudge')
  @HttpCode(HttpStatus.OK)
  nudge(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<NudgeResponse> {
    return this.nudges.nudge(id, actor);
  }
}
