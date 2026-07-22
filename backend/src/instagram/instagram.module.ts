import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { InstagramController } from './instagram.controller';
import { InstagramService } from './instagram.service';
import { InstagramCredentialsService } from './instagram-credentials.service';
import { CredentialCipher } from './credential-cipher';

@Module({
  imports: [SettingsModule],
  controllers: [InstagramController],
  providers: [InstagramService, InstagramCredentialsService, CredentialCipher],
  exports: [InstagramService, InstagramCredentialsService],
})
export class InstagramModule {}
