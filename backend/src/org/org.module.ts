import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccountsModule } from '../accounts/accounts.module';
import { Account } from '../accounts/entities/account.entity';
import { TelegramSenderModule } from '../telegram/telegram-sender.module';
import { OrgNudge } from './entities/org-nudge.entity';
import { OrgPosition } from './entities/org-position.entity';
import { OrgController } from './org.controller';
import { OrgMetricsService } from './org-metrics.service';
import { OrgNudgeService } from './org-nudge.service';
import { OrgService } from './org.service';

/**
 * Оргструктура: дерево должностей, метрики задач по отделам, оповещение
 * руководителя.
 *
 * `TelegramSenderModule` — лист без зависимости от поллящего `TelegramModule`,
 * поэтому импорт не создаёт цикла (тем же приёмом пользуются `KpdModule` и
 * `MonitoringModule`). `AccountsModule` нужен ради одной вещи — резолва
 * карточки по логину сессии; писать эту формулу второй раз нельзя, она уже
 * разъезжалась (см. `common/login-username.ts`).
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([Account, OrgNudge, OrgPosition]),
    TelegramSenderModule,
    AccountsModule,
  ],
  controllers: [OrgController],
  providers: [OrgService, OrgMetricsService, OrgNudgeService],
  exports: [OrgService],
})
export class OrgModule {}
