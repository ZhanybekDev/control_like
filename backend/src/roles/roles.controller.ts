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
  Put,
} from '@nestjs/common';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { MAILINGS, PERMISSION_SECTIONS } from '../auth/permissions';
import type { Mailing, PermissionSection } from '../auth/permissions';

/** Рассылка в каталоге для интерфейса: без правил создания роли. */
type MailingView = Pick<Mailing, 'code' | 'name' | 'hint'>;
import { CreateRoleDto } from './dto/create-role.dto';
import { SetRolePermissionsDto } from './dto/set-role-permissions.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { RoleView, RolesService } from './roles.service';

@Controller('roles')
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  // Каталог разделов и операций для матрицы в интерфейсе. Под `roles.view`, а не
  // публичный: это карта того, что вообще есть в системе.
  @RequirePermission('roles.view')
  @Get('permissions')
  catalog(): {
    sections: readonly PermissionSection[];
    mailings: readonly MailingView[];
  } {
    // Форма ответа — объект, а не массив секций: рядом с правами теперь
    // едут подписки на рассылки, и они не секция и не операция.
    //
    // `defaultForNewRoles` наружу не едет: это правило создания роли, а не то,
    // что администратор видит в матрице. Поле, которое интерфейс получает и не
    // показывает, живёт ровно до первой ошибки в значении — заметить её будет
    // негде.
    return {
      sections: PERMISSION_SECTIONS,
      mailings: MAILINGS.map(({ code, name, hint }) => ({ code, name, hint })),
    };
  }

  @RequirePermission('roles.view')
  @Get()
  findAll(): Promise<RoleView[]> {
    return this.roles.findAll();
  }

  @RequirePermission('roles.manage')
  @Post()
  create(@Body() dto: CreateRoleDto): Promise<RoleView> {
    return this.roles.create(dto);
  }

  @RequirePermission('roles.manage')
  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateRoleDto,
  ): Promise<RoleView> {
    return this.roles.update(id, dto);
  }

  // PUT, а не PATCH: приходит полный набор прав роли, и он заменяет прежний
  // целиком.
  @RequirePermission('roles.manage')
  @Put(':id/permissions')
  setPermissions(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SetRolePermissionsDto,
  ): Promise<RoleView> {
    return this.roles.setPermissions(id, dto);
  }

  @RequirePermission('roles.manage')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.roles.remove(id);
  }
}
