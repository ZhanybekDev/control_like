import { Module } from '@nestjs/common';
import { WhatsappController } from './whatsapp.controller';
import { WHATSAPP_GATEWAY } from './whatsapp.gateway';
import { WhatsappService } from './whatsapp.service';

// The Baileys-backed service is bound to the WHATSAPP_GATEWAY token so consumers
// depend only on the interface. Exported so MonitoringModule can trigger
// broadcasts.
@Module({
  controllers: [WhatsappController],
  providers: [{ provide: WHATSAPP_GATEWAY, useClass: WhatsappService }],
  exports: [WHATSAPP_GATEWAY],
})
export class WhatsappModule {}
