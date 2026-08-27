import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccountsModule } from '../accounts/accounts.module';
import { InstagramModule } from '../instagram/instagram.module';
import { SettingsModule } from '../settings/settings.module';
import { MailingsModule } from '../mailings/mailings.module';
import { TelegramSenderModule } from '../telegram/telegram-sender.module';
import { MonitoredPost } from './entities/monitored-post.entity';
import { MonitoredPostSnapshot } from './entities/monitored-post-snapshot.entity';
import { MonitoringController } from './monitoring.controller';
import { MonitoringService } from './monitoring.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([MonitoredPost, MonitoredPostSnapshot]),
    InstagramModule,
    AccountsModule,
    SettingsModule,
    TelegramSenderModule,
    MailingsModule,
  ],
  controllers: [MonitoringController],
  providers: [MonitoringService],
  exports: [MonitoringService],
})
export class MonitoringModule {}
