import {
  Body,
  Controller,
  Delete,
  FileTypeValidator,
  Get,
  HttpCode,
  HttpStatus,
  MaxFileSizeValidator,
  Param,
  ParseFilePipe,
  ParseIntPipe,
  Patch,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { MiniAppScope } from '../auth/decorators/miniapp-scope.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import {
  AccountsService,
  type AccountWithRole,
  type AccountWithAvatarFlag,
  type DirectoryEntry,
} from './accounts.service';
import { CreateAccountDto } from './dto/create-account.dto';
import { UpdateAccountDto } from './dto/update-account.dto';
import { UpdateAccountRoleDto } from './dto/update-account-role.dto';
import { UpdateMyProfileDto } from './dto/update-my-profile.dto';
import { Account } from './entities/account.entity';

// A multer file, typed locally to avoid depending on @types/multer.
interface UploadedImage {
  buffer: Buffer;
  mimetype: string;
  size: number;
}

const MAX_AVATAR_BYTES = 3 * 1024 * 1024;
const AVATAR_MIME = /^image\/(jpeg|png|webp|gif)$/;

// Reads are open to any authenticated user; every mutation is admin-only.
@Controller('accounts')
export class AccountsController {
  constructor(private readonly accountsService: AccountsService) {}

  @RequirePermission('accounts.manage')
  @Post()
  create(
    @Body() dto: CreateAccountDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<Account> {
    return this.accountsService.create(dto, actor);
  }

  /**
   * Полный список: имя, контакты, роль. Остальным — `directory` ниже.
   *
   * ПИН уходит только тому, у кого есть `accounts.manage`. Право `accounts.view`
   * для этого мало намеренно: ПИН — ключ входа, и увидеть чужой значит суметь
   * войти под ним, пока пароль у человека общий. Решает сервер, а не интерфейс:
   * спрятанное в разметке всё равно доехало бы в браузер, и одна ошибочная
   * галочка на странице ролей снова раздала бы ПИНы всей организации — так уже
   * было.
   */
  @RequirePermission('accounts.view')
  @Get()
  findAll(
    @CurrentUser() current: AuthenticatedUser,
  ): Promise<AccountWithRole[]> {
    const managesAccounts =
      current.isSuperuser || current.permissions.includes('accounts.manage');
    return this.accountsService.findAllWithRoles(managesAccounts);
  }

  /**
   * Справочник коллег для всех авторизованных: имя, фото, день рождения,
   * Instagram.
   *
   * Отдельный маршрут, а не форма ответа по правам вызывающего: маршрут,
   * меняющий форму в зависимости от того, кто спросил, — это место, где однажды
   * забудут ветку и отдадут лишнее. Здесь каждый маршрут отдаёт ровно одну
   * форму.
   *
   * ОБЯЗАН стоять выше `@Get(':id')` — иначе `ParseIntPipe` уронит запрос на
   * слове «directory», ровно как это уже оговорено для «me».
   */
  @Get('directory')
  directory(): Promise<DirectoryEntry[]> {
    return this.accountsService.directory();
  }

  // Self-service: the caller's own account (or null when their login has no
  // linked account). Any authenticated user. MUST stay above @Get(':id') — its
  // ParseIntPipe would otherwise 400 on the literal "me".
  @Get('me')
  getMyProfile(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AccountWithAvatarFlag | null> {
    return this.accountsService.getMyProfile(user.username);
  }

  // Self-service: a user edits their OWN safe personal fields. The account is
  // resolved from the JWT, never the request, so no one can edit another account.
  @Patch('me')
  updateMyProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateMyProfileDto,
  ): Promise<Account> {
    return this.accountsService.updateMyProfile(user.username, dto);
  }

  // Self-service: сотрудник ставит и снимает СВОЁ фото.
  //
  // Аккаунт резолвится из сессии, а не из адреса, поэтому чужой аватар этим
  // маршрутом не тронуть — как и в `PATCH me`. Права `accounts.manage` здесь не
  // нужны намеренно: своё лицо человек выбирает сам, а до сих пор за этим
  // приходилось идти к администратору.
  //
  // Оба маршрута обязаны стоять ВЫШЕ `:id/avatar`: ParseIntPipe там споткнулся
  // бы о литерал "me" и ответил 400.
  @Post('me/avatar')
  @UseInterceptors(FileInterceptor('file'))
  @HttpCode(HttpStatus.NO_CONTENT)
  async uploadMyAvatar(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: MAX_AVATAR_BYTES }),
          new FileTypeValidator({ fileType: AVATAR_MIME }),
        ],
      }),
    )
    file: UploadedImage,
  ): Promise<void> {
    await this.accountsService.setMyAvatar(
      user.username,
      file.buffer,
      file.mimetype,
    );
  }

  @Delete('me/avatar')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeMyAvatar(@CurrentUser() user: AuthenticatedUser): Promise<void> {
    await this.accountsService.removeMyAvatar(user.username);
  }

  // Карточка целиком — тем же, кому и список: здесь ПИН, телефон и Telegram.
  @RequirePermission('accounts.view')
  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number): Promise<Account> {
    return this.accountsService.findOne(id);
  }

  @RequirePermission('accounts.manage')
  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateAccountDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<Account> {
    return this.accountsService.update(id, dto, actor);
  }

  // Assigns a role to the person behind an account. Creates their login on first
  // promotion (they can then sign in with the shared default password).
  @RequirePermission('accounts.manage')
  @Patch(':id/role')
  setRole(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateAccountRoleDto,
    @CurrentUser() current: AuthenticatedUser,
  ): Promise<AccountWithRole> {
    return this.accountsService.setRole(id, dto.role, current.id);
  }

  // Avatar photo: an admin uploads/replaces or removes it; any authenticated
  // user can view it via GET (used by the avatar components).
  @RequirePermission('accounts.manage')
  @Post(':id/avatar')
  @UseInterceptors(FileInterceptor('file'))
  @HttpCode(HttpStatus.NO_CONTENT)
  async uploadAvatar(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: MAX_AVATAR_BYTES }),
          new FileTypeValidator({ fileType: AVATAR_MIME }),
        ],
      }),
    )
    file: UploadedImage,
  ): Promise<void> {
    await this.accountsService.setAvatar(id, file.buffer, file.mimetype);
  }

  @RequirePermission('accounts.manage')
  @Delete(':id/avatar')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeAvatar(@Param('id', ParseIntPipe) id: number): Promise<void> {
    await this.accountsService.removeAvatar(id);
  }

  // Аватары авторов сообщений показывает и Mini App.
  @MiniAppScope()
  @Get(':id/avatar')
  async avatar(
    @Param('id', ParseIntPipe) id: number,
    @Res() res: Response,
  ): Promise<void> {
    const avatar = await this.accountsService.getAvatar(id);
    if (!avatar) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', avatar.mime);
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.send(avatar.buffer);
  }

  @RequirePermission('accounts.manage')
  @Post(':id/subscription/refresh')
  @HttpCode(HttpStatus.OK)
  refreshSubscription(@Param('id', ParseIntPipe) id: number): Promise<Account> {
    return this.accountsService.refreshSubscription(id);
  }

  @RequirePermission('accounts.manage')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<void> {
    return this.accountsService.remove(id, actor);
  }
}
