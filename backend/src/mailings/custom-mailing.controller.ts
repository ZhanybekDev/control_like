import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Put,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  CustomMailingService,
  type CustomMailingView,
} from './custom-mailing.service';
import { SaveMailingDto } from './dto/save-mailing.dto';

// Свои рассылки: смотреть — `mailings.view`, всё остальное — `mailings.manage`.
// Отправка веером по организации и правка текста — одно право: писать письма
// сотрудникам и решать, кому они уйдут, это одна работа одного человека.
@RequirePermission('mailings.view')
@Controller('mailings/custom')
export class CustomMailingController {
  constructor(private readonly mailings: CustomMailingService) {}

  @Get()
  findAll(): Promise<CustomMailingView[]> {
    return this.mailings.findAll();
  }

  @RequirePermission('mailings.manage')
  @Post()
  create(
    @Body() dto: SaveMailingDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CustomMailingView> {
    return this.mailings.create(toInput(dto), user.id);
  }

  @RequirePermission('mailings.manage')
  @Put(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SaveMailingDto,
  ): Promise<CustomMailingView> {
    return this.mailings.update(id, toInput(dto));
  }

  @RequirePermission('mailings.manage')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.mailings.remove(id);
  }

  @RequirePermission('mailings.manage')
  @Post(':id/send')
  send(@Param('id', ParseIntPipe) id: number): Promise<CustomMailingView> {
    return this.mailings.sendNow(id);
  }

  @RequirePermission('mailings.manage')
  @Post(':id/cancel')
  cancel(@Param('id', ParseIntPipe) id: number): Promise<CustomMailingView> {
    return this.mailings.cancel(id);
  }
}

const toInput = (dto: SaveMailingDto) => ({
  title: dto.title,
  body: dto.body,
  audienceKind: dto.audienceKind,
  roleCodes: dto.roleCodes,
  subdivisions: dto.subdivisions,
  scheduledDate: dto.scheduledDate ?? null,
  scheduledTime: dto.scheduledTime ?? null,
});
