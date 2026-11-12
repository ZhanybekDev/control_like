import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { APP_TIME_ZONE } from '../common/time.constants';
import { ZoomNoticesService } from './zoom-notices.service';

// Каждые 10 минут: отчёт Zoom появляется через 10–20 минут после встречи.
const REPORTS_CRON = '*/10 * * * *';

@Injectable()
export class ZoomAttendanceScheduler {
  private readonly logger = new Logger(ZoomAttendanceScheduler.name);

  constructor(private readonly zoomNotices: ZoomNoticesService) {}

  /**
   * Тик обязан завершиться, чем бы ни кончилась работа: необработанное
   * отклонение из крона валит процесс целиком.
   */
  @Cron(REPORTS_CRON, { timeZone: APP_TIME_ZONE })
  async fetchReports(): Promise<number> {
    try {
      const fetched = await this.zoomNotices.fetchDueReports(new Date());
      if (fetched > 0) this.logger.log(`Забрано отчётов Zoom: ${fetched}`);
      return fetched;
    } catch (error) {
      this.logger.error('Не удалось разобрать очередь отчётов Zoom', error);
      return 0;
    }
  }
}
