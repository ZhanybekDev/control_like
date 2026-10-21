import {
  type ChannelRecipient,
  NotificationChannelService,
} from '../notifications/notification-channel.service';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { APP_TIME_ZONE } from '../common/time.constants';
import { MailingRecipientsService } from '../mailings/mailing-recipients.service';
import { MailingSchedulesService } from '../mailings/mailing-schedules.service';
import { MailingTemplatesService } from '../mailings/mailing-templates.service';
import { SettingsService } from '../settings/settings.service';
import {
  daysLeftOf,
  shouldNotify,
  thresholdFor,
  todayIsoInZone,
} from './contract-status';
import {
  EXPIRING_SOON_DAYS,
  HR_ALERT_DAYS_BEFORE,
} from './contracts.constants';
import {
  contractAlertValues,
  hrDigest,
  type DigestLine,
} from './contracts.texts';
import { EmploymentContract } from './entities/employment-contract.entity';

// Десять утра, а не девять: в 09:00 уходят поздравления с днём рождения, в 09:30 —
// сбор на них. Троттлинг у каждого отправителя свой (~20 msg/s), и третья рассылка
// в ту же минуту пробила бы общий лимит Telegram.
// Тик поминутный: время берётся из настройки, от повтора защищает отметка дня.
const SEND_AT_CRON = '* * * * *';

// За какой день рассылка уже отработала, 'YYYY-MM-DD' в зоне приложения. Защита
// от повтора после рестарта контейнера: без неё каждый деплой в 10:0x слал бы
// сводку заново. Проверяет её ТОЛЬКО runDaily — ручной прогон повторяем.
export const LAST_SENT_SETTING_KEY = 'contract_notifications_last_sent_on';

// Кому уходит рассылка о сроках контрактов: тем, у кого право вести реестр
// выдано ЯВНО — то есть строкой в `role_permission`, а не флагом полного
// доступа.
//
// Подписка, а не право. `contracts.manage` отвечает «я веду контракты», и
// раньше сводка уходила по нему — рассуждение было разумное, но отписать
// кадровика от ежедневного письма, оставив ему реестр, стало нечем.
//
// `contracts.notify` — это другое и остаётся: «кто может запустить рассылку
// кнопкой». Нажать может администратор, а прийти должно кадровику.
export const DIGEST_MAILING = 'mail.contracts';

export type NotifyOutcome =
  | {
      kind: 'sent';
      hrAlerts: number;
      digests: number;
      failed: number;
    }
  | { kind: 'nothing-to-report' }
  | { kind: 'telegram-disabled' };

@Injectable()
export class ContractNotificationsService {
  private readonly logger = new Logger(ContractNotificationsService.name);

