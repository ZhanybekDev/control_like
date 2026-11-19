import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import {
  AddOrgUnitMembersDto,
  CreateOrgUnitDto,
  UpdateOrgUnitDto,
} from './dto/org-unit.dto';
import {
  OrgUnitsService,
  type OrgCandidate,
  type OrgPersonCard,
  type OrgUnitPerson,
  type OrgUnitView,
  type TerritorialUnit,
} from './org-units.service';

/**
 * Оргструктура из блоков-подразделений.
 *
 * Чтение — любому авторизованному: это справочник «кто кому подчиняется» и
 * кто где сидит (имена, фото, должности; телефон и Telegram сюда не
 * попадают). Карточка человека (`people/:accountId`) — тоже без права: в ней
 * то, что коллегам уже открыто справочником и самой оргструктурой, — должность,
 * подразделение, блоки, дата рождения, Instagram (если сотрудник его не
 * скрыл) и место командировки на сегодня, без сроков. Полная карточка с
 * контактами — `GET /accounts/:id` под `accounts.view`.
 *
 * Схема блоков — справочник, её правит `configuration.manage`; кто в каком
 * блоке — свойство карточки, это `accounts.manage`.
 */
@Controller('org')
export class OrgController {
  constructor(private readonly units: OrgUnitsService) {}

  @Get('units')
  list(): Promise<OrgUnitView[]> {
    return this.units.list();
  }

  @Get('territorial')
  territorial(): Promise<TerritorialUnit[]> {
    return this.units.territorial();
  }

  @Get('units/:id/people')
  people(@Param('id', ParseIntPipe) id: number): Promise<OrgUnitPerson[]> {
    return this.units.people(id);
  }

  @Get('subdivisions/:id/people')
  subdivisionPeople(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<OrgUnitPerson[]> {
    return this.units.subdivisionPeople(id);
  }

  @Get('people/:accountId')
  personCard(
    @Param('accountId', ParseIntPipe) accountId: number,
  ): Promise<OrgPersonCard> {
    return this.units.personCard(accountId);
  }

  @RequirePermission('accounts.manage')
  @Get('candidates')
  candidates(): Promise<OrgCandidate[]> {
    return this.units.candidates();
  }

  @RequirePermission('configuration.manage')
  @Post('units')
  create(
    @Body() dto: CreateOrgUnitDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<OrgUnitView[]> {
    return this.units.create(dto, actor);
  }

  @RequirePermission('configuration.manage')
  @Patch('units/:id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateOrgUnitDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<OrgUnitView[]> {
    return this.units.update(id, dto, actor);
  }

  @RequirePermission('configuration.manage')
  @Delete('units/:id')
  remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<OrgUnitView[]> {
    return this.units.remove(id, actor);
  }

  @RequirePermission('accounts.manage')
  @Post('units/:id/members')
  @HttpCode(204)
  addMembers(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AddOrgUnitMembersDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<void> {
    return this.units.addMembers(id, dto, actor);
  }

  @RequirePermission('accounts.manage')
  @Delete('units/:id/members/:accountId')
  @HttpCode(204)
  removeMember(
    @Param('id', ParseIntPipe) id: number,
    @Param('accountId', ParseIntPipe) accountId: number,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<void> {
    return this.units.removeMember(id, accountId, actor);
  }
}
