import { Inject, Injectable, Logger } from '@nestjs/common';
import { effectiveSubdivision } from '../accounts/lib/secondment';
import { Cron } from '@nestjs/schedule';
import { APP_TIME_ZONE, todayIsoInAppZone } from '../common/time.constants';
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
import { AttendanceService } from './attendance.service';
import { CHECKIN_REMINDER_DELAY_MIN } from './attendance.constants';
import { ShiftScheduleService } from './shift-schedule.service';
import { timeInZone } from '../common/time.constants';
import type { Account } from '../accounts/entities/account.entity';

// Автозакрытие — каждый час: смена, забытая открытой, не должна тянуться сутками.
const AUTO_CLOSE_CRON = '0 * * * *';
// Утренний вопрос про незавершённый день — до напоминаний о приходе.
// Тик поминутный, а время берётся из настройки: администратор меняет его на
// странице «Рассылки». Отправку сдерживает не расписание крона, а отметка дня.
const FOLLOWUP_CRON = '* * * * *';

// За какой день утренний вопрос уже задан, 'ГГГГ-ММ-ДД' в зоне приложения. У
// трёх остальных рассылок такая отметка была изначально, у этой — нет, и без
// неё поминутный тик задавал бы вопрос каждую минуту.
export const FOLLOWUP_ASKED_KEY = 'attendance_followup_last_asked_on';

/**
 * Напоминания проверяются каждые пять минут по будням, а не в два фиксированных времени.
 *
 * Время начала и конца дня теперь у каждого подразделения своё, поэтому расписание
 * не может знать заранее, когда напоминать: оно смотрит, чей график попал в текущее
 * пятиминутное окно. Шаг совпадает с окном, поэтому каждое время срабатывает один раз.
 */
const REMINDERS_CRON = '*/5 * * * 1-5';
const SLOT_MINUTES = 5;

/**
 * Фоновые сценарии учёта рабочего дня.
 *
 * Живут в backend, а не в отдельном процессе: расписание уже поднято здесь
 * (ScheduleModule) и отправка сообщений идёт через тот же TelegramSender, что у
 * поздравлений и мониторинга.
 */
@Injectable()
export class AttendanceScheduleService {
  private readonly logger = new Logger(AttendanceScheduleService.name);

  constructor(
    private readonly attendance: AttendanceService,
    private readonly schedules: ShiftScheduleService,
    @Inject(TELEGRAM_SENDER) private readonly sender: TelegramSender,
    private readonly mailings: MailingRecipientsService,
    private readonly templates: MailingTemplatesService,
    private readonly settings: SettingsService,
    // `schedules` в этом классе — графики смен подразделений; расписание
    // рассылок это другая сущность, поэтому и имя другое.
    private readonly mailingSchedules: MailingSchedulesService,
  ) {}

  @Cron(AUTO_CLOSE_CRON, { timeZone: APP_TIME_ZONE })
  async autoCloseStaleShifts(): Promise<number> {
    const closed = await this.attendance.autoCloseStale();
    return closed.length;
  }

  /**
   * Утренний вопрос тем, у кого вчерашний день остался незавершённым.
   *
   * Момент времени приходит аргументом, а не читается из часов: иначе проверка
   * расписания привязала бы тесты к времени суток.
   */
  @Cron(FOLLOWUP_CRON, { timeZone: APP_TIME_ZONE })
  async askForMissingReports(now = new Date()): Promise<number> {
    try {
      const today = workDateOf(now);
      if (this.settings.get(FOLLOWUP_ASKED_KEY) === today) return 0;
      if (!this.mailingSchedules.timePassed('mail.kpd', now)) return 0;

      const accounts = await this.attendance.accountsAwaitingReport();
      const sent = await this.send(
        accounts,
        this.templates.render('mail.kpd', {}),
        'утренний вопрос',
        'mail.kpd',
      );
      // Отметка ставится и тогда, когда спрашивать оказалось некого: иначе
      // служба переспрашивала бы базу каждую минуту до полуночи.
      await this.settings.set(FOLLOWUP_ASKED_KEY, today);
      return sent;
    } catch (error) {
      // Отклонённое обещание из крона никто не ждёт, а необработанное
      // отклонение в Node валит процесс целиком.
      this.logger.error('Не удалось задать утренний вопрос', error);
      return 0;
    }
  }

