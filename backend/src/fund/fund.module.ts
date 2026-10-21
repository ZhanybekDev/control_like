import { NotificationsModule } from '../notifications/notifications.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccountsModule } from '../accounts/accounts.module';
import { Account } from '../accounts/entities/account.entity';
import { SettingsModule } from '../settings/settings.module';
import { MailingsModule } from '../mailings/mailings.module';
import { FundContribution } from './entities/fund-contribution.entity';
import { FundSetting } from './entities/fund-setting.entity';
import { FundController } from './fund.controller';
import { FundSettingsService } from './fund-settings.service';
import { FundCollectionService } from './fund-collection.service';
import { FundReceiptsService } from './fund-receipts.service';
import { FundContributionsService } from './fund-contributions.service';

// Импортируется NotificationsModule (модуль каналов), а НЕ TelegramModule:
// поллящий бот сам зависит от FundModule ради приёма чеков, и обратный импорт
// уронил бы приложение циклом на старте.
@Module({
  imports: [
    NotificationsModule,
    TypeOrmModule.forFeature([FundSetting, FundContribution, Account]),
    AccountsModule,
    SettingsModule,
    MailingsModule,
  ],
  controllers: [FundController],
  providers: [
    FundSettingsService,
    FundCollectionService,
    FundReceiptsService,
    FundContributionsService,
  ],
  exports: [FundSettingsService, FundCollectionService, FundReceiptsService],
})
export class FundModule {}
