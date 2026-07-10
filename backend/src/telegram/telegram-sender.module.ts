import { Module } from '@nestjs/common';
import { TELEGRAM_SENDER } from './telegram-sender';
import { TelegramSenderService } from './telegram-sender.service';

// Отдельный модуль-лист: не зависит от MonitoringModule, поэтому его может
// импортировать MonitoringModule без цикла с поллящим TelegramModule.
@Module({
  providers: [{ provide: TELEGRAM_SENDER, useClass: TelegramSenderService }],
  exports: [TELEGRAM_SENDER],
})
export class TelegramSenderModule {}
