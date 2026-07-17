import { Body, Controller, Get, Patch } from '@nestjs/common';
import {
  InstagramService,
  type InstagramConnectionStatus,
} from './instagram.service';
import { UpdateInstagramCookiesDto } from './dto/update-cookies.dto';
import type { InstagramCookieValues } from './instagram.cookies';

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
  @Patch('cookies')
  async updateCookies(
    @Body() dto: UpdateInstagramCookiesDto,
  ): Promise<InstagramConnectionStatus> {
    await this.instagram.updateCookieValues({ ...dto });
    return this.instagram.checkConnection();
  }
}
