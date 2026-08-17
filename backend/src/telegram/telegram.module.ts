import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { AttendanceModule } from '../attendance/attendance.module';
import { FundModule } from '../fund/fund.module';
import { LikesModule } from '../likes/likes.module';
import { MonitoringModule } from '../monitoring/monitoring.module';
import { SubmissionsModule } from '../submissions/submissions.module';
import { TelegramCommandsService } from './telegram-commands.service';
import { TelegramBotService } from './telegram-bot.service';
import { TelegramController } from './telegram.controller';

@Module({
  imports: [
    AccountsModule,
    AttendanceModule,
    FundModule,
    LikesModule,
    MonitoringModule,
    SubmissionsModule,
  ],
  controllers: [TelegramController],
  providers: [TelegramCommandsService, TelegramBotService],
})
export class TelegramModule {}
