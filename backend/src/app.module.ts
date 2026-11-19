import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AccountsModule } from './accounts/accounts.module';
import { KpdModule } from './kpd/kpd.module';
import { AuthModule } from './auth/auth.module';
import { BirthdaysModule } from './birthdays/birthdays.module';
import { CabinetsModule } from './cabinets/cabinets.module';
import { ChatModule } from './chat/chat.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { TokenScopeGuard } from './auth/guards/token-scope.guard';
import { PermissionsGuard } from './auth/guards/permissions.guard';
import { ConfigOptionsModule } from './config-options/config-options.module';
import { ContractsModule } from './contracts/contracts.module';
import { FundModule } from './fund/fund.module';
import { ProposalsModule } from './proposals/proposals.module';
import { MailingsModule } from './mailings/mailings.module';
import { NotificationsModule } from './notifications/notifications.module';
import { RolesModule } from './roles/roles.module';
import { InstagramGraphModule } from './instagram-graph/instagram-graph.module';
import { MonitoringModule } from './monitoring/monitoring.module';
import { NoticesModule } from './notices/notices.module';
import { ZoomModule } from './zoom/zoom.module';
import { OrgModule } from './org/org.module';
import { SubmissionsModule } from './submissions/submissions.module';
import { TasksModule } from './tasks/tasks.module';
import { TelegramModule } from './telegram/telegram.module';
import { UsersModule } from './users/users.module';
import { VideoReportsModule } from './video-reports/video-reports.module';
import { WhatsappModule } from './whatsapp/whatsapp.module';
import { dataSourceOptions } from './config/typeorm.config';

// Generous global rate limit as a safety net. The public submission endpoint
// overrides it with a much tighter per-IP cap via @Throttle.
const GLOBAL_THROTTLE_TTL_MS = 60_000;
const GLOBAL_THROTTLE_LIMIT = 120;

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRoot(dataSourceOptions),
    ThrottlerModule.forRoot([
      { ttl: GLOBAL_THROTTLE_TTL_MS, limit: GLOBAL_THROTTLE_LIMIT },
    ]),
    // Нужен для рассылки поздравлений (BirthdaysModule) и для вечернего
    // напоминания про КПД (KpdModule).
    ScheduleModule.forRoot(),
    // События домена между модулями, которые не должны импортировать друг
    // друга: карточка сотрудника и задачи сообщают о переменах, чат слушает.
    EventEmitterModule.forRoot(),
    UsersModule,
    AuthModule,
    AccountsModule,
    KpdModule,
    BirthdaysModule,
    CabinetsModule,
    ChatModule,
    ConfigOptionsModule,
    ContractsModule,
    FundModule,
    ProposalsModule,
    // Раньше подключался только через модули-потребители — он был чистым
    // листом со службой получателей. Теперь у него свой контроллер и свой крон,
    // и место ему рядом с остальными прикладными модулями.
    MailingsModule,
    NotificationsModule,
    RolesModule,
    InstagramGraphModule,
    MonitoringModule,
    NoticesModule,
    ZoomModule,
    OrgModule,
    SubmissionsModule,
    TasksModule,
    TelegramModule,
    VideoReportsModule,
    WhatsappModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Every route is protected by JWT unless explicitly marked @Public().
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    // Токен Mini App — только на маршруты с @MiniAppScope().
    { provide: APP_GUARD, useClass: TokenScopeGuard },
    // Права проверяются глобально: маршрут без @RequirePermission открыт любому
    // авторизованному, с декоратором — только владельцу права. Guard намеренно
    // не подключается по контроллерам: забытая строка @UseGuards молча оставила
    // бы маршрут без защиты.
    { provide: APP_GUARD, useClass: PermissionsGuard },
    // Per-IP rate limiting; routes opt into tighter limits via @Throttle.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
