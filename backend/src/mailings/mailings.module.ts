import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Account } from '../accounts/entities/account.entity';
import { MailingRecipientsService } from './mailing-recipients.service';

/**
 * Модуль-лист: зависит только от репозитория аккаунтов.
 *
 * Класть этот сервис в `TelegramSenderModule` было нельзя — тот намеренно без
 * зависимостей, и только поэтому его импортируют мониторинг, контракты, дни
 * рождения и учёт дня, не получая цикла с поллящим `TelegramModule`.
 */
@Module({
  imports: [TypeOrmModule.forFeature([Account])],
  providers: [MailingRecipientsService],
  exports: [MailingRecipientsService],
})
export class MailingsModule {}