  constructor(
    @InjectRepository(EmploymentContract)
    private readonly contracts: Repository<EmploymentContract>,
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
      const today = todayIsoInZone(now, APP_TIME_ZONE);

      if (this.settings.get(LAST_SENT_SETTING_KEY) === today) {
        return;
      }
      if (!this.schedules.timePassed('mail.contracts', now)) return;

      await this.notifyForToday(now);
      await this.settings.set(LAST_SENT_SETTING_KEY, today);
    } catch (error) {
      this.logger.error('Не удалось разослать сводку по договорам', error);
    }
  }

  /**
   * Рассылает напоминания за указанный момент времени.
   *
   * Момент приходит аргументом, а не читается из системных часов, — поведение
   * проверяется тестом без подмены таймеров. Дневную отметку этот метод не
   * смотрит: ручной прогон должен быть повторяемым, а от второго сообщения
   * человеку защищает `lastNotifiedDaysLeft`, а не отметка дня.
   */
  async notifyForToday(now: Date): Promise<NotifyOutcome> {
    if (!this.telegram.isConfigured()) {
      this.logger.warn('Бот не настроен — напоминания о контрактах не уходят');
      return { kind: 'telegram-disabled' };
    }

    const today = todayIsoInZone(now, APP_TIME_ZONE);
    // Расторгнутые контракты выбывают из рассылки целиком: их срок уже закрыт
    // решением человека, и напоминать о нём некому и незачем.
    const open = await this.contracts.find({
      where: { terminatedOn: IsNull() },
    });

    const hrAlerts = await this.alertHr(open, today);
    const digests = await this.sendDigest(open, today);
    const failed = hrAlerts.failed + digests.failed;

    // «Не о чем сообщать» — это именно отсутствие поводов, а не молчание после
    // неудачных отправок: `failed` проверяется явно, чтобы провал никогда не
    // отчитался как спокойный день.
    if (
      !digests.hadContent &&
      hrAlerts.sent === 0 &&
      digests.sent === 0 &&
      failed === 0
    ) {
      return { kind: 'nothing-to-report' };
    }

    return {
      kind: 'sent',
      hrAlerts: hrAlerts.sent,
      digests: digests.sent,
      failed,
    };
  }

  /**
   * Адресное предупреждение кадровикам: по этому человеку срок на исходе.
   *
   * Отдельно от сводки, потому что отвечает на другой вопрос. Сводка — обзор
   * всего, что на горизонте тридцати дней; здесь — «пора действовать вот по
   * нему», и такое сообщение обязано быть отдельным, иначе теряется строкой в
   * длинном списке.
   *
   * Порог берётся тем же правилом «самый тесный из достигнутых», что и у
   * сотрудника, и отмечается своей колонкой `hrNotifiedDaysLeft`. Сравнение на
   * равенство (`daysLeft === 5`) молча съело бы предупреждение, если крон не
   * отработал ровно в тот день, — а это единственный день, ради которого оно и
   * существует.
   */
  private async alertHr(
    contracts: EmploymentContract[],
    today: string,
  ): Promise<{ sent: number; failed: number }> {
    const due = contracts.filter((contract) => {
      const daysLeft = daysLeftOf(contract, today);
      // Только предупреждение ДО конца срока. Просроченные сюда не попадают:
      // `thresholdFor` отдаёт для них сигнальное значение, и текст получился бы
      // «через -7 дней заканчивается контракт». О просроченных кадровик и так
      // узнаёт из сводки, причём каждый день, пока их не закроют.
      if (daysLeft < 0) return false;

      const threshold = thresholdFor(daysLeft, HR_ALERT_DAYS_BEFORE);
      return shouldNotify(threshold, contract.hrNotifiedDaysLeft);
    });
    if (due.length === 0) return { sent: 0, failed: 0 };

    let sent = 0;
    let failed = 0;

    for (const contract of due) {
      const daysLeft = daysLeftOf(contract, today);
      const threshold = thresholdFor(daysLeft, HR_ALERT_DAYS_BEFORE);
      if (threshold === null) continue;

      const text = this.templates.render(
        'mail.contracts.alert',
        contractAlertValues(
          daysLeft,
          {
            fullName: contract.fullName,
            district: contract.district,
            position: contract.position,
          },
          contract.endDate,
        ),
      );
      const recipients = await this.digestRecipients(text);
      if (recipients.length === 0) {
        this.logger.warn(
          'Срок контракта на исходе, но ни у одного кадровика нет Telegram',
        );
        return { sent, failed };
      }

      const result = await this.telegram.sendReminders(recipients);
      // Отмечаем только после успешной отправки хотя бы одному: иначе упавшая
      // рассылка выглядела бы доставленной и назавтра не повторилась.
      if (result.sent > 0) {
        await this.contracts.update(
          { id: contract.id },
          { hrNotifiedDaysLeft: threshold },
        );
      }
      sent += result.sent;
      failed += result.failed;
    }

    return { sent, failed };
  }

  /**
   * Ежедневная сводка кадровикам.
   *
   * Состояния не хранит: содержание — снимок дня, и пропущенный день означает
   * лишь одно напоминание меньше. Пустая сводка не отправляется — рассылка,
   * которая приходит каждый день независимо от того, есть ли новости,
   * перестаёт читаться первой же.
   */
  private async sendDigest(
    contracts: EmploymentContract[],
    today: string,
  ): Promise<{ sent: number; failed: number; hadContent: boolean }> {
    const expired: DigestLine[] = [];
    const expiring: DigestLine[] = [];

    for (const contract of contracts) {
      const daysLeft = daysLeftOf(contract, today);
      if (daysLeft > EXPIRING_SOON_DAYS) continue;

      const line: DigestLine = {
        fullName: contract.fullName,
        district: contract.district,
        endDate: contract.endDate,
        daysLeft,
      };
      (daysLeft < 0 ? expired : expiring).push(line);
    }

    if (expired.length === 0 && expiring.length === 0) {
      return { sent: 0, failed: 0, hadContent: false };
    }

    expired.sort((first, second) => first.daysLeft - second.daysLeft);
    expiring.sort((first, second) => first.daysLeft - second.daysLeft);

    const text = hrDigest(
      expired,
      expiring,
      this.templates.render('mail.contracts.digest', {}),
    );
    const recipients = await this.digestRecipients(text);
    if (recipients.length === 0) {
      this.logger.warn(
        'Есть контракты, требующие внимания, но ни у одного кадровика нет Telegram',
      );
      return { sent: 0, failed: 0, hadContent: true };
    }

    const result = await this.telegram.sendReminders(recipients);
    return { ...result, hadContent: true };
  }

  /**
   * Кому уходит сводка — решает подписка, а не код.
   *
   * Сама выборка живёт в `MailingRecipientsService`: до неё каждый модуль
   * отбирал получателей сам, и они уже расходились — здесь помнили про
   * отключённые логины, в остальных рассылках нет.
   */
  private async digestRecipients(text: string): Promise<ChannelRecipient[]> {
    const recipients = await this.mailings.recipientsFor(DIGEST_MAILING);
    return recipients.map((recipient) => ({
      accountId: recipient.accountId,
      chatId: recipient.chatId,
      text,
      link: '/contracts',
    }));
  }
}
