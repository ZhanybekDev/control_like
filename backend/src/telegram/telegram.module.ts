import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { KpdModule } from '../kpd/kpd.module';
import { FundModule } from '../fund/fund.module';
import { MiniAppModule } from '../miniapp/miniapp.module';
import { MonitoringModule } from '../monitoring/monitoring.module';
import { SubmissionsModule } from '../submissions/submissions.module';
import { UsersModule } from '../users/users.module';
import { TelegramCommandsService } from './telegram-commands.service';
import { TelegramBotService } from './telegram-bot.service';
import { TelegramController } from './telegram.controller';

@Module({
  imports: [
    AccountsModule,
    KpdModule,
    FundModule,
    // Кнопка меню «Открыть», /day и /chat ведут в Mini App.
    MiniAppModule,
    MonitoringModule,
    SubmissionsModule,
    // Смена пароля командой `/newpassword` — доменная логика паролей живёт в
    // UsersModule, бот только принимает сообщение и убирает его из чата.
    UsersModule,
  ],
  controllers: [TelegramController],
  providers: [TelegramCommandsService, TelegramBotService],
})
export class TelegramModule {}
