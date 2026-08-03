import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CookieOptions, Response } from 'express';
import { ACCESS_TOKEN_COOKIE } from './auth.constants';
import { AuthService } from './auth.service';
import type { AuthenticatedUser, SessionUser } from './auth.types';
import { CurrentUser } from './decorators/current-user.decorator';
import { Public } from './decorators/public.decorator';
import { CompleteSetupDto } from './dto/complete-setup.dto';
import { LoginDto } from './dto/login.dto';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionUser> {
    const user = await this.authService.validateCredentials(
      dto.username,
      dto.password,
    );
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
    await this.authService.completeSetup(
      user,
      dto.pin,
      dto.newPassword,
      dto.telegramUsername,
    );
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  logout(@Res({ passthrough: true }) res: Response): { success: boolean } {
    res.clearCookie(ACCESS_TOKEN_COOKIE, this.cookieOptions(0));
    return { success: true };
  }

  @Get('me')
  me(@CurrentUser() user: AuthenticatedUser): Promise<SessionUser> {
    return this.authService.toSessionUser(user);
  }

  // `secure` requires HTTPS. Defaults to on in production, but can be
  // overridden with COOKIE_SECURE ("true"/"false") — e.g. set it to "false"
  // when serving over plain HTTP on a LAN/Tailscale IP without a TLS cert
  // (traffic is already encrypted by the Tailscale/WireGuard tunnel).
  // maxAge mirrors the JWT lifetime (seconds in config → ms for the cookie).
  private cookieOptions(maxAgeMs?: number): CookieOptions {
    const ttlSeconds = Number(this.config.getOrThrow<string>('JWT_EXPIRES_IN'));
    const cookieSecureOverride = this.config.get<string>('COOKIE_SECURE');
    const secure =
      cookieSecureOverride !== undefined && cookieSecureOverride !== ''
        ? cookieSecureOverride === 'true'
        : this.config.get<string>('NODE_ENV') === 'production';
    return {
      httpOnly: true,
      sameSite: 'lax',
      secure,
      path: '/',
      maxAge: maxAgeMs ?? ttlSeconds * 1000,
    };
  }
}
