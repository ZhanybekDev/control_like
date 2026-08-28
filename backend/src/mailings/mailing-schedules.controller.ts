import { Body, Controller, Delete, Get, Param, Put } from '@nestjs/common';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { SaveScheduleDto } from './dto/save-schedule.dto';
import {
  MailingSchedulesService,
  type ScheduleView,
} from './mailing-schedules.service';

// Отдельно от текстов писем: «что написано» и «когда уходит» — разные вопросы,
// и администратор меняет их по разным поводам.
@RequirePermission('mailings.view')
@Controller('mailings/schedules')
export class MailingSchedulesController {
  constructor(private readonly schedules: MailingSchedulesService) {}

  @Get()
  findAll(): ScheduleView[] {
    return this.schedules.list();
  }

  @RequirePermission('mailings.manage')
  @Put(':mailing')
  save(
    @Param('mailing') mailing: string,
    @Body() dto: SaveScheduleDto,
  ): Promise<ScheduleView> {
    return this.schedules.save(mailing, dto.sendAt);
  }

  @RequirePermission('mailings.manage')
  @Delete(':mailing')
  reset(@Param('mailing') mailing: string): Promise<ScheduleView> {
    return this.schedules.reset(mailing);
  }
}
