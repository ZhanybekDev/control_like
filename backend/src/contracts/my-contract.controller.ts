import { Controller, Get } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ContractsService, type ContractView } from './contracts.service';

/**
 * Собственный контракт сотрудника — отдельный контроллер, а не метод в
 * `ContractsController`.
 *
 * Там `@Roles('admin', 'hr')` стоит на классе, а `RolesGuard` читает метаданные
 * через `getAllAndOverride([handler, class])`: у метода своих нет, поэтому
 * применилось бы классовое правило и человек получил бы 403 на собственный срок.
 * Перечислить все роли явно тоже неверно — «доступно любому авторизованному» это
 * отсутствие ограничения, а не список, который придётся дополнять при каждой
 * новой роли.
 *
 * Логин берётся из токена, а не из параметра: чужой контракт отсюда получить
 * нечем.
 */
@Controller('contracts')
export class MyContractController {
  constructor(private readonly contracts: ContractsService) {}

  @Get('my')
  findMine(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ContractView | null> {
    return this.contracts.findMine(user.username);
  }
}
