import { NotificationsModule } from '../notifications/notifications.module';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AccountsModule } from '../accounts/accounts.module';
import { RolesModule } from '../roles/roles.module';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { LoginAttemptLimiter } from './login-attempt-limiter';
import { MiniAppSessionController } from './miniapp-session.controller';
import { MiniAppSessionService } from './miniapp-session.service';
import { JwtStrategy } from './strategies/jwt.strategy';

@Module({
  imports: [
    NotificationsModule,
    UsersModule,
    AccountsModule,
    RolesModule,
    PassportModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: Number(config.getOrThrow<string>('JWT_EXPIRES_IN')),
        },
      }),
    }),
  ],
  controllers: [AuthController, MiniAppSessionController],
  providers: [
    AuthService,
    LoginAttemptLimiter,
    MiniAppSessionService,
    JwtStrategy,
  ],
})
export class AuthModule {}
