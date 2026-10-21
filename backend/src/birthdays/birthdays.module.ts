import { NotificationsModule } from '../notifications/notifications.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Account } from '../accounts/entities/account.entity';
import { SettingsModule } from '../settings/settings.module';
import { MailingsModule } from '../mailings/mailings.module';
import { BirthdayNotificationsService } from './birthday-notifications.service';

@Module({
  imports: [
    NotificationsModule,
    TypeOrmModule.forFeature([Account]),
    SettingsModule,
    MailingsModule,
  ],
  providers: [BirthdayNotificationsService],
  exports: [BirthdayNotificationsService],
})
export class BirthdaysModule {}
