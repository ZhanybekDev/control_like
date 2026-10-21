import {
  WebPushService,
  browserBindingHash,
} from '../notifications/web-push.service';
import {
  browserToken,
  PUSH_BROWSER_COOKIE,
} from '../notifications/push.controller';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Res,
  Req,
  Header,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CookieOptions, Request, Response } from 'express';
import { ACCESS_TOKEN_COOKIE } from './auth.constants';
import { AuthService } from './auth.service';
import type { AuthenticatedUser, SessionUser } from './auth.types';
import { CurrentUser } from './decorators/current-user.decorator';
import { Public } from './decorators/public.decorator';
import { CompleteSetupDto } from './dto/complete-setup.dto';
import { LoginDto } from './dto/login.dto';
import { sessionCookieOptions } from './session-cookie';

@Controller('auth')
export class AuthController {
  private readonly logger = new Logger(AuthController.name);
  constructor(
    private readonly authService: AuthService,
    private readonly config: ConfigService,
    private readonly webPush: WebPushService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionUser> {
    const user = await this.authService.validateCredentials(
      dto.username,
      dto.password,
    );
    await this.webPush.revokeBrowser(browserBindingHash(browserToken(request)));
    const token = this.authService.signAccessToken(user);
    res.cookie(ACCESS_TOKEN_COOKIE, token, this.cookieOptions());
    return this.authService.toSessionUser(user);
  }

  // Мастер первого входа: сотрудник, вошедший по номеру, задаёт свой ПИН и
  // постоянный пароль. Дальше он входит по ПИНу, как все остальные.
  @Post('setup')
  @HttpCode(HttpStatus.NO_CONTENT)
  async completeSetup(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CompleteSetupDto,
  ): Promise<void> {
    await this.authService.completeSetup(user, dto);
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ success: boolean }> {
    try {
      await this.webPush.revokeBrowser(
        browserBindingHash(browserToken(request)),
      );
    } catch (error) {
      this.logger.error(
        'Выход: серверная привязка Push не отозвана; cookie сессии очищена',
        error instanceof Error ? error.stack : String(error),
      );
    } finally {
      res.clearCookie(PUSH_BROWSER_COOKIE, this.cookieOptions(0));
      res.clearCookie(ACCESS_TOKEN_COOKIE, this.cookieOptions(0));
    }
    return { success: true };
  }

  @Get('me')
  @Header('Cache-Control', 'no-store')
  me(@CurrentUser() user: AuthenticatedUser): Promise<SessionUser> {
    return this.authService.toSessionUser(user);
  }

  // maxAge mirrors the JWT lifetime (seconds in config → ms for the cookie).
  private cookieOptions(maxAgeMs?: number): CookieOptions {
    const ttlSeconds = Number(this.config.getOrThrow<string>('JWT_EXPIRES_IN'));
    return sessionCookieOptions(this.config, {
      maxAgeMs: maxAgeMs ?? ttlSeconds * 1000,
    });
  }
}
