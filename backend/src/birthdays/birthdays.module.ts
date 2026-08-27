import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Account } from '../accounts/entities/account.entity';
import { SettingsModule } from '../settings/settings.module';
import { MailingsModule } from '../mailings/mailings.module';
import { TelegramSenderModule } from '../telegram/telegram-sender.module';
import { BirthdayNotificationsService } from './birthday-notifications.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Account]),
    SettingsModule,
    TelegramSenderModule,
    MailingsModule,
  ],
  providers: [BirthdayNotificationsService],
  exports: [BirthdayNotificationsService],
})
export class BirthdaysModule {}
