import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import { MailingRecipientsService } from '../mailings/mailing-recipients.service';
import { MailingSchedulesService } from '../mailings/mailing-schedules.service';
import { MailingTemplatesService } from '../mailings/mailing-templates.service';
import { SettingsService } from '../settings/settings.service';
import { APP_TIME_ZONE, todayInZone } from '../birthdays/birthday-date.util';
import {
  TELEGRAM_SENDER,
  type TelegramPhotoRecipient,
  type TelegramReminderRecipient,
  type TelegramSender,
} from '../telegram/telegram-sender';
import { FundContributionsService } from './fund-contributions.service';
import { FundSettingsService } from './fund-settings.service';

// 09:30, а не 09:00 — поздравления уже занимают 09:00, а троттлинг в проекте
// пер-сервисный (~20 msg/s на каждый). В одну минуту потоки сложились бы до
// ~40 msg/s против лимита Telegram ~30, и часть сообщений тихо потерялась бы:
// sendReminders считает 429 в failed и идёт дальше. Не выравнивать обратно.
// Тик поминутный: время берётся из настройки. От повтора защищает отметка
// ПЕРИОДА — сбор объявляется раз в месяц, а не раз в день.
const SEND_AT_CRON = '* * * * *';

// Крон ежедневный, а не «1-го числа»: крон вида '30 9 1 * *' означал бы, что
// перезапуск контейнера в эту минуту отменяет сбор на весь месяц. Отметка
// периода делает повторные запуски безвредными, а пропуск 1-го догоняется 2-го.
export const LAST_NOTIFIED_SETTING_KEY = 'fund_collection_last_notified_period';

// Исход рассылки. Раньше метод возвращал {sent, failed}, и три разных причины
// «ничего не ушло» выглядели одинаковыми нулями. Крону это было безразлично —
// он только пишет в лог, — но кнопке в интерфейсе нужно сказать администратору,
// что именно произошло, поэтому исход разобран по вариантам.
export type NotifyOutcome =
  | { status: 'sent'; recipients: number; sent: number; failed: number }
  | { status: 'nobody-to-notify' }
  | { status: 'not-configured' }
  | { status: 'telegram-disabled' };

const MAILING = 'mail.fund';

@Injectable()
export class FundCollectionService {
  private readonly logger = new Logger(FundCollectionService.name);
  // День последнего предупреждения «слать нечем», в зоне приложения.
  private warnedOn: string | null = null;

  constructor(
    @InjectRepository(Account)
    private readonly accounts: Repository<Account>,
    private readonly settings: SettingsService,
    private readonly fundSettings: FundSettingsService,
    private readonly contributions: FundContributionsService,
    @Inject(TELEGRAM_SENDER)
    private readonly telegram: TelegramSender,
    private readonly mailings: MailingRecipientsService,
    private readonly templates: MailingTemplatesService,
    private readonly schedules: MailingSchedulesService,
  ) {}

  // Крон объявляет сбор один раз за период: отметка не даёт ему повторить
  // рассылку на каждом суточном тике. Ручная отправка кнопкой такой проверки не
  // делает — администратор жмёт её осознанно, а должникам напоминание нужно
  // чаще одного раза в месяц.
  @Cron(SEND_AT_CRON, { timeZone: APP_TIME_ZONE })
  async runDaily(now = new Date()): Promise<void> {
    try {
      if (this.settings.get(LAST_NOTIFIED_SETTING_KEY) === periodOf(now)) {
        return;
      }
      if (!this.schedules.timePassed('mail.fund', now)) return;
      await this.notifyForPeriod(now);
    } catch (error) {
      this.logger.error('Не удалось объявить сбор', error);
    }
  }

