import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { ACCESS_TOKEN_COOKIE } from '../auth/auth.constants';
import { Public } from '../auth/decorators/public.decorator';
import { sessionCookieOptions } from '../auth/session-cookie';
import {
  CHAT_APP_SESSION_SECONDS,
  ChatAppService,
  type ChatAppSession,
} from './chat-app.service';
import { OpenChatAppDto } from './dto/chat-app.inputs';

@Controller('chat-app')
export class ChatAppController {
  constructor(
    private readonly chatApp: ChatAppService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Обмен подписи Telegram на куку сессии «только чат». Публичный: сессии у
   * Mini App ещё нет, её и выдаёт этот запрос. Частота ограничена по IP, как у
   * остальных публичных маршрутов.
   */
  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('session')
  @HttpCode(HttpStatus.OK)
  async open(
    @Body() dto: OpenChatAppDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ChatAppSession> {
    const { token, session } = await this.chatApp.open(dto.initData);
    res.cookie(
      ACCESS_TOKEN_COOKIE,
      token,
      sessionCookieOptions(this.config, {
        maxAgeMs: CHAT_APP_SESSION_SECONDS * 1000,
        embedded: true,
      }),
    );
    return session;
  }
}
