import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { UsersModule } from '../users/users.module';
import { RealtimeService } from './realtime.service';
import { SocketAuthService } from './socket-auth.service';

@Module({
  imports: [
    UsersModule,
    // Тот же секрет, что у AuthModule: сокет принимает те же токены, что и
    // HTTP. Свой экземпляр JwtModule — потому что AuthModule его не
    // экспортирует, а тянуть весь модуль входа ради проверки подписи незачем.
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
      }),
    }),
  ],
  providers: [RealtimeService, SocketAuthService],
  exports: [RealtimeService, SocketAuthService],
})
export class RealtimeModule {}
