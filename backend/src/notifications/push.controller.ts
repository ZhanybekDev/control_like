import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import {
  SubscribePushDto,
  UnsubscribePushDto,
} from './dto/push-subscription.dto';
import { WebPushService } from './web-push.service';

const MAX_USER_AGENT = 300;

// Без @RequirePermission намеренно, как у колокольчика: подписка — на свои
// уведомления, и каждый запрос ограничен userId сессии.
@Controller('push')
export class PushController {
  constructor(private readonly webPush: WebPushService) {}

  /** null — Web Push на сервере не настроен, кнопку включения не показывать. */
  @Get('vapid-key')
  vapidKey(): { publicKey: string | null } {
    return { publicKey: this.webPush.publicKey };
  }

  @Post('subscriptions')
  @HttpCode(HttpStatus.NO_CONTENT)
  subscribe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SubscribePushDto,
    @Headers('user-agent') userAgent: string | undefined,
  ): Promise<void> {
    return this.webPush.subscribe(user.id, {
      endpoint: dto.endpoint,
      p256dh: dto.keys.p256dh,
      auth: dto.keys.auth,
      userAgent: userAgent ? userAgent.slice(0, MAX_USER_AGENT) : null,
    });
  }

  // POST с телом, а не DELETE с адресом в URL: адрес подписки — ключ к
  // уведомлениям человека, и в журналах запросов ему не место.
  @Post('subscriptions/unsubscribe')
  @HttpCode(HttpStatus.NO_CONTENT)
  unsubscribe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UnsubscribePushDto,
  ): Promise<void> {
    return this.webPush.unsubscribe(user.id, dto.endpoint);
  }
}
