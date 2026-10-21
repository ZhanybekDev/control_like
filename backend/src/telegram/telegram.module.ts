import { NotificationsModule } from '../notifications/notifications.module';
import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { KpdModule } from '../kpd/kpd.module';
import { FundModule } from '../fund/fund.module';
import { LikesModule } from '../likes/likes.module';
import { MailingsModule } from '../mailings/mailings.module';
import { MiniAppModule } from '../miniapp/miniapp.module';
import { MonitoringModule } from '../monitoring/monitoring.module';
import { SubmissionsModule } from '../submissions/submissions.module';
import { UsersModule } from '../users/users.module';
import { TelegramCommandsService } from './telegram-commands.service';
import { TelegramBotService } from './telegram-bot.service';
import { TelegramController } from './telegram.controller';

@Module({
  imports: [
    NotificationsModule,
    AccountsModule,
    KpdModule,
    FundModule,
    LikesModule,
    // Тексты напоминаний о посте живут здесь же, где и остальные шаблоны:
    // команда бота `/notify` и кнопка в мониторинге обязаны слать одно и то же.
    // Обратного импорта нет и быть не может — `MailingsModule` про бота не знает.
    MailingsModule,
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
