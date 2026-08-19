import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import { APP_TIME_ZONE } from '../common/time.constants';
import { SettingsService } from '../settings/settings.service';
import {
  TELEGRAM_SENDER,
  type TelegramReminderRecipient,
  type TelegramSender,
} from '../telegram/telegram-sender';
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
  employeeReminder,
  hrContractAlert,
  hrDigest,
  type DigestLine,
} from './contracts.texts';
import { EmploymentContract } from './entities/employment-contract.entity';

// Десять утра, а не девять: в 09:00 уходят поздравления с днём рождения, в 09:30 —
// сбор на них. Троттлинг у каждого отправителя свой (~20 msg/s), и третья рассылка
// в ту же минуту пробила бы общий лимит Telegram.
const SEND_AT_CRON = '0 10 * * *';

// За какой день рассылка уже отработала, 'YYYY-MM-DD' в зоне приложения. Защита
// от повтора после рестарта контейнера: без неё каждый деплой в 10:0x слал бы
// сводку заново. Проверяет её ТОЛЬКО runDaily — ручной прогон повторяем.
export const LAST_SENT_SETTING_KEY = 'contract_notifications_last_sent_on';

// Кому уходит сводка. Администратор входит наравне с кадровиком: он и так видит
// весь реестр, а в маленькой организации он же часто и есть отдел кадров.
const DIGEST_ROLES = ['hr', 'admin'];

export type NotifyOutcome =
  | {
      kind: 'sent';
      employees: number;
      hrAlerts: number;
      digests: number;
      failed: number;
    }
  | { kind: 'nothing-to-report' }
  | { kind: 'telegram-disabled' };

interface DigestRecipientRow {
  chatId: string;
}

@Injectable()
export class ContractNotificationsService {
  private readonly logger = new Logger(ContractNotificationsService.name);

  constructor(
    @InjectRepository(EmploymentContract)
    private readonly contracts: Repository<EmploymentContract>,
    @InjectRepository(Account)
    private readonly accounts: Repository<Account>,
    private readonly settings: SettingsService,
    @Inject(TELEGRAM_SENDER)
    private readonly telegram: TelegramSender,
  ) {}

  @Cron(SEND_AT_CRON, { timeZone: APP_TIME_ZONE })
  async runDaily(): Promise<void> {
    const now = new Date();
    const today = todayIsoInZone(now, APP_TIME_ZONE);

    if (this.settings.get(LAST_SENT_SETTING_KEY) === today) {
      return;
    }

    await this.notifyForToday(now);
    await this.settings.set(LAST_SENT_SETTING_KEY, today);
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
      relations: { account: true },
    });
    const live = open.filter((contract) => contract.account?.isActive);

    const employees = await this.notifyEmployees(live, today);
    const hrAlerts = await this.alertHr(live, today);
    const digests = await this.sendDigest(live, today);
    const failed = employees.failed + hrAlerts.failed + digests.failed;

    // «Не о чем сообщать» — это именно отсутствие поводов, а не молчание после
    // неудачных отправок: `failed` проверяется явно, чтобы провал никогда не
    // отчитался как спокойный день.
    if (
      !digests.hadContent &&
      employees.sent === 0 &&
      hrAlerts.sent === 0 &&
      digests.sent === 0 &&
      failed === 0
    ) {
      return { kind: 'nothing-to-report' };
    }

    return {
      kind: 'sent',
      employees: employees.sent,
      hrAlerts: hrAlerts.sent,
      digests: digests.sent,
      failed,
    };
  }

  /**
   * Личные напоминания сотрудникам.
   *
   * Отправленный порог запоминается сразу после успешной отправки, по одному
   * контракту за раз: одна общая отметка в конце потеряла бы всё, упади рассылка
   * на середине, и назавтра люди получили бы те же сообщения повторно.
   */
  private async notifyEmployees(
    contracts: EmploymentContract[],
    today: string,
  ): Promise<{ sent: number; failed: number }> {
    let sent = 0;
    let failed = 0;

    for (const contract of contracts) {
      const chatId = contract.account?.telegramChatId;
      if (!chatId) continue;

      const daysLeft = daysLeftOf(contract, today);
      const threshold = thresholdFor(daysLeft);
      if (!shouldNotify(threshold, contract.lastNotifiedDaysLeft)) continue;

      // Порог решает, отправлять ли; в тексте стоит фактический остаток. После
      // пропущенного дня они расходятся, и человеку нужен настоящий срок.
      const result = await this.telegram.sendReminders([
        { chatId, text: employeeReminder(daysLeft, contract.endDate) },
      ]);

      if (result.sent > 0) {
        await this.contracts.update(
          { id: contract.id },
          { lastNotifiedDaysLeft: threshold },
        );
        sent += result.sent;
      }
      failed += result.failed;
    }

    return { sent, failed };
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

      const text = hrContractAlert(
        daysLeft,
        {
          fullName: contract.account?.fullName ?? null,
          pssiName: contract.account?.pssiName ?? '',
          position: contract.account?.position ?? null,
        },
        contract.endDate,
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
        fullName:
          contract.account?.fullName ?? contract.account?.username ?? '—',
        pssiName: contract.account?.pssiName ?? '',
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

    const text = hrDigest(expired, expiring);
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
   * Кадровики и администраторы, до которых бот может дописаться.
   *
   * Роль лежит в `user`, а чат — в `account`, поэтому нужен джойн по логину.
   * Ключ логина — `COALESCE(telegramUsername, username)`: именно так его заводит
   * `ensureLoginUser`. Сравнение через `OR` по двум столбцам недопустимо — ник в
   * Telegram может совпасть с логином другого сотрудника, и тогда аккаунт
   * матчится на две строки `user`, а сводка уходит человеку дважды или не тому.
   *
   * Отключённые логины (`disabledAt`) исключены: у уволенного кадровика доступ
   * к системе уже отобран, и рассылка ему — это утечка кадровых данных.
   */
  private async digestRecipients(
    text: string,
  ): Promise<TelegramReminderRecipient[]> {
    const rows = await this.accounts.query<DigestRecipientRow[]>(
      `
      SELECT a."telegramChatId"::text AS "chatId"
      FROM "account" a
      JOIN "user" u ON u."username" = COALESCE(a."telegramUsername", a."username")
      WHERE a."telegramChatId" IS NOT NULL
        AND a."isActive" = true
        AND u."disabledAt" IS NULL
        AND u."role" = ANY($1)
      `,
      [DIGEST_ROLES],
    );

    return rows.map((row) => ({ chatId: row.chatId, text }));
  }
}
