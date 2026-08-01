import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import { SettingsService } from '../settings/settings.service';
import { APP_TIME_ZONE, todayInZone } from '../birthdays/birthday-date.util';
import {
  TELEGRAM_SENDER,
  type TelegramPhotoRecipient,
  type TelegramReminderRecipient,
  type TelegramSender,
} from '../telegram/telegram-sender';
import { FundSettingsService } from './fund-settings.service';

// 09:30, а не 09:00 — поздравления уже занимают 09:00, а троттлинг в проекте
// пер-сервисный (~20 msg/s на каждый). В одну минуту потоки сложились бы до
// ~40 msg/s против лимита Telegram ~30, и часть сообщений тихо потерялась бы:
// sendReminders считает 429 в failed и идёт дальше. Не выравнивать обратно.
const SEND_AT_CRON = '30 9 * * *';

// Крон ежедневный, а не «1-го числа»: крон вида '30 9 1 * *' означал бы, что
// перезапуск контейнера в эту минуту отменяет сбор на весь месяц. Отметка
// периода делает повторные запуски безвредными, а пропуск 1-го догоняется 2-го.
export const LAST_NOTIFIED_SETTING_KEY = 'fund_collection_last_notified_period';

@Injectable()
export class FundCollectionService {
  private readonly logger = new Logger(FundCollectionService.name);

  constructor(
    @InjectRepository(Account)
    private readonly accounts: Repository<Account>,
    private readonly settings: SettingsService,
    private readonly fundSettings: FundSettingsService,
    @Inject(TELEGRAM_SENDER)
    private readonly telegram: TelegramSender,
  ) {}

  @Cron(SEND_AT_CRON, { timeZone: APP_TIME_ZONE })
  async runDaily(): Promise<void> {
    await this.notifyForPeriod(new Date());
  }

  /**
   * Рассылает объявление о сборе за период, которому принадлежит `now`.
   * Момент времени приходит аргументом, а не читается из часов, — так поведение
   * проверяемо тестом без подмены таймеров.
   */
  async notifyForPeriod(now: Date): Promise<{ sent: number; failed: number }> {
    const period = periodOf(now);

    if (this.settings.get(LAST_NOTIFIED_SETTING_KEY) === period) {
      return { sent: 0, failed: 0 };
    }

    if (!this.telegram.isConfigured()) {
      this.logger.warn(
        'TELEGRAM_BOT_TOKEN is not set — fund notifications are skipped.',
      );
      return { sent: 0, failed: 0 };
    }

    const active = (await this.accounts.find()).filter(
      (account) => account.isActive,
    );
    const byUnit = groupByUnit(active);

    const texts: TelegramReminderRecipient[] = [];
    const photos: TelegramPhotoRecipient[] = [];

    for (const [pssiName, members] of byUnit) {
      const configured = await this.fundSettings.configuredFor(pssiName);
      if (!configured) {
        // Молча не пропускаем: подразделение без суммы или QR рассылать нечем.
        this.logger.log(
          `Fund collection for ${period}: "${pssiName}" has no amount or QR — skipped`,
        );
        continue;
      }

      for (const member of members) {
        if (member.telegramChatId === null) continue;

        const chatId = String(member.telegramChatId);
        texts.push({
          chatId,
          text:
            `💰 Сбор на дни рождения за ${humanPeriod(period)}.\n` +
            `Сумма: ${configured.amount} сом.\n` +
            `Оплатите по QR ниже и пришлите сюда скриншот чека.`,
        });
        photos.push({
          chatId,
          photo: configured.qr,
          filename: qrFilename(configured.qrMime),
          caption: `QR для оплаты — ${pssiName}`,
        });
      }
    }

    const textResult = await this.telegram.sendReminders(texts);
    const photoResult = await this.telegram.sendPhotos(photos);

    // Отметка ставится и когда получателей не нашлось: иначе сервис сканировал
    // бы базу каждый тик крона до конца месяца.
    await this.settings.set(LAST_NOTIFIED_SETTING_KEY, period);

    const result = {
      sent: textResult.sent + photoResult.sent,
      failed: textResult.failed + photoResult.failed,
    };
    this.logger.log(
      `Fund collection for ${period}: ${texts.length} recipient(s), ` +
        `sent ${result.sent}, failed ${result.failed}`,
    );
    return result;
  }
}

// 'YYYY-MM' в зоне приложения. Через UTC считать нельзя: Бишкек это UTC+6, и
// шесть часов каждые сутки месяц отличается — платёж 1-го числа в 05:00
// местного времени попал бы в предыдущий период.
export function periodOf(now: Date): string {
  const today = todayInZone(now, APP_TIME_ZONE);
  return `${today.year}-${String(today.month).padStart(2, '0')}`;
}

function groupByUnit(accounts: Account[]): Map<string, Account[]> {
  const byUnit = new Map<string, Account[]>();
  for (const account of accounts) {
    const bucket = byUnit.get(account.pssiName);
    if (bucket) bucket.push(account);
    else byUnit.set(account.pssiName, [account]);
  }
  return byUnit;
}

const MONTHS_PREPOSITIONAL = [
  'январь',
  'февраль',
  'март',
  'апрель',
  'май',
  'июнь',
  'июль',
  'август',
  'сентябрь',
  'октябрь',
  'ноябрь',
  'декабрь',
] as const;

function humanPeriod(period: string): string {
  const [year, month] = period.split('-').map(Number);
  return `${MONTHS_PREPOSITIONAL[month - 1]} ${year}`;
}

function qrFilename(mime: string): string {
  const extension = mime.split('/')[1] ?? 'png';
  return `qr.${extension}`;
}
