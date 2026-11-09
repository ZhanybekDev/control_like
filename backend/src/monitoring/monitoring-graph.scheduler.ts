import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { APP_TIME_ZONE } from '../common/time.constants';
import { InstagramGraphTokenService } from '../instagram-graph/instagram-graph-token.service';
import { MonitoringGraphService } from './monitoring-graph.service';

// Вебхук `comments` требует Live-режима, Advanced Access и App Review — вместо
// него опрос. Раз в 15 минут — далеко в пределах лимитов Graph для одного
// аккаунта и достаточно быстро, чтобы напоминание не ушло тому, кто уже написал.
const POLL_CRON = '*/15 * * * *';

@Injectable()
export class MonitoringGraphScheduler {
  private readonly logger = new Logger(MonitoringGraphScheduler.name);

  constructor(
    private readonly graph: MonitoringGraphService,
    private readonly tokens: InstagramGraphTokenService,
  ) {}

  /**
   * Тонкая обёртка над `pollRecent`: изоляция ошибок по посту, прерывание на
   * лимите и запись итога в статус — там. Здесь только гарантия, что тик
   * завершится: необработанное отклонение из крона валит процесс целиком.
   */
  @Cron(POLL_CRON, { timeZone: APP_TIME_ZONE })
  async poll(): Promise<void> {
    try {
      if (!this.tokens.getStatus().configured) {
        this.logger.debug('Токен Instagram API не задан — опрос пропущен');
        return;
      }
      const result = await this.graph.pollRecent();
      if (result.imported > 0 || result.failed > 0) {
        this.logger.log(
          `Опрос Instagram API: новых постов ${result.imported}, постов с ошибкой ${result.failed}`,
        );
      }
    } catch (error) {
      // Идёт ручная синхронизация — она сделает то же самое.
      if (error instanceof ConflictException) {
        this.logger.debug('Синхронизация уже идёт — тик пропущен');
        return;
      }
      this.logger.error(
        `Опрос Instagram API прерван: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
