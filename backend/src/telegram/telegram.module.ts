import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { FundModule } from '../fund/fund.module';
import { LikesModule } from '../likes/likes.module';
import { MonitoringModule } from '../monitoring/monitoring.module';
import { SubmissionsModule } from '../submissions/submissions.module';
import { TelegramCommandsService } from './telegram-commands.service';
import { TelegramBotService } from './telegram-bot.service';

@Module({
  imports: [
    AccountsModule,
    FundModule,
    LikesModule,
    MonitoringModule,
    SubmissionsModule,
  ],
  providers: [TelegramCommandsService, TelegramBotService],
})
export class TelegramModule {}
