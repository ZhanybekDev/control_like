import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccountsModule } from '../accounts/accounts.module';
import { SettingsModule } from '../settings/settings.module';
import { TelegramSenderModule } from '../telegram/telegram-sender.module';
import { PssiFundSetting } from './entities/pssi-fund-setting.entity';
import { FundController } from './fund.controller';
import { FundSettingsService } from './fund-settings.service';

// Импортируется TelegramSenderModule (модуль-лист), а НЕ TelegramModule:
// поллящий бот сам зависит от FundModule ради приёма чеков, и обратный импорт
// уронил бы приложение циклом на старте.
@Module({
  imports: [
    TypeOrmModule.forFeature([PssiFundSetting]),
    AccountsModule,
    SettingsModule,
    TelegramSenderModule,
  ],
  controllers: [FundController],
  providers: [FundSettingsService],
  exports: [FundSettingsService],
})
export class FundModule {}
