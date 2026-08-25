import {
  Body,
  ConflictException,
  Controller,
  Get,
  Logger,
  Header,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  ServiceUnavailableException,
  Sse,
} from '@nestjs/common';
import { map, type Observable } from 'rxjs';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import {
  InstagramService,
  type InstagramConnectionStatus,
} from './instagram.service';
import {
  InstagramCredentialsService,
  type InstagramCredentialsStatus,
} from './instagram-credentials.service';
import {
  CredentialsKeyInvalidError,
  CredentialsKeyMissingError,
} from './credential-cipher';
import { InstagramLoginService } from './instagram-login.service';
import type { LoginEvent } from './instagram-login.types';
import { UpdateInstagramCookiesDto } from './dto/update-cookies.dto';
import { UpdateInstagramCredentialsDto } from './dto/update-credentials.dto';
import type { InstagramCookieValues } from './instagram.cookies';

// Only the live status probe is open to any authenticated user — the dashboard
// indicator needs it. Everything that exposes or changes the session (raw
// cookies, stored credentials) is admin-only: the cookie values are a working
// Instagram session in plain text.
@Controller('instagram')
export class InstagramController {
  private readonly logger = new Logger(InstagramController.name);

  constructor(
    private readonly instagram: InstagramService,
    private readonly credentials: InstagramCredentialsService,
    private readonly login: InstagramLoginService,
  ) {}

  /**
   * Live probe of the stored Instagram session, open to any authenticated user
   * because the dashboard indicator needs it.
   *
   * An expired session kicks off an automatic re-login **without waiting for
   * it**: awaiting would hold an ordinary poll for up to the attempt deadline
   * (60s), which is also nginx's default read timeout, so the browser would get
   * a 504 instead of a status — and every open dashboard would stall behind one
   * slow login. The healed session shows up on the following poll.
   */
  @Get('status')
  async status(): Promise<InstagramConnectionStatus> {
    const status = await this.instagram.checkConnection();
    if (status.status === 'expired') {
      // Nothing is swallowed: the guard never throws, and a rejection would
      // still be logged rather than reaching the process as unhandled.
      void this.login.attemptAutomatic().catch((error: unknown) => {
        this.logger.error(
          `Automatic Instagram login failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      });
    }
    return status;
  }

  // Current session values, used to prefill the update form.
  @RequirePermission('monitoring.view')
  @Get('cookies')
  getCookies(): InstagramCookieValues {
    return this.instagram.getCookieValues();
  }

  // Persist new session values, then report the resulting connection status.
  @RequirePermission('monitoring.manage')
  @Patch('cookies')
  async updateCookies(
    @Body() dto: UpdateInstagramCookiesDto,
  ): Promise<InstagramConnectionStatus> {
    await this.instagram.updateCookieValues({ ...dto });
    return this.instagram.checkConnection();
  }

  // Whether each credential is configured — never the values themselves.
  @RequirePermission('monitoring.view')
  @Get('credentials')
  getCredentials(): InstagramCredentialsStatus {
    return this.credentials.getStatus();
  }

  @RequirePermission('monitoring.manage')
  @Patch('credentials')
  async updateCredentials(
    @Body() dto: UpdateInstagramCredentialsDto,
  ): Promise<InstagramCredentialsStatus> {
    try {
      await this.credentials.update(dto);
    } catch (error) {
      throw toHttpError(error);
    }
    return this.credentials.getStatus();
  }

  // Starts a login and answers immediately; progress travels on the SSE stream
  // below. Admin-only: a login runs against the single shared account and the
  // stream carries the Instagram username.
  @RequirePermission('monitoring.manage')
  @Post('login')
  @HttpCode(HttpStatus.ACCEPTED)
  startLogin(): { attemptId: string } {
    if (this.login.isRunning()) {
      throw new ConflictException('Вход в Instagram уже выполняется');
    }
    // An admin who has just fixed the password or cleared a checkpoint must not
    // be told to wait out a cooldown they did not cause.
    this.login.resetGuards();
    return { attemptId: this.login.start() };
  }

  // X-Accel-Buffering disables proxy buffering for this response even where the
  // nginx config has not been reloaded — without it the checklist arrives in one
  // lump when the attempt ends instead of step by step.
  @RequirePermission('monitoring.manage')
  @Sse('login/events')
  @Header('X-Accel-Buffering', 'no')
  loginEvents(): Observable<{ data: LoginEvent }> {
    return this.login.stream().pipe(map((event) => ({ data: event })));
  }
}

/**
 * An unusable encryption key is a deployment problem, not a bad request: the
 * admin typed a valid password into a backend that cannot store it. 503 says
 * "the server is not configured for this yet" and the message names the env var
 * so whoever reads the log knows what to add.
 */
function toHttpError(error: unknown): unknown {
  if (
    error instanceof CredentialsKeyMissingError ||
    error instanceof CredentialsKeyInvalidError
  ) {
    return new ServiceUnavailableException(error.message);
  }
  return error;
}
