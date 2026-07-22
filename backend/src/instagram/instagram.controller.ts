import {
  Body,
  Controller,
  Get,
  Patch,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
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
import { UpdateInstagramCookiesDto } from './dto/update-cookies.dto';
import { UpdateInstagramCredentialsDto } from './dto/update-credentials.dto';
import type { InstagramCookieValues } from './instagram.cookies';

// Only the live status probe is open to any authenticated user — the dashboard
// indicator needs it. Everything that exposes or changes the session (raw
// cookies, stored credentials) is admin-only: the cookie values are a working
// Instagram session in plain text.
@UseGuards(RolesGuard)
@Controller('instagram')
export class InstagramController {
  constructor(
    private readonly instagram: InstagramService,
    private readonly credentials: InstagramCredentialsService,
  ) {}

  // Live probe of the stored Instagram session.
  @Get('status')
  status(): Promise<InstagramConnectionStatus> {
    return this.instagram.checkConnection();
  }

  // Current session values, used to prefill the update form.
  @Roles('admin')
  @Get('cookies')
  getCookies(): InstagramCookieValues {
    return this.instagram.getCookieValues();
  }

  // Persist new session values, then report the resulting connection status.
  @Roles('admin')
  @Patch('cookies')
  async updateCookies(
    @Body() dto: UpdateInstagramCookiesDto,
  ): Promise<InstagramConnectionStatus> {
    await this.instagram.updateCookieValues({ ...dto });
    return this.instagram.checkConnection();
  }

  // Whether each credential is configured — never the values themselves.
  @Roles('admin')
  @Get('credentials')
  getCredentials(): InstagramCredentialsStatus {
    return this.credentials.getStatus();
  }

  @Roles('admin')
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
