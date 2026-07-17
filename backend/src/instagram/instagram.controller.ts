import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import {
  InstagramService,
  type InstagramConnectionStatus,
} from './instagram.service';
import { UpdateInstagramCookiesDto } from './dto/update-cookies.dto';
import type { InstagramCookieValues } from './instagram.cookies';

// Reads (status/cookies) are open to any authenticated user; updating the
// session cookies is admin-only.
@UseGuards(RolesGuard)
@Controller('instagram')
export class InstagramController {
  constructor(private readonly instagram: InstagramService) {}

  // Live probe of the stored Instagram session.
  @Get('status')
  status(): Promise<InstagramConnectionStatus> {
    return this.instagram.checkConnection();
  }

  // Current session values, used to prefill the update form.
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
}
