import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AccountsService } from '../accounts/accounts.service';
import { PssiFundSetting } from './entities/pssi-fund-setting.entity';

// Наружу отдаём признак «QR загружен», а не MIME: байты остаются в БД, а UI по
// флагу решает, показывать ли превью. Та же конвенция, что у AccountWithAvatarFlag.
export interface FundSettingView {
  pssiName: string;
  amount: number;
  hasQr: boolean;
}

export interface FundQr {
  buffer: Buffer;
  mime: string;
}

@Injectable()
export class FundSettingsService {
  constructor(
    @InjectRepository(PssiFundSetting)
    private readonly settings: Repository<PssiFundSetting>,
    private readonly accounts: AccountsService,
  ) {}

  // ПССИ вызывающего. Логин без привязанного аккаунта не относится ни к одному
  // подразделению — для него сбор недоступен, и это говорится явно.
  async callerPssiName(login: string): Promise<string> {
    const account = await this.accounts.findByLoginUsername(login);
    if (!account) {
      throw new ForbiddenException(
        'Логин не привязан к профилю сотрудника — подразделение неизвестно',
      );
    }
    return account.pssiName;
  }

  // Админ видит настройки всех подразделений, остальные — только своего.
  // Иначе сотрудник одного ПССИ мог бы забрать QR другого и заплатить не туда.
  async listVisible(
    login: string,
    isAdmin: boolean,
  ): Promise<FundSettingView[]> {
    const all = await this.settings.find();
    if (isAdmin) return all.map(toView);

    const pssiName = await this.callerPssiName(login);
    return all.filter((row) => row.pssiName === pssiName).map(toView);
  }

  async upsert(pssiName: string, amount: number): Promise<FundSettingView> {
    if (!Number.isInteger(amount) || amount <= 0) {
      throw new BadRequestException(
        'Сумма должна быть целым числом больше нуля',
      );
    }

    const existing = await this.settings.findOne({ where: { pssiName } });
    const row =
      existing ??
      this.settings.create({ pssiName, amount, qr: null, qrMime: null });
    row.amount = amount;

    await this.settings.save(row);
    return toView(row);
  }

  async setQr(pssiName: string, buffer: Buffer, mime: string): Promise<void> {
    const existing = await this.settings.findOne({ where: { pssiName } });
    if (!existing) {
      throw new NotFoundException(
        'Сначала задайте сумму сбора для этого подразделения',
      );
    }
    await this.settings.update({ pssiName }, { qr: buffer, qrMime: mime });
  }

  async removeQr(pssiName: string): Promise<void> {
    await this.settings.update({ pssiName }, { qr: null, qrMime: null });
  }

  // Байты QR. select:false, поэтому колонка запрашивается явно.
  async getQr(pssiName: string): Promise<FundQr | null> {
    const row = await this.settings
      .createQueryBuilder('setting')
      .addSelect('setting.qr')
      .where('setting.pssiName = :pssiName', { pssiName })
      .getOne();

    if (!row?.qr || !row.qrMime) return null;
    return { buffer: row.qr, mime: row.qrMime };
  }

  // Настройка подразделения целиком, вместе с байтами QR — нужна рассылке.
  // Возвращает null, если сбор для ПССИ не настроен (нет суммы или нет QR):
  // рассылать нечего, и подставлять умолчания нельзя.
  async configuredFor(pssiName: string): Promise<{
    amount: number;
    qr: Buffer;
    qrMime: string;
  } | null> {
    const row = await this.settings
      .createQueryBuilder('setting')
      .addSelect('setting.qr')
      .where('setting.pssiName = :pssiName', { pssiName })
      .getOne();

    if (!row || !row.qr || !row.qrMime) return null;
    return { amount: row.amount, qr: row.qr, qrMime: row.qrMime };
  }
}

function toView(row: PssiFundSetting): FundSettingView {
  return {
    pssiName: row.pssiName,
    amount: row.amount,
    hasQr: Boolean(row.qrMime),
  };
}
