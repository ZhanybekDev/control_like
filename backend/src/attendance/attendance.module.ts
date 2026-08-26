import { Module, OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Account } from '../accounts/entities/account.entity';
import { AccountsModule } from '../accounts/accounts.module';
import { TelegramSenderModule } from '../telegram/telegram-sender.module';
import { ActivityService } from './activity.service';
import { AttendanceAdminController } from './attendance-admin.controller';
import { AttendanceConfig } from './attendance.config';
import { AttendanceController } from './attendance.controller';
import { MyAttendanceController } from './my-attendance.controller';
import { AttendanceFollowupService } from './attendance-followup.service';
import { AttendanceScheduleService } from './attendance-schedule.service';
import { AttendanceService } from './attendance.service';
import { Shift } from './entities/shift.entity';
import { ShiftSchedule } from './entities/shift-schedule.entity';
import { ShiftScheduleService } from './shift-schedule.service';
import { InitDataGuard } from './init-data.guard';

// TelegramSenderModule — лист без зависимостей от поллящего TelegramModule, поэтому
// импорт здесь не создаёт цикла: TelegramModule сам импортирует этот модуль ради
// догоняющего отчёта.
@Module({
  imports: [
    TypeOrmModule.forFeature([Shift, ShiftSchedule, Account]),
    TelegramSenderModule,
    // Резолв сотрудника по логину сайта. Цикла нет: TelegramModule → AttendanceModule,
    // а AccountsModule уходит в Instagram/Roles/Settings/Users и до Telegram не доходит.
    AccountsModule,
  ],
  controllers: [
    AttendanceController,
    MyAttendanceController,
    AttendanceAdminController,
  ],
  providers: [
    AttendanceService,
    ActivityService,
    AttendanceConfig,
    AttendanceFollowupService,
    AttendanceScheduleService,
    ShiftScheduleService,
    InitDataGuard,
  ],
  exports: [
    AttendanceService,
    AttendanceConfig,
    AttendanceFollowupService,
    ShiftScheduleService,
  ],
})
export class AttendanceModule implements OnModuleInit {
  constructor(private readonly config: AttendanceConfig) {}

  onModuleInit(): void {
    this.config.logDisabledChecks();
  }
}
