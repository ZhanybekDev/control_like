import { NotificationsModule } from '../notifications/notifications.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccountsModule } from '../accounts/accounts.module';
import { InstagramModule } from '../instagram/instagram.module';
import { InstagramGraphModule } from '../instagram-graph/instagram-graph.module';
import { MailingsModule } from '../mailings/mailings.module';
import { MonitoredPost } from './entities/monitored-post.entity';
import { MonitoringController } from './monitoring.controller';
import { MonitoringGraphScheduler } from './monitoring-graph.scheduler';
import { MonitoringGraphService } from './monitoring-graph.service';
import { MonitoringService } from './monitoring.service';

@Module({
  imports: [
    NotificationsModule,
    TypeOrmModule.forFeature([MonitoredPost]),
    InstagramModule,
    InstagramGraphModule,
    AccountsModule,
    MailingsModule,
  ],
  controllers: [MonitoringController],
  providers: [
    MonitoringService,
    MonitoringGraphService,
    MonitoringGraphScheduler,
  ],
  exports: [MonitoringService],
})
export class MonitoringModule {}
