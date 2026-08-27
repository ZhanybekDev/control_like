import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { APP_TIME_ZONE } from '../common/time.constants';
import { CustomMailingService } from './custom-mailing.service';

// Раз в минуту — это точность, с которой администратор назначает время. Зона
// на сам тик не влияет (минутный крон тикает каждую минуту в любой зоне), но
// объявлена как у всех кронов проекта, чтобы не заводить исключение из правила.
const DISPATCH_CRON = '* * * * *';

@Injectable()
export class CustomMailingScheduler {
  private readonly logger = new Logger(CustomMailingScheduler.name);

  constructor(private readonly mailings: CustomMailingService) {}

  @Cron(DISPATCH_CRON, { timeZone: APP_TIME_ZONE })
  async dispatchDue(): Promise<number> {
    const sent = await this.mailings.dispatchDue(new Date());
    if (sent > 0) {
      this.logger.log(`Отправлено рассылок по расписанию: ${sent}`);
    }
    return sent;
  }
}
