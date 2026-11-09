import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { InstagramModule } from '../instagram/instagram.module';
import { InstagramGraphClient } from './instagram-graph.client';
import { InstagramGraphController } from './instagram-graph.controller';
import { InstagramGraphTokenScheduler } from './instagram-graph-token.scheduler';
import { InstagramGraphTokenService } from './instagram-graph-token.service';

// Официальный Instagram API (Instagram Login): токен, его продление и клиент.
// `InstagramModule` нужен ради `CredentialCipher` — токен шифруется тем же
// ключом, что пароль автовхода.
@Module({
  imports: [SettingsModule, InstagramModule],
  controllers: [InstagramGraphController],
  providers: [
    InstagramGraphClient,
    InstagramGraphTokenService,
    InstagramGraphTokenScheduler,
  ],
  exports: [InstagramGraphClient, InstagramGraphTokenService],
})
export class InstagramGraphModule {}
