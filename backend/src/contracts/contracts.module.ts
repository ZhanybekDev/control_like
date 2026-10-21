import { NotificationsModule } from '../notifications/notifications.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SettingsModule } from '../settings/settings.module';
import { MailingsModule } from '../mailings/mailings.module';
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
  // `NotificationsModule` — без зависимости от поллящего бота, поэтому цикла с поллящим
  // ботом не возникает.
  imports: [
    NotificationsModule,
    TypeOrmModule.forFeature([EmploymentContract, ContractExtension]),
    SettingsModule,
    MailingsModule,
  ],
  controllers: [ContractsController],
  providers: [ContractsService, ContractNotificationsService],
  exports: [ContractsService],
})
export class ContractsModule {}
