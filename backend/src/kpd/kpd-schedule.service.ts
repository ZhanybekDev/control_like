import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { APP_TIME_ZONE } from '../common/time.constants';
import {
  TELEGRAM_SENDER,
  type TelegramReminderRecipient,
  type TelegramSender,
} from '../telegram/telegram-sender';
import { MailingRecipientsService } from '../mailings/mailing-recipients.service';
import { MailingSchedulesService } from '../mailings/mailing-schedules.service';
import { MailingTemplatesService } from '../mailings/mailing-templates.service';
import { SettingsService } from '../settings/settings.service';
import { isWeekendDay, workDateOf } from './work-date';
import { KpdService } from './kpd.service';

// Тик поминутный, а время берётся из настройки: администратор меняет его на
// странице «Рассылки». Отправку сдерживает не расписание крона, а отметка дня.
const REMINDER_CRON = '* * * * *';

// За какой день напоминание уже отправлено, 'ГГГГ-ММ-ДД' в зоне приложения. Без
// этой отметки поминутный тик слал бы напоминание каждую минуту до полуночи.
export const KPD_REMINDER_SENT_KEY = 'kpd_reminder_last_sent_on';

/**
 * Вечернее напоминание написать КПД.
 *
 * Единственный фоновый сценарий, оставшийся от учёта рабочего дня: отмечать
 * приход и уход больше не нужно, закрывать нечего, и напоминание теперь одно.
 *
 * Живёт в backend, а не в отдельном процессе: расписание уже поднято здесь
 * (ScheduleModule) и отправка идёт через тот же TelegramSender, что у
 * поздравлений и мониторинга.
 */
@Injectable()
export class KpdScheduleService {
  private readonly logger = new Logger(KpdScheduleService.name);

  constructor(
    private readonly kpd: KpdService,
    @Inject(TELEGRAM_SENDER) private readonly sender: TelegramSender,
    private readonly mailings: MailingRecipientsService,
    private readonly templates: MailingTemplatesService,
    private readonly settings: SettingsService,
    private readonly schedules: MailingSchedulesService,
  ) {}

  /**
   * Напомнить тем, кто сегодня ещё не написал.
   *
   * В выходные не уходит: людей звали бы отчитываться за день, которого у них
   * не было, а напоминание не по делу приучает отмахиваться от бота заодно и в
   * будни. Тот, кто в выходной работал, напишет КПД и без напоминания.
   */
  @Cron(REMINDER_CRON, { timeZone: APP_TIME_ZONE })
  async remindAboutKpd(now = new Date()): Promise<number> {
    try {
      const today = workDateOf(now);
      if (isWeekendDay(today)) return 0;
      if (this.settings.get(KPD_REMINDER_SENT_KEY) === today) return 0;
      if (!this.schedules.timePassed('mail.kpd', now)) return 0;

      const accounts = await this.kpd.accountsWithoutReportToday(now);
      const sent = await this.send(accounts);

      // Отметка ставится и тогда, когда напоминать оказалось некому: иначе
      // служба переспрашивала бы базу каждую минуту до полуночи.
      await this.settings.set(KPD_REMINDER_SENT_KEY, today);
      return sent;
    } catch (error) {
      // Отклонённое обещание из крона никто не ждёт, а необработанное
      // отклонение в Node валит процесс целиком.
      this.logger.error('Не удалось напомнить про КПД', error);
      return 0;
    }
  }

  /**
   * Отправка с проверкой подписки.
   *
   * Отбор по данным (кто не написал) делает вызывающий, подписка только
   * просеивает результат: письмо уходит тому, кого оно касается И чья роль
   * подписана.
   */
  private async send(
    accounts: { id: number; telegramChatId: string | null }[],
  ): Promise<number> {
    if (accounts.length === 0) return 0;

    if (!this.sender.isConfigured()) {
      // Локально токен пустой намеренно (им поллит прод) — это не ошибка, но и
      // не повод молча считать, что сообщения ушли.
      this.logger.warn(
        `напоминание про КПД: бот не настроен, ${accounts.length} сообщений не отправлено`,
      );
      return 0;
    }

    const text = this.templates.render('mail.kpd', {});
    const reachable = accounts.filter(
      (account) => account.telegramChatId !== null,
    );
    const subscribed = await this.mailings.subscribedIds(
      'mail.kpd',
      reachable.map((account) => account.id),
    );
    const recipients: TelegramReminderRecipient[] = reachable
      .filter((account) => subscribed.has(account.id))
      .map((account) => ({ chatId: account.telegramChatId as string, text }));

    if (recipients.length === 0) return 0;

    const result = await this.sender.sendReminders(recipients);
    this.logger.log(
      `напоминание про КПД: отправлено ${result.sent}, не доставлено ${result.failed}`,
    );
    return result.sent;
  }
}
