import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { InstagramModule } from '../instagram/instagram.module';
import { InstagramGraphClient } from './instagram-graph.client';
import { InstagramGraphController } from './instagram-graph.controller';
import { InstagramGraphProfileService } from './instagram-graph-profile.service';
import { InstagramGraphTokenScheduler } from './instagram-graph-token.scheduler';
import { InstagramGraphTokenService } from './instagram-graph-token.service';

// Официальный Instagram API (Instagram Login): токен, его продление, клиент и
// профиль аккаунта компании. `InstagramModule` нужен ради `CredentialCipher` —
// токен шифруется тем же ключом, что пароль автовхода, — и ради скачивания
// аватара профиля.
@Module({
  imports: [SettingsModule, InstagramModule],
  controllers: [InstagramGraphController],
  providers: [
    InstagramGraphClient,
    InstagramGraphTokenService,
    InstagramGraphTokenScheduler,
    InstagramGraphProfileService,
  ],
  exports: [InstagramGraphClient, InstagramGraphTokenService],
})
export class InstagramGraphModule {}
