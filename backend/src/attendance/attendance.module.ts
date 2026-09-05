import { Logger, Module, OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Account } from '../accounts/entities/account.entity';
import { User } from '../users/entities/user.entity';
import { RolesModule } from '../roles/roles.module';
import { AccountsModule } from '../accounts/accounts.module';
import { PhotoStorage } from './photo-storage';
import { MailingsModule } from '../mailings/mailings.module';
import { SettingsModule } from '../settings/settings.module';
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
    TypeOrmModule.forFeature([Shift, ShiftSchedule, Account, User]),
    TelegramSenderModule,
    MailingsModule,
    // Отметка «утренний вопрос за этот день уже задан» живёт в `app_setting`.
    SettingsModule,
    // Резолв сотрудника по логину сайта. Цикла нет: TelegramModule → AttendanceModule,
    // а AccountsModule уходит в Instagram/Roles/Settings/Users и до Telegram не доходит.
    AccountsModule,
    // Признак «эта роль сдаёт КПД» живёт на роли. Цикла нет: RolesModule знает
    // только про свои таблицы и User.
    RolesModule,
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
    PhotoStorage,
  ],
  exports: [
    AttendanceService,
    AttendanceConfig,
    AttendanceFollowupService,
    ShiftScheduleService,
  ],
})
export class AttendanceModule implements OnModuleInit {
  private readonly logger = new Logger(AttendanceModule.name);

  constructor(
    private readonly config: AttendanceConfig,
    private readonly photos: PhotoStorage,
  ) {}

  async onModuleInit(): Promise<void> {
    this.config.logDisabledChecks();

    // Каталог создаётся при старте, а не при первой отметке: администратор
    // должен узнать о проблеме из лога, а не от сотрудника, который не смог
    // отметиться. Ошибка не роняет приложение — логин, задачи и предложения не
    // должны падать из-за одной фичи; отметка ответит 503, когда кадр не
    // запишется.
    try {
      await this.photos.ensureRoot();
    } catch (cause) {
      this.logger.error(
        `Каталог для кадров ${this.photos.root} недоступен — отметка прихода будет отвечать 503. Причина: ${String(cause)}`,
      );
    }
  }
}
