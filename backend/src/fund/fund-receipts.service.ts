import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AccountsService } from '../accounts/accounts.service';
import { FundContribution } from './entities/fund-contribution.entity';
import { FundSettingsService } from './fund-settings.service';
import { periodOf } from './fund-collection.service';

// Что ответить отправителю. Текст собирает телеграм-слой — доменный сервис
// решает только исход.
export type ReceiptOutcome =
  | { status: 'recorded'; period: string }
  | { status: 'unknown-sender' }
  | { status: 'fund-not-configured'; pssiName: string };

@Injectable()
export class FundReceiptsService {
  private readonly logger = new Logger(FundReceiptsService.name);

  constructor(
    @InjectRepository(FundContribution)
    private readonly contributions: Repository<FundContribution>,
    private readonly accounts: AccountsService,
    private readonly fundSettings: FundSettingsService,
  ) {}

  /**
   * Записывает присланный чек. Байты приходят уже скачанными: ссылка на файл
   * Telegram содержит токен бота, и доменному модулю знать его незачем.
   */
  async record(
    chatId: string,
    receipt: Buffer,
    receiptMime: string,
    now: Date,
  ): Promise<ReceiptOutcome> {
    const account = await this.accounts.findByTelegramChatId(chatId);
    if (!account) {
      return { status: 'unknown-sender' };
    }

    const configured = await this.fundSettings.configuredFor(account.pssiName);
    if (!configured) {
      // Записать платёж по несуществующим реквизитам нельзя — иначе человек
      // будет считаться скинувшимся неизвестно куда.
      return { status: 'fund-not-configured', pssiName: account.pssiName };
    }

    const period = periodOf(now);
    const existing = await this.contributions.findOne({
      where: { period, accountId: account.id },
    });

    if (existing) {
      // Повторный чек за тот же период заменяет прежний, а не плодит записи.
      await this.contributions.update(
        { id: existing.id },
        { receipt, receiptMime, paidAt: now },
      );
    } else {
      await this.contributions.save(
        this.contributions.create({
          period,
          accountId: account.id,
          receipt,
          receiptMime,
          paidAt: now,
        }),
      );
    }

    this.logger.log(
      `Fund receipt recorded: account ${account.id}, period ${period}`,
    );
    return { status: 'recorded', period };
  }
}
