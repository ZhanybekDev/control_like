import { Module, OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Account } from '../accounts/entities/account.entity';
import { User } from '../users/entities/user.entity';
import { RolesModule } from '../roles/roles.module';
import { AccountsModule } from '../accounts/accounts.module';
import { MailingsModule } from '../mailings/mailings.module';
import { SettingsModule } from '../settings/settings.module';
import { TelegramSenderModule } from '../telegram/telegram-sender.module';
import { DailyReport } from './entities/daily-report.entity';
import { KpdActivityService } from './kpd-activity.service';
import { KpdAdminController } from './kpd-admin.controller';
import { KpdConfig } from './kpd.config';
import { KpdController } from './kpd.controller';
import { MyKpdController } from './my-kpd.controller';
import { KpdFollowupService } from './kpd-followup.service';
import { KpdReceiptService } from './kpd-receipt.service';
import { KpdScheduleService } from './kpd-schedule.service';
import { KpdService } from './kpd.service';
import { InitDataGuard } from './init-data.guard';

// TelegramSenderModule — лист без зависимостей от поллящего TelegramModule, поэтому
// импорт здесь не создаёт цикла: TelegramModule сам импортирует этот модуль ради
// приёма КПД сообщением.
@Module({
  imports: [
    TypeOrmModule.forFeature([DailyReport, Account, User]),
    TelegramSenderModule,
    MailingsModule,
    // Отметка «напоминание за этот день уже отправлено» живёт в `app_setting`.
    SettingsModule,
    // Резолв сотрудника по логину сайта. Цикла нет: TelegramModule → KpdModule,
    // а AccountsModule уходит в Instagram/Roles/Settings/Users и до Telegram не доходит.
    AccountsModule,
    // Признак «эта роль сдаёт КПД» живёт на роли. Цикла нет: RolesModule знает
    // только про свои таблицы и User.
    RolesModule,
  ],
  controllers: [KpdController, MyKpdController, KpdAdminController],
  providers: [
    KpdService,
    KpdActivityService,
    KpdConfig,
    KpdFollowupService,
    KpdReceiptService,
    KpdScheduleService,
    InitDataGuard,
  ],
  exports: [KpdService, KpdConfig, KpdFollowupService],
})
export class KpdModule implements OnModuleInit {
  constructor(private readonly config: KpdConfig) {}

  onModuleInit(): void {
    this.config.logDisabledChecks();
  }
}
