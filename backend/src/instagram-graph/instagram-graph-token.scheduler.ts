import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { APP_TIME_ZONE } from '../common/time.constants';
import {
  InstagramGraphTokenService,
  type TokenRefreshResult,
} from './instagram-graph-token.service';

// Ночью, вне рабочего времени: продление — один запрос, но ошибку лучше
// увидеть утром в статусе, чем посреди рабочего дня.
const REFRESH_CRON = '0 4 * * *';

@Injectable()
export class InstagramGraphTokenScheduler {
  private readonly logger = new Logger(InstagramGraphTokenScheduler.name);

  constructor(private readonly tokens: InstagramGraphTokenService) {}

  /**
   * Тик обязан завершиться, чем бы ни кончилось продление: отклонённое
   * обещание из крона никто не ждёт, а необработанное отклонение валит процесс.
   * Ошибку в статус (`refresh_error`) уже записал сам `refreshIfDue` — в той же
   * очереди, что и сохранение токена, поэтому здесь только лог.
   */
  @Cron(REFRESH_CRON, { timeZone: APP_TIME_ZONE })
  async refreshToken(): Promise<TokenRefreshResult | null> {
    try {
      const result = await this.tokens.refreshIfDue();
      if (result === 'refreshed') {
        this.logger.log('Токен Instagram API продлён');
      }
      return result;
    } catch (error) {
      this.logger.error(
        `Не удалось продлить токен Instagram API: ${describe(error)}`,
      );
      return null;
    }
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
