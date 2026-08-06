import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { FundSetting, FUND_SETTING_ID } from './entities/fund-setting.entity';

// Наружу отдаём признак «QR загружен», а не MIME: байты остаются в БД, а UI по
// флагу решает, показывать ли превью. Та же конвенция, что у AccountWithAvatarFlag.
export interface FundSettingView {
  amount: number;
  hasQr: boolean;
}

export interface FundQr {
  buffer: Buffer;
  mime: string;
}

// Сумма и QR, готовые к рассылке. null означает «сбор не настроен» — рассылать
// нечего, и подставлять умолчания нельзя.
export interface ConfiguredFund {
  amount: number;
  qr: Buffer;
  qrMime: string;
}

@Injectable()
export class FundSettingsService {
  constructor(
    @InjectRepository(FundSetting)
    private readonly settings: Repository<FundSetting>,
  ) {}

  // null, пока администратор не задал сумму.
  async get(): Promise<FundSettingView | null> {
    const row = await this.settings.findOne({
      where: { id: FUND_SETTING_ID },
    });
    return row ? toView(row) : null;
  }

  async setAmount(amount: number): Promise<FundSettingView> {
    if (!Number.isInteger(amount) || amount <= 0) {
      throw new BadRequestException(
        'Сумма должна быть целым числом больше нуля',
      );
    }

    const existing = await this.settings.findOne({
      where: { id: FUND_SETTING_ID },
    });
    const row =
      existing ??
      this.settings.create({
        id: FUND_SETTING_ID,
        amount,
        qr: null,
        qrMime: null,
      });
    row.amount = amount;

    await this.settings.save(row);
    return toView(row);
  }

  async setQr(buffer: Buffer, mime: string): Promise<void> {
    // Строка создаётся вместе с суммой; upsert здесь позволил бы завести QR без
    // суммы, то есть «сбор настроен наполовину». Отсутствие строки — это отказ,
    // а не тихий no-op: update без совпадений вернул бы affected: 0, и вызов
    // получил бы подтверждение записи, которой не было.
    const result = await this.settings.update(
      { id: FUND_SETTING_ID },
      { qr: buffer, qrMime: mime },
    );
    if (result.affected === 0) {
      throw new BadRequestException('Сначала задайте сумму сбора');
    }
  }

  async removeQr(): Promise<void> {
    await this.settings.update(
      { id: FUND_SETTING_ID },
      { qr: null, qrMime: null },
    );
  }

  // Байты QR. select:false, поэтому колонка запрашивается явно.
  async getQr(): Promise<FundQr | null> {
    const row = await this.selectWithQr();
    if (!row?.qr || !row.qrMime) return null;
    return { buffer: row.qr, mime: row.qrMime };
  }

  // Настройка целиком — нужна рассылке и приёму чеков. null, если сумма или QR
  // ещё не заданы: сбор считается ненастроенным.
  async configured(): Promise<ConfiguredFund | null> {
    const row = await this.selectWithQr();
    if (!row || !row.qr || !row.qrMime) return null;
    return { amount: row.amount, qr: row.qr, qrMime: row.qrMime };
  }

  private selectWithQr(): Promise<FundSetting | null> {
    return this.settings
      .createQueryBuilder('setting')
      .addSelect('setting.qr')
      .where('setting.id = :id', { id: FUND_SETTING_ID })
      .getOne();
  }
}

function toView(row: FundSetting): FundSettingView {
  return { amount: row.amount, hasQr: Boolean(row.qrMime) };
}
