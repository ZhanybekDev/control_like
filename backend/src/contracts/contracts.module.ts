import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccountsModule } from '../accounts/accounts.module';
import { Account } from '../accounts/entities/account.entity';
import { SettingsModule } from '../settings/settings.module';
import { TelegramSenderModule } from '../telegram/telegram-sender.module';
import { ContractNotificationsService } from './contract-notifications.service';
import { ContractsController } from './contracts.controller';
import { ContractsService } from './contracts.service';
import { MyContractController } from './my-contract.controller';
import { EmploymentContract } from './entities/employment-contract.entity';

@Module({
  // `Account` зарегистрирован ради блокировки строки сотрудника при проверке
  // пересечения периодов и ради джойна адресатов сводки.
  //
  // `TelegramSenderModule` — лист без зависимостей, поэтому цикла с поллящим
  // ботом не возникает; импортировать `TelegramModule` здесь было бы нельзя.
  imports: [
    TypeOrmModule.forFeature([EmploymentContract, Account]),
    AccountsModule,
    SettingsModule,
    TelegramSenderModule,
  ],
  // `MyContractController` объявлен первым: маршруты сопоставляются в порядке
  // регистрации, и появись в реестре когда-нибудь `GET /contracts/:id`, он бы
  // перехватил `/contracts/my` как контракт с id «my».
  controllers: [MyContractController, ContractsController],
  providers: [ContractsService, ContractNotificationsService],
  exports: [ContractsService],
})
export class ContractsModule {}
