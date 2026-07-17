import { Controller, Get, Inject } from '@nestjs/common';
import {
  WHATSAPP_GATEWAY,
  type WhatsappGateway,
  type WhatsappStatus,
} from './whatsapp.gateway';

@Controller('whatsapp')
export class WhatsappController {
  constructor(
    @Inject(WHATSAPP_GATEWAY) private readonly gateway: WhatsappGateway,
  ) {}

  // Connection + last-broadcast status for the admin UI (JWT-protected by the
  // global guard). Lets the operator see whether the sender number is paired.
  @Get('status')
  status(): WhatsappStatus {
    return this.gateway.status();
  }
}
