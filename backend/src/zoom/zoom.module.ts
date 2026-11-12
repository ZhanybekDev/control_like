import { Module } from '@nestjs/common';
import { InstagramModule } from '../instagram/instagram.module';
import { SettingsModule } from '../settings/settings.module';
import { ZoomClient } from './zoom.client';
import { ZoomController } from './zoom.controller';
import { ZoomCredentialsService } from './zoom-credentials.service';

// Zoom API для Zoom-уведомлений. `InstagramModule` — ради `CredentialCipher`:
// секрет Zoom шифруется тем же ключом, что токен Instagram.
@Module({
  imports: [SettingsModule, InstagramModule],
  controllers: [ZoomController],
  providers: [ZoomClient, ZoomCredentialsService],
  exports: [ZoomClient, ZoomCredentialsService],
})
export class ZoomModule {}
