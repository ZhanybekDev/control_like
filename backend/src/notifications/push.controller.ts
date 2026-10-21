import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'node:crypto';
import type { Request, Response } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { sessionCookieOptions } from '../auth/session-cookie';
import {
  SubscribePushDto,
  UnsubscribePushDto,
} from './dto/push-subscription.dto';
import { browserBindingHash, WebPushService } from './web-push.service';

export const PUSH_BROWSER_COOKIE = 'push_browser';
const MAX_USER_AGENT = 300;
const BROWSER_COOKIE_LIFETIME_MS = 365 * 24 * 60 * 60 * 1000;

export function browserToken(request: Request): string | null {
  const cookies = request.cookies as Record<string, unknown> | undefined;
  const value = cookies?.[PUSH_BROWSER_COOKIE];
  return browserBindingHash(value) ? (value as string) : null;
}

@Controller('push')
export class PushController {
  constructor(
    private readonly webPush: WebPushService,
    private readonly config: ConfigService,
  ) {}

  @Get('vapid-key')
  vapidKey(): { publicKey: string | null } {
    return { publicKey: this.webPush.publicKey };
  }

  @Get('state')
  state(
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ): Promise<{ notificationsEnabled: boolean; browserSubscribed: boolean }> {
    return this.webPush.state(
      user.id,
      browserBindingHash(browserToken(request)),
    );
  }

  @Post('subscriptions')
  @HttpCode(HttpStatus.NO_CONTENT)
  async subscribe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SubscribePushDto,
    @Headers('user-agent') userAgent: string | undefined,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    if (dto.expectedUserId !== undefined && dto.expectedUserId !== user.id)
      throw new ForbiddenException('Аккаунт в этом браузере изменился');
    const token =
      browserToken(request) ??
      createHmac('sha256', this.config.getOrThrow<string>('JWT_SECRET'))
        .update('push-browser\0')
        .update(dto.endpoint)
        .digest('base64url');
    await this.webPush.subscribe(
      user.id,
      {
        endpoint: dto.endpoint,
        p256dh: dto.keys.p256dh,
        auth: dto.keys.auth,
        userAgent: userAgent?.slice(0, MAX_USER_AGENT) ?? null,
      },
      browserBindingHash(token),
    );
    response.cookie(
      PUSH_BROWSER_COOKIE,
      token,
      sessionCookieOptions(this.config, {
        maxAgeMs: BROWSER_COOKIE_LIFETIME_MS,
      }),
    );
  }

  @Post('subscriptions/unsubscribe')
  @HttpCode(HttpStatus.NO_CONTENT)
  async unsubscribe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UnsubscribePushDto,
    @Req() request: Request,
  ): Promise<void> {
    if (dto.expectedUserId !== undefined && dto.expectedUserId !== user.id)
      throw new ForbiddenException('Аккаунт в этом браузере изменился');
    await this.webPush.unsubscribe(
      user.id,
      dto.endpoint,
      browserBindingHash(browserToken(request)),
    );
  }
}
