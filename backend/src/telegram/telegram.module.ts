import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { LikesModule } from '../likes/likes.module';
import { MonitoringModule } from '../monitoring/monitoring.module';
import { TelegramCommandsService } from './telegram-commands.service';
import { TelegramBotService } from './telegram-bot.service';

@Module({
  imports: [AccountsModule, LikesModule, MonitoringModule],
  providers: [TelegramCommandsService, TelegramBotService],
})
export class TelegramModule {}
