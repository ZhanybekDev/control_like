import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SettingsModule } from '../settings/settings.module';
import { MailingsModule } from '../mailings/mailings.module';
import { TelegramSenderModule } from '../telegram/telegram-sender.module';
import { ContractNotificationsService } from './contract-notifications.service';
import { ContractsController } from './contracts.controller';
import { ContractsService } from './contracts.service';
import { ContractExtension } from './entities/contract-extension.entity';
import { EmploymentContract } from './entities/employment-contract.entity';

@Module({
  // Адресатов рассылки ищет `MailingsModule` — своим репозиторием аккаунтов.
  // Здесь `Account` больше не нужен: с самим контрактом он не связан,
  // контрактника в системе нет.
  //
  // `TelegramSenderModule` — лист без зависимостей, поэтому цикла с поллящим
  // ботом не возникает.
  imports: [
    TypeOrmModule.forFeature([EmploymentContract, ContractExtension]),
    SettingsModule,
    TelegramSenderModule,
    MailingsModule,
  ],
  controllers: [ContractsController],
  providers: [ContractsService, ContractNotificationsService],
  exports: [ContractsService],
})
export class ContractsModule {}
