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
import { ACCESS_TOKEN_COOKIE } from './auth.constants';
import { Public } from './decorators/public.decorator';
import { OpenMiniAppDto } from './dto/open-miniapp.dto';
import {
  MINIAPP_SESSION_SECONDS,
  MiniAppSessionService,
  type MiniAppSession,
} from './miniapp-session.service';
import { sessionCookieOptions } from './session-cookie';

@Controller('miniapp')
export class MiniAppSessionController {
  constructor(
    private readonly miniApp: MiniAppSessionService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Обмен подписи Telegram на куку сессии Mini App. Публичный: сессии у
   * Mini App ещё нет, её и выдаёт этот запрос. Частота ограничена по IP, как у
   * остальных публичных маршрутов.
   */
  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('session')
  @HttpCode(HttpStatus.OK)
  async open(
    @Body() dto: OpenMiniAppDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<MiniAppSession> {
    const { token, session } = await this.miniApp.open(dto.initData);
    res.cookie(
      ACCESS_TOKEN_COOKIE,
      token,
      sessionCookieOptions(this.config, {
        maxAgeMs: MINIAPP_SESSION_SECONDS * 1000,
        embedded: true,
      }),
    );
    return session;
  }
}
