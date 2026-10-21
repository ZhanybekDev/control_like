import { NotificationsModule } from '../notifications/notifications.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Account } from '../accounts/entities/account.entity';
import { CustomMailingController } from './custom-mailing.controller';
import { CustomMailingScheduler } from './custom-mailing.scheduler';
import { CustomMailingService } from './custom-mailing.service';
import { CustomMailing } from './entities/custom-mailing.entity';
import { MailingSchedule } from './entities/mailing-schedule.entity';
import { MailingTemplate } from './entities/mailing-template.entity';
import { MailingSchedulesController } from './mailing-schedules.controller';
import { MailingsOverviewController } from './mailings-overview.controller';
import { MailingsOverviewService } from './mailings-overview.service';
import { MailingSchedulesService } from './mailing-schedules.service';
import { MailingTemplatesController } from './mailing-templates.controller';
import { MailingTemplatesService } from './mailing-templates.service';
import { MailingRecipientsService } from './mailing-recipients.service';

/**
 * Рассылки: кому они уходят (`MailingRecipientsService`) и свои — что в них
 * написано и когда они уйдут.
 *
 * Из телеграм-части импортируется только `NotificationsModule` — лист без
 * зависимостей. `TelegramModule` с поллящим ботом сюда тянуть нельзя: он сам
 * зависит от прикладных модулей, и получился бы цикл.
 */
@Module({
  imports: [
    NotificationsModule,
    TypeOrmModule.forFeature([
      Account,
      CustomMailing,
      MailingTemplate,
      MailingSchedule,
    ]),
  ],
  controllers: [
    CustomMailingController,
    MailingTemplatesController,
    MailingSchedulesController,
    MailingsOverviewController,
  ],
  providers: [
    MailingRecipientsService,
    MailingTemplatesService,
    MailingSchedulesService,
    CustomMailingService,
    CustomMailingScheduler,
    MailingsOverviewService,
  ],
  exports: [
    MailingRecipientsService,
    MailingTemplatesService,
    MailingSchedulesService,
  ],
})
export class MailingsModule {}
