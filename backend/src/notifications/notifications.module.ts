import { NotificationChannelService } from './notification-channel.service';
import { TelegramSenderModule } from '../telegram/telegram-sender.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RealtimeModule } from '../realtime/realtime.module';
import { Notification } from './notification.entity';
import { NotificationsConfig } from './notifications.config';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { PushController } from './push.controller';
import { PushSubscription } from './push-subscription.entity';
import { WebPushService } from './web-push.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Notification, PushSubscription]),
    RealtimeModule,
    TelegramSenderModule,
  ],
  controllers: [NotificationsController, PushController],
  providers: [
    NotificationsConfig,
    NotificationsService,
    WebPushService,
    NotificationChannelService,
  ],
  exports: [NotificationsService, WebPushService, NotificationChannelService],
})
export class NotificationsModule {}