  /**
   * Рассылает объявление о сборе за период, которому принадлежит `now`.
   * Момент времени приходит аргументом, а не читается из часов, — так поведение
   * проверяемо тестом без подмены таймеров.
   */
  async notifyForPeriod(now: Date): Promise<NotifyOutcome> {
    const period = periodOf(now);

    if (!this.telegram.isConfigured()) {
      this.warnOncePerDay(
        now,
        'TELEGRAM_BOT_TOKEN is not set — fund notifications are skipped.',
      );
      return { status: 'telegram-disabled' };
    }

    const fund = await this.fundSettings.configured();
    if (!fund) {
      // Молча не пропускаем: без суммы или QR рассылать нечем.
      this.warnOncePerDay(
        now,
        `Fund collection for ${period}: amount or QR is not set — nothing sent`,
      );
      return { status: 'not-configured' };
    }

    const recipients = await this.unpaidRecipients(period);
    if (recipients.length === 0) {
      // Отметка ставится и когда получателей не нашлось: иначе сервис сканировал
      // бы базу каждый тик крона до конца месяца.
      await this.settings.set(LAST_NOTIFIED_SETTING_KEY, period);
      this.logger.log(
        `Fund collection for ${period}: nobody left to notify — nothing sent`,
      );
      return { status: 'nobody-to-notify' };
    }

    const texts: TelegramReminderRecipient[] = [];
    const photos: TelegramPhotoRecipient[] = [];

    // Текст один на всю рассылку — собирается до цикла, а не заново на каждого.
    const text = this.templates.render('mail.fund', {
      период: humanPeriod(period),
      сумма: String(fund.amount),
    });

    for (const account of recipients) {
      const chatId = String(account.telegramChatId);
      texts.push({ chatId, text });
      photos.push({
        chatId,
        photo: fund.qr,
        filename: qrFilename(fund.qrMime),
        caption: 'QR для оплаты',
      });
    }

    const textResult = await this.telegram.sendReminders(texts);
    const photoResult = await this.telegram.sendPhotos(photos);

    await this.settings.set(LAST_NOTIFIED_SETTING_KEY, period);

    const outcome: NotifyOutcome = {
      status: 'sent',
      recipients: recipients.length,
      sent: textResult.sent + photoResult.sent,
      failed: textResult.failed + photoResult.failed,
    };
    this.logger.log(
      `Fund collection for ${period}: ${outcome.recipients} recipient(s), ` +
        `sent ${outcome.sent}, failed ${outcome.failed}`,
    );
    return outcome;
  }

  /**
   * Кому ещё имеет смысл писать про взнос: активные сотрудники с чатом у бота,
   * за вычетом тех, чей взнос за период уже записан. Просить денег у того, кто
   * прислал чек, — худший вид напоминания, поэтому фильтр общий и для крона, и
   * для кнопки.
   *
   * Подписка пересекается с этим отбором, а не заменяет его: «не сдал» — данные,
   * «писать ли этой роли» — решение администратора.
   */
  /**
   * Предупреждение «слать нечем» — не чаще раза в день.
   *
   * Тик поминутный, а отметку периода эти ветки не ставят намеренно: токен или
   * сумма могут появиться позже, и тогда сбор обязан уйти. Но без ограничения
   * лог получал бы полторы тысячи одинаковых строк в сутки, и настоящая ошибка
   * в них утонула бы.
   */
  private warnOncePerDay(now: Date, message: string): void {
    const today = todayInZone(now, APP_TIME_ZONE);
    const stamp = `${today.year}-${today.month}-${today.day}`;
    if (this.warnedOn === stamp) return;
    this.warnedOn = stamp;
    this.logger.warn(message);
  }

  private async unpaidRecipients(period: string): Promise<Account[]> {
    const paid = new Set(
      (await this.contributions.listForPeriod(period)).map(
        (contribution) => contribution.accountId,
      ),
    );
    const unpaid = (await this.accounts.find()).filter(
      (account) =>
        account.isActive &&
        account.telegramChatId !== null &&
        !paid.has(account.id),
    );

    const subscribed = await this.mailings.subscribedIds(
      MAILING,
      unpaid.map((account) => account.id),
    );
    return unpaid.filter((account) => subscribed.has(account.id));
  }
}

// 'YYYY-MM' в зоне приложения. Через UTC считать нельзя: Бишкек это UTC+6, и
// шесть часов каждые сутки месяц отличается — платёж 1-го числа в 05:00
// местного времени попал бы в предыдущий период.
export function periodOf(now: Date): string {
  const today = todayInZone(now, APP_TIME_ZONE);
  return `${today.year}-${String(today.month).padStart(2, '0')}`;
}

const MONTHS_NOMINATIVE = [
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
  return `${MONTHS_NOMINATIVE[month - 1]} ${year}`;
}

function qrFilename(mime: string): string {
  const extension = mime.split('/')[1] ?? 'png';
  return `qr.${extension}`;
}
