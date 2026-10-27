import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { ChangePasswordDto } from './dto/change-password.dto';
import { AdminChangePasswordDto } from './dto/admin-change-password.dto';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserRoleDto } from './dto/update-user-role.dto';
import { User, UserRole } from './entities/user.entity';
import { RolesService } from '../roles/roles.service';
import { UsersService } from './users.service';

// Public-facing user shape — deliberately omits passwordHash, which stays in the
// entity in memory right after create().
interface UserProfile {
  id: number;
  username: string;
  role: UserRole;
  // Человеческое название роли и признак полного доступа: интерфейсу нужно
  // показать «Кадровик», а не `hr`, и он не должен знать, какие коды бывают.
  roleName: string;
  isSuperuser: boolean;
  createdAt: Date;
}

// What the task board is allowed to learn about other people: enough to render
// a dropdown (id, login, and the display name), nothing more.
interface AssignableUser {
  id: number;
  username: string;
  fullName: string | null;
}

async function toProfile(
  user: User,
  roles: RolesService,
): Promise<UserProfile> {
  const access = await roles.accessFor(user.role);
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    roleName: access.name,
    isSuperuser: access.isSuperuser,
    createdAt: user.createdAt,
  };
}

@Controller('users')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly roles: RolesService,
  ) {}

  // The caller's own profile — available to any authenticated user.
  @Get('me')
  async me(@CurrentUser() current: AuthenticatedUser): Promise<UserProfile> {
    const user = await this.users.findById(current.id);
    if (!user) {
      throw new NotFoundException('Пользователь не найден');
    }
    return toProfile(user, this.roles);
  }

  // Candidates for giving or receiving a task. No @Roles → any authenticated
  // user, which the assignee dropdown needs; the full admin listing above stays
  // restricted. Only id and username are exposed.
  @Get('assignable')
  findAssignable(): Promise<AssignableUser[]> {
    return this.users.findAssignable();
  }

  // Any authenticated user sets their own password (used by the forced
  // first-login change). No @Roles → not admin-restricted.
  @Post('me/password')
  @HttpCode(HttpStatus.NO_CONTENT)
  async changePassword(
    @CurrentUser() current: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
  ): Promise<void> {
    await this.users.changeOwnPassword(
      current.id,
      dto.currentPassword,
      dto.newPassword,
    );
  }

  @RequirePermission('accounts.manage')
  @Post('account/:id/password')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  revealAccountPassword(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<{ password: string | null }> {
    return this.users.revealAccountPassword(id);
  }

  @RequirePermission('accounts.manage')
  @Patch('account/:id/password')
  @HttpCode(HttpStatus.NO_CONTENT)
  async changeAccountPassword(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AdminChangePasswordDto,
  ): Promise<void> {
    await this.users.changeAccountPassword(id, dto.newPassword);
  }

  @RequirePermission('accounts.view')
  @Get()
  async findAll(): Promise<UserProfile[]> {
    const users = await this.users.findAll();
    return Promise.all(users.map((user) => toProfile(user, this.roles)));
  }

  @RequirePermission('accounts.manage')
  @Post()
  async create(@Body() dto: CreateUserDto): Promise<UserProfile> {
    const user = await this.users.create(dto);
    return toProfile(user, this.roles);
  }

  @RequirePermission('accounts.manage')
  @Patch(':id/role')
  async updateRole(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateUserRoleDto,
    @CurrentUser() current: AuthenticatedUser,
  ): Promise<UserProfile> {
    // Blocking self-role changes stops an admin from demoting themselves and
    // locking everyone out (mirrors the self-delete guard).
    if (id === current.id) {
      throw new BadRequestException('Нельзя изменить свою роль');
    }
    const user = await this.users.changeRole(id, dto.role);
    return toProfile(user, this.roles);
  }

  @RequirePermission('accounts.manage')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() current: AuthenticatedUser,
  ): Promise<void> {
    // Blocking self-deletion guarantees at least one admin always remains
    // (an admin can't be logged in and delete themselves), so no lockout.
    if (id === current.id) {
      throw new BadRequestException('Нельзя удалить свою учётную запись');
    }
    await this.users.remove(id);
  }
}
