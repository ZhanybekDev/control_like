import {
  type ChannelRecipient,
  NotificationChannelService,
} from '../notifications/notification-channel.service';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sharesSubdivision } from '../accounts/lib/secondment';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import { MailingRecipientsService } from '../mailings/mailing-recipients.service';
import { MailingSchedulesService } from '../mailings/mailing-schedules.service';
import { MailingTemplatesService } from '../mailings/mailing-templates.service';
import { SettingsService } from '../settings/settings.service';
import { BIRTH_DATE_REGEX } from '../common/birth-date.constants';
import {
  APP_TIME_ZONE,
  type CalendarDate,
  todayInZone,
  birthdayFallsOn,
} from './birthday-date.util';

// Утреннее время: поздравления имеют смысл в начале рабочего дня, а не ночью.
// Тик поминутный: время берётся из настройки, а от повтора защищает отметка дня.
const SEND_AT_CRON = '* * * * *';

// Дата последней успешной рассылки, 'YYYY-MM-DD' в зоне приложения. Защищает от
// повторной отправки после рестарта контейнера — иначе каждый деплой в 09:0x
// слал бы поздравления заново.
export const LAST_SENT_SETTING_KEY = 'birthday_notifications_last_sent_on';

const MAILING = 'mail.birthdays';

@Injectable()
export class BirthdayNotificationsService {
  private readonly logger = new Logger(BirthdayNotificationsService.name);
  // День последнего предупреждения «бот не настроен».
  private warnedOn: string | null = null;

  constructor(
    @InjectRepository(Account)
    private readonly accounts: Repository<Account>,
    private readonly settings: SettingsService,
    @Inject(NotificationChannelService)
    private readonly telegram: NotificationChannelService,
    private readonly mailings: MailingRecipientsService,
    private readonly templates: MailingTemplatesService,
    private readonly schedules: MailingSchedulesService,
  ) {}

  @Cron(SEND_AT_CRON, { timeZone: APP_TIME_ZONE })
  async runDaily(now = new Date()): Promise<void> {
    try {
      if (!this.schedules.timePassed('mail.birthdays', now)) return;
      await this.notifyForToday(now);
    } catch (error) {
      this.logger.error('Не удалось разослать поздравления', error);
    }
  }

  /**
   * Рассылает поздравления за указанный момент времени. Момент приходит
   * аргументом, а не читается из системных часов, — так поведение проверяемо
   * тестом без подмены таймеров.
   */
  async notifyForToday(now: Date): Promise<{ sent: number; failed: number }> {
    const today = todayInZone(now, APP_TIME_ZONE);
    const stamp = formatStamp(today);

    if (this.settings.get(LAST_SENT_SETTING_KEY) === stamp) {
      this.logger.log(`Birthday notifications already sent on ${stamp}`);
      return { sent: 0, failed: 0 };
    }

    if (!this.telegram.isConfigured()) {
      // Не чаще раза в день: тик поминутный, а отметку эта ветка не ставит
      // намеренно — токен может появиться позже, и тогда поздравления обязаны
      // уйти. Без ограничения лог получал бы полторы тысячи строк в сутки.
      if (this.warnedOn !== stamp) {
        this.warnedOn = stamp;
        this.logger.warn(
          'TELEGRAM_BOT_TOKEN is not set — birthday notifications are skipped.',
        );
      }
      return { sent: 0, failed: 0 };
    }

    // Отбор целиком в памяти, а не в SQL: правил несколько (активность, ПССИ,
    // 29 февраля), и держать их в одном читаемом месте важнее, чем экономить на
    // выборке — сотрудников сотни, не миллионы.
    const all = await this.accounts.find();
    const active = all.filter((account) => account.isActive);
    const celebrants = active.filter((account) =>
      hasBirthdayOn(account, today),
    );

    if (celebrants.length === 0) {
      // Отметка ставится и в «пустой» день: иначе после рестарта сервис снова
      // пошёл бы искать именинников и писать в лог каждую минуту крона.
      await this.settings.set(LAST_SENT_SETTING_KEY, stamp);
      return { sent: 0, failed: 0 };
    }

    // Подписка просеивает уже отобранных: коллег именинника считает эта служба,
    // а решение «слать роли или нет» общее для всех рассылок.
    const subscribed = await this.mailings.subscribedIds(
      MAILING,
      active.map((account) => account.id),
    );
    const canReceive = active.filter((account) => subscribed.has(account.id));

    const recipients = celebrants.flatMap((celebrant) =>
      this.recipientsFor(celebrant, canReceive, today),
    );

    const result = await this.telegram.sendReminders(recipients);
    await this.settings.set(LAST_SENT_SETTING_KEY, stamp);
    this.logger.log(
      `Birthday notifications for ${stamp}: ${celebrants.length} celebrant(s), ` +
        `sent ${result.sent}, failed ${result.failed}`,
    );
    return result;
  }

  // Должность подставляется вместе с запятой: у половины сотрудников её нет, и
  // «Иванов, .» читалось бы как ошибка.
  private congratulationText(celebrant: Account, year: number): string {
    const birthYear = Number(celebrant.birthDate?.slice(0, 4));
    return this.templates.render('mail.birthdays', {
      имя: celebrant.fullName ?? celebrant.username,
      должность: celebrant.position ? `, ${celebrant.position}` : '',
      возраст: String(year - birthYear),
    });
  }

  // Получатели — коллеги именинника по его ПССИ: только активные, только те,
  // кто нажал /start у бота (иначе слать некуда), и без самого именинника.
  private recipientsFor(
    celebrant: Account,
    canReceive: Account[],
    today: CalendarDate,
  ): ChannelRecipient[] {
    const text = this.congratulationText(celebrant, today.year);

    // Коллеги по обоим подразделениям — родному и принимающему: уехавший в
    // командировку на полгода не должен выпасть из своего коллектива, а в новом
    // его уже знают.
    const onDate = formatStamp(today);

    return canReceive
      .filter(
        (colleague) =>
          sharesSubdivision(colleague, celebrant, onDate) &&
          colleague.id !== celebrant.id,
      )
      .map((colleague) => ({
        accountId: colleague.id,
        chatId: colleague.telegramChatId,
        link: '/calendar',
        text,
      }));
  }
}

function formatStamp(date: CalendarDate): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.year}-${pad(date.month)}-${pad(date.day)}`;
}

function hasBirthdayOn(account: Account, today: CalendarDate): boolean {
  if (account.birthDate === null || !BIRTH_DATE_REGEX.test(account.birthDate)) {
    return false;
  }
  return birthdayFallsOn(account.birthDate, today);
}
