import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Account } from '../accounts/entities/account.entity';
import { SettingsModule } from '../settings/settings.module';
import { MailingsModule } from '../mailings/mailings.module';
import { TelegramSenderModule } from '../telegram/telegram-sender.module';
import { ContractNotificationsService } from './contract-notifications.service';
import { ContractsController } from './contracts.controller';
import { ContractsService } from './contracts.service';
import { ContractExtension } from './entities/contract-extension.entity';
import { EmploymentContract } from './entities/employment-contract.entity';

@Module({
  // `Account` здесь только ради АДРЕСАТОВ рассылки: `digestRecipients` джойнит
  // его с `user`, чтобы найти кадровиков, до которых бот может дописаться. С
  // самим контрактом он больше не связан — контрактника в системе нет.
  //
  // `TelegramSenderModule` — лист без зависимостей, поэтому цикла с поллящим
  // ботом не возникает.
  imports: [
    TypeOrmModule.forFeature([EmploymentContract, ContractExtension, Account]),
    SettingsModule,
    TelegramSenderModule,
    MailingsModule,
  ],
  controllers: [ContractsController],
  providers: [ContractsService, ContractNotificationsService],
  exports: [ContractsService],
})
export class ContractsModule {}
