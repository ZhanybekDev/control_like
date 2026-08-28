import { Controller, Get } from '@nestjs/common';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import {
  MailingsOverviewService,
  type MailingRow,
} from './mailings-overview.service';

// Один список рассылок: и встроенные, и свои. Пишут по-прежнему
// специализированные маршруты — текст, время и свои рассылки правятся там, где
// живут их правила.
@RequirePermission('mailings.view')
@Controller('mailings')
export class MailingsOverviewController {
  constructor(private readonly overview: MailingsOverviewService) {}

  @Get()
  list(): Promise<MailingRow[]> {
    return this.overview.list();
  }
}
