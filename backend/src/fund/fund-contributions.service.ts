import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { FundContribution } from './entities/fund-contribution.entity';
import { FundSettingsService } from './fund-settings.service';

// Наружу отдаём флаг hasReceipt, а не байты и не MIME — та же конвенция, что у
// hasQr и hasAvatar. Сам чек забирается отдельным эндпоинтом.
export interface ContributionView {
  id: number;
  accountId: number;
  paidAt: string;
  hasReceipt: boolean;
}

export interface ContributionReceipt {
  buffer: Buffer;
  mime: string;
}

@Injectable()
export class FundContributionsService {
  constructor(
    @InjectRepository(FundContribution)
    private readonly contributions: Repository<FundContribution>,
    private readonly fundSettings: FundSettingsService,
  ) {}

  // Взносы своего подразделения за период. Фильтр по ПССИ делается здесь, на
  // сервере: клиенту нельзя доверять выбор того, чей сбор он смотрит.
  async listForCaller(
    login: string,
    isAdmin: boolean,
    period: string,
    pssiName?: string,
  ): Promise<ContributionView[]> {
    const unit =
      isAdmin && pssiName
        ? pssiName
        : await this.fundSettings.callerPssiName(login);

    const rows = await this.contributions
      .createQueryBuilder('contribution')
      .innerJoin('contribution.account', 'account')
      .where('contribution.period = :period', { period })
      .andWhere('account.pssiName = :unit', { unit })
      .getMany();

    return rows.map(toView);
  }

  // Чек по id — только если он принадлежит сотруднику того же подразделения.
  async receiptForCaller(
    login: string,
    isAdmin: boolean,
    id: number,
  ): Promise<ContributionReceipt | null> {
    const row = await this.contributions
      .createQueryBuilder('contribution')
      .addSelect('contribution.receipt')
      .innerJoinAndSelect('contribution.account', 'account')
      .where('contribution.id = :id', { id })
      .getOne();

    if (!row) return null;

    if (!isAdmin) {
      const unit = await this.fundSettings.callerPssiName(login);
      if (row.account.pssiName !== unit) {
        throw new ForbiddenException(
          'Доступны только чеки своего подразделения',
        );
      }
    }

    return { buffer: row.receipt, mime: row.receiptMime };
  }
}

function toView(row: FundContribution): ContributionView {
  return {
    id: row.id,
    accountId: row.accountId,
    paidAt: row.paidAt.toISOString(),
    hasReceipt: Boolean(row.receiptMime),
  };
}