  /**
   * Напоминания по графикам подразделений.
   *
   * Для каждого подразделения считается его время напоминания: приход — через
   * CHECKIN_REMINDER_DELAY_MIN после начала дня, завершение — в конец дня. Отправляем
   * тем, чьё время попало в текущее пятиминутное окно.
   *
   * В субботу и воскресенье «отметься на работе» не уходит: людей звали
   * отмечаться в их выходной, и напоминание, приходящее не по делу, приучает
   * отмахиваться от бота заодно и в будни.
   *
   * Напоминание «заверши день» в выходные остаётся. Оно уходит только тем, у
   * кого смена ОТКРЫТА, то есть кто сегодня работал (или забыл закрыть вчерашнюю)
   * — по делу в любой день недели. Возможность отметиться в выходной этим
   * запретом не затрагивается вовсе: вышел — отметился, смена засчитана.
   */
  @Cron(REMINDERS_CRON, { timeZone: APP_TIME_ZONE })
  async sendDueReminders(now = new Date()): Promise<number> {
    const localNow = timeInZone(now, APP_TIME_ZONE);
    const schedules = await this.schedules.findAll();
    if (schedules.length === 0) return 0;

    const checkinDue: string[] = [];
    const checkoutDue: string[] = [];
    for (const schedule of schedules) {
      if (
        inCurrentSlot(
          shiftMinutes(schedule.workdayStart, CHECKIN_REMINDER_DELAY_MIN),
          localNow,
        )
      ) {
        checkinDue.push(schedule.subdivision);
      }
      if (inCurrentSlot(schedule.workdayEnd, localNow)) {
        checkoutDue.push(schedule.subdivision);
      }
    }

    // Напоминание идёт по подразделению, где человек работает сегодня: иначе
    // откомандированного зовут на смену по графику района, из которого он уехал.
    const today = todayIsoInAppZone(now);

    let sent = 0;
    if (checkinDue.length > 0 && !isWeekendDay(workDateOf(now))) {
      const accounts = await this.attendance.accountsWithoutOpenShift();
      sent += await this.send(
        accounts.filter((account) =>
          checkinDue.includes(effectiveSubdivision(account, today)),
        ),
        this.templates.render('mail.checkin', {}),
        `напоминание о приходе (${checkinDue.join(', ')})`,
        'mail.checkin',
      );
    }
    if (checkoutDue.length > 0) {
      const accounts = await this.attendance.accountsWithOpenShift();
      sent += await this.send(
        accounts.filter((account) =>
          checkoutDue.includes(effectiveSubdivision(account, today)),
        ),
        this.templates.render('mail.workday_end', {}),
        `напоминание о завершении дня (${checkoutDue.join(', ')})`,
        'mail.workday_end',
      );
    }
    return sent;
  }

  /**
   * Отправка с проверкой подписки.
   *
   * Подписка у каждого напоминания своя: «отметься», «заверши день» и «оставь
   * КПД» — три разных повода написать человеку. Одна галочка на все лишила бы
   * администратора возможности оставить одно и отключить другое.
   *
   * Отбор по данным (кто не отметился) делает вызывающий, подписка только
   * просеивает результат: письмо уходит тому, кого оно касается И чья роль
   * подписана.
   */
  private async send(
    accounts: Account[],
    text: string,
    what: string,
    mailing: string,
  ): Promise<number> {
    if (!this.sender.isConfigured()) {
      // Локально токен пустой намеренно (им поллит прод) — это не ошибка, но и не
      // повод молча считать, что сообщения ушли.
      this.logger.warn(
        `${what}: бот не настроен, ${accounts.length} сообщений не отправлено`,
      );
      return 0;
    }

    const reachable = accounts.filter(
      (account) => account.telegramChatId !== null,
    );
    const subscribed = await this.mailings.subscribedIds(
      mailing,
      reachable.map((account) => account.id),
    );
    const recipients: TelegramReminderRecipient[] = reachable
      .filter((account) => subscribed.has(account.id))
      .map((account) => ({ chatId: account.telegramChatId as string, text }));

    if (recipients.length === 0) return 0;

    const result = await this.sender.sendReminders(recipients);
    this.logger.log(
      `${what}: отправлено ${result.sent}, не доставлено ${result.failed}`,
    );
    return result.sent;
  }
}

/** Время 'ЧЧ:ММ' плюс минуты, в тех же сутках. */
export function shiftMinutes(time: string, minutes: number): string {
  const [hours, mins] = time.split(':').map(Number);
  const total = Math.min(hours * 60 + mins + minutes, 23 * 60 + 59);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** Попадает ли целевое время в текущее пятиминутное окно. */
export function inCurrentSlot(target: string, localNow: string): boolean {
  const toMinutes = (value: string): number => {
    const [hours, mins] = value.split(':').map(Number);
    return hours * 60 + mins;
  };
  const slotStart =
    Math.floor(toMinutes(localNow) / SLOT_MINUTES) * SLOT_MINUTES;
  const targetMinutes = toMinutes(target);
  return targetMinutes >= slotStart && targetMinutes < slotStart + SLOT_MINUTES;
}
