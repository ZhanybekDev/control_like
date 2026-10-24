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
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { MiniAppScope } from '../auth/decorators/miniapp-scope.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { CabinetsService } from './cabinets.service';
import {
  CabinetResponse,
  CreateCabinetDto,
  UpdateCabinetDto,
} from './dto/cabinet.dto';

// Список открыт любому сотруднику: кабинеты — это адреса переписки, их видит
// каждый, кто пишет. Меняет справочник тот же, кто ведёт остальные
// справочники, — право «Конфигурация: управление».
@Controller('cabinets')
export class CabinetsController {
  constructor(private readonly cabinets: CabinetsService) {}

  @Get()
  @MiniAppScope()
  list(): Promise<CabinetResponse[]> {
    return this.cabinets.list();
  }

  @Get('audit')
  @RequirePermission('configuration.manage')
  audit(
    @Query('beforeId', new ParseIntPipe({ optional: true })) beforeId?: number,
  ): Promise<unknown[]> {
    return this.cabinets.audit(
      beforeId === undefined ? undefined : String(beforeId),
    );
  }

  @Post()
  @RequirePermission('configuration.manage')
  create(
    @Body() dto: CreateCabinetDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<CabinetResponse> {
    return this.cabinets.create(dto, actor);
  }

  @Patch(':id')
  @RequirePermission('configuration.manage')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCabinetDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<CabinetResponse> {
    return this.cabinets.update(id, dto, actor);
  }

  @Delete(':id')
  @RequirePermission('configuration.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<void> {
    return this.cabinets.remove(id, actor);
  }
}
