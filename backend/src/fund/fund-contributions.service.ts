import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { FundContribution } from './entities/fund-contribution.entity';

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
  ) {}

  // Сбор общий на всю организацию, поэтому и список общий — без деления по
  // подразделениям. Эндпоинты доступны только администраторам.
  async listForPeriod(period: string): Promise<ContributionView[]> {
    const rows = await this.contributions.find({ where: { period } });
    return rows.map(toView);
  }

  // Байты чека. select:false, поэтому колонка запрашивается явно.
  async receipt(id: number): Promise<ContributionReceipt | null> {
    const row = await this.contributions
      .createQueryBuilder('contribution')
      .addSelect('contribution.receipt')
      .where('contribution.id = :id', { id })
      .getOne();

    if (!row) return null;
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
