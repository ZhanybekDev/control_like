import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { InstagramController } from './instagram.controller';
import { InstagramService } from './instagram.service';
import { InstagramCredentialsService } from './instagram-credentials.service';
import { CredentialCipher } from './credential-cipher';
import { InstagramLoginService } from './instagram-login.service';

@Module({
  imports: [SettingsModule],
  controllers: [InstagramController],
  providers: [
    InstagramService,
    InstagramCredentialsService,
    CredentialCipher,
    InstagramLoginService,
  ],
  exports: [InstagramService, InstagramCredentialsService],
})
export class InstagramModule {}
