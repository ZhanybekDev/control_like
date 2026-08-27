import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Account } from '../accounts/entities/account.entity';
import { TelegramSenderModule } from '../telegram/telegram-sender.module';
import { CustomMailingController } from './custom-mailing.controller';
import { CustomMailingScheduler } from './custom-mailing.scheduler';
import { CustomMailingService } from './custom-mailing.service';
import { CustomMailing } from './entities/custom-mailing.entity';
import { MailingRecipientsService } from './mailing-recipients.service';

/**
 * Рассылки: кому они уходят (`MailingRecipientsService`) и свои — что в них
 * написано и когда они уйдут.
 *
 * Из телеграм-части импортируется только `TelegramSenderModule` — лист без
 * зависимостей. `TelegramModule` с поллящим ботом сюда тянуть нельзя: он сам
 * зависит от прикладных модулей, и получился бы цикл.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([Account, CustomMailing]),
    TelegramSenderModule,
  ],
  controllers: [CustomMailingController],
  providers: [
    MailingRecipientsService,
    CustomMailingService,
    CustomMailingScheduler,
  ],
  exports: [MailingRecipientsService],
})
export class MailingsModule {}
