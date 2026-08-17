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
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import {
  ContractNotificationsService,
  type NotifyOutcome,
} from './contract-notifications.service';
import { ContractsService, type ContractView } from './contracts.service';
import { CreateContractDto } from './dto/create-contract.dto';
import { TerminateContractDto } from './dto/terminate-contract.dto';
import { UpdateContractDto } from './dto/update-contract.dto';

/**
 * Реестр контрактов: кадровик и администратор.
 *
 * `@Roles` стоит на классе — значит закрыты ВСЕ маршруты этого контроллера.
 * Собственный контракт сотрудника поэтому живёт в отдельном `MyContractController`:
 * метод без своих метаданных унаследовал бы классовое правило, и человек получил
 * бы 403 на собственный срок.
 */
@UseGuards(RolesGuard)
@Roles('admin', 'hr')
@Controller('contracts')
export class ContractsController {
  constructor(
    private readonly contracts: ContractsService,
    private readonly notifications: ContractNotificationsService,
  ) {}

  @Get()
  findAll(): Promise<ContractView[]> {
    return this.contracts.findAll();
  }

  /**
   * Ручной прогон рассылки. Дневную отметку не смотрит — повторяем намеренно, а
   * от второго сообщения одному человеку защищает `lastNotifiedDaysLeft`.
   *
   * Исход разобран на варианты, а не сведён к нулям: «никого не нужно
   * предупреждать» и «бот не настроен» — разные новости для администратора.
   */
  @Roles('admin')
  @Post('notify')
  @HttpCode(HttpStatus.OK)
  notify(): Promise<NotifyOutcome> {
    return this.notifications.notifyForToday(new Date());
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateContractDto,
  ): Promise<ContractView> {
    return this.contracts.create(dto, user.id);
  }

  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateContractDto,
  ): Promise<ContractView> {
    return this.contracts.update(id, dto);
  }

  @Post(':id/terminate')
  terminate(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: TerminateContractDto,
  ): Promise<ContractView> {
    return this.contracts.terminate(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.contracts.remove(id);
  }
}
